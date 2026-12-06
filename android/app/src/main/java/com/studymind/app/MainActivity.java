package com.studymind.app;

import android.annotation.SuppressLint;
import android.Manifest;
import android.content.pm.PackageManager;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceResponse;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/** Android client for the existing same-origin TanStack/SQLite server. */
public class MainActivity extends Activity {
    private static final int PICK_FILE = 10;
    private static final int CAMERA_PERMISSION = 11;
    private static final int SHELL_COLOR = Color.rgb(15, 14, 20);
    private WebView web;
    private LinearLayout root;
    private Uri server;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest cameraRequest;
    private boolean cameraPermissionPending;
    private final Handler startupHandler = new Handler(Looper.getMainLooper());
    private Runnable startupCheck;
    private LinearLayout connectionMessage;
    private boolean recoveredStartup;
    private int navigationId;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        configureSystemBars();
        server = Uri.parse(BuildConfig.SERVER_ORIGIN);
        showApp(state);
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(SHELL_COLOR));
        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 28) {
            window.setNavigationBarDividerColor(Color.TRANSPARENT);
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            // PhoneWindow.getInsetsController() requires its decor to exist, including onCreate.
            window.getDecorView();
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(0,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void layout() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        // Keep the area reserved for Android system bars continuous with the dark app shell.
        root.setBackgroundColor(SHELL_COLOR);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
        root.requestApplyInsets();
    }

    private Button button(String title, Runnable action) {
        Button button = new Button(this);
        button.setText(title);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showApp(Bundle state) {
        layout();
        web = new WebView(this);
        web.setBackgroundColor(SHELL_COLOR);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        web.getSettings().setJavaScriptEnabled(true);
        // Revalidate the installed client's files instead of reusing an old HTML shell.
        web.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                denyCameraRequest();
                watchStartup();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request,
                    WebResourceResponse response) {
                if (request.isForMainFrame()) showConnectionError();
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                cancelStartupCheck();
                denyCameraRequest();
                root.removeView(view);
                if (web == view) web = null;
                view.destroy();
                showConnectionError();
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (sameOrigin(target)) {
                    return false;
                }
                if (request.isForMainFrame()) openExternal(target);
                return true;
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request,
                    WebResourceError error) {
                if (!request.isForMainFrame()) return;
                showConnectionError();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                // Grant only video for the configured HTTPS origin, never every requested resource.
                if (!sameOrigin(request.getOrigin()) || !sameOrigin(Uri.parse(web.getUrl() == null ? "" : web.getUrl()))) {
                    request.deny();
                    return;
                }
                boolean videoRequested = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) videoRequested = true;
                }
                if (!videoRequested || cameraRequest != null || cameraPermissionPending) {
                    request.deny();
                    return;
                }
                cameraRequest = request;
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    grantCameraRequest();
                } else {
                    cameraPermissionPending = true;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION);
                }
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException exception) {
                    fileCallback.onReceiveValue(null);
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "Nenhum seletor de arquivos disponível.",
                            Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        if (state == null || web.restoreState(state) == null) web.loadUrl(server + "/");
        watchStartup();
    }

    private void cancelStartupCheck() {
        if (startupCheck != null) startupHandler.removeCallbacks(startupCheck);
        startupCheck = null;
    }

    private void watchStartup() {
        cancelStartupCheck();
        final int currentNavigation = ++navigationId;
        startupCheck = () -> {
            if (web == null || connectionMessage != null) return;
            final WebView current = web;
            // A frozen renderer may never invoke evaluateJavascript's callback.
            startupCheck = () -> {
                if (currentNavigation == navigationId) recoverStartup();
            };
            startupHandler.postDelayed(startupCheck, 5000);
            current.evaluateJavascript(
                    "(function(){return document.readyState === 'complete'"
                    + " && !document.querySelector('.startup-screen')"
                    + " && !document.querySelector('[aria-busy=\"true\"][inert]');})()",
                    ready -> {
                        if (currentNavigation != navigationId || web != current) return;
                        cancelStartupCheck();
                        if (!"true".equals(ready)) recoverStartup();
                    });
        };
        startupHandler.postDelayed(startupCheck, 25000);
    }

    private void recoverStartup() {
        cancelStartupCheck();
        if (web == null) { showConnectionError(); return; }
        if (!recoveredStartup) {
            recoveredStartup = true;
            // Cache only: keep cookies, the signed-in account and local storage intact.
            web.stopLoading();
            web.clearCache(true);
            web.loadUrl(server + "/?android_recovery=1");
        } else showConnectionError();
    }

    private void showConnectionError() {
        cancelStartupCheck();
        navigationId++;
        if (connectionMessage != null) return;
        if (web != null) { web.stopLoading(); web.setVisibility(View.GONE); }
        LinearLayout message = new LinearLayout(this);
        connectionMessage = message;
        message.setOrientation(LinearLayout.VERTICAL);
        message.setPadding(dp(24), dp(48), dp(24), dp(24));
        TextView title = new TextView(this);
        title.setText("Não foi possível abrir o StudyMind");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        message.addView(title);
        TextView detail = new TextView(this);
        detail.setText("Verifique a conexão. Se o site abre normalmente, atualize o Android System WebView e o Chrome na Play Store e tente novamente.");
        detail.setTextColor(Color.LTGRAY);
        message.addView(detail);
        message.addView(button("Tentar novamente", () -> {
            root.removeView(message);
            connectionMessage = null;
            recoveredStartup = false;
            if (web == null) showApp(null);
            else {
                web.setVisibility(View.VISIBLE);
                web.clearCache(true);
                web.loadUrl(server + "/");
            }
        }));
        message.addView(button("Abrir no navegador", () -> openExternal(server)));
        android.content.pm.PackageInfo provider = WebView.getCurrentWebViewPackage();
        if (provider != null) {
            message.addView(button("Atualizar componente do app", () -> openExternal(
                    Uri.parse("https://play.google.com/store/apps/details?id=" + provider.packageName))));
        }
        root.addView(message);
    }

    private boolean sameOrigin(Uri target) {
        return "https".equals(target.getScheme())
                && server.getHost().equalsIgnoreCase(target.getHost())
                && (server.getPort() == -1 ? 443 : server.getPort())
                == (target.getPort() == -1 ? 443 : target.getPort());
    }

    private void denyCameraRequest() {
        PermissionRequest pending = cameraRequest;
        cameraRequest = null;
        if (pending != null) pending.deny();
    }

    private void grantCameraRequest() {
        PermissionRequest pending = cameraRequest;
        cameraRequest = null;
        if (pending == null) return;
        if (sameOrigin(pending.getOrigin()) && web != null && web.getUrl() != null
                && sameOrigin(Uri.parse(web.getUrl()))
                && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else pending.deny();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION) {
            cameraPermissionPending = false;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                grantCameraRequest();
            } else denyCameraRequest();
        }
    }

    private void openExternal(Uri target) {
        String scheme = target.getScheme();
        if (!("https".equals(scheme) || "http".equals(scheme)
                || "mailto".equals(scheme) || "tel".equals(scheme))) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, target)); }
        catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "Nenhum aplicativo pode abrir este link.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileCallback = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (web != null) web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onPause() {
        if (web != null) web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        configureSystemBars();
        if (web != null) web.onResume();
    }

    @Override protected void onDestroy() {
        cancelStartupCheck();
        denyCameraRequest();
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
