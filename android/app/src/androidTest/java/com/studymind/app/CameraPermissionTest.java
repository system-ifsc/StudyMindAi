package com.studymind.app;

import android.Manifest;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.rule.ActivityTestRule;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.lang.reflect.Field;
import java.util.Arrays;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class CameraPermissionTest {
    @Rule public ActivityTestRule<MainActivity> activity = new ActivityTestRule<>(MainActivity.class);

    @Test public void cameraPermissionIsDeclaredInInstalledPackage() throws Exception {
        MainActivity app = activity.getActivity();
        PackageInfo info = app.getPackageManager().getPackageInfo(app.getPackageName(),
                PackageManager.GET_PERMISSIONS);
        assertTrue(Arrays.asList(info.requestedPermissions).contains(Manifest.permission.CAMERA));
        assertFalse(Arrays.asList(info.requestedPermissions).contains(Manifest.permission.RECORD_AUDIO));
    }

    @Test public void otherOriginsCannotRequestCamera() throws Throwable {
        assertDenied("https://untrusted.example", PermissionRequest.RESOURCE_VIDEO_CAPTURE);
    }

    @Test public void microphoneIsNeverGranted() throws Throwable {
        assertDenied(BuildConfig.SERVER_ORIGIN, PermissionRequest.RESOURCE_AUDIO_CAPTURE);
    }

    private void assertDenied(String origin, String resource) throws Throwable {
        activity.runOnUiThread(() -> {
            try {
                Field field = MainActivity.class.getDeclaredField("web");
                field.setAccessible(true);
                WebView web = (WebView) field.get(activity.getActivity());
                FakeRequest request = new FakeRequest(origin, resource);
                web.getWebChromeClient().onPermissionRequest(request);
                assertTrue(request.denied);
                assertFalse(request.granted);
            } catch (ReflectiveOperationException e) { throw new AssertionError(e); }
        });
    }

    private static class FakeRequest extends PermissionRequest {
        private final Uri origin;
        private final String resource;
        boolean denied;
        boolean granted;
        FakeRequest(String origin, String resource) {
            this.origin = Uri.parse(origin);
            this.resource = resource;
        }
        @Override public Uri getOrigin() { return origin; }
        @Override public String[] getResources() { return new String[]{resource}; }
        @Override public void grant(String[] resources) { granted = true; }
        @Override public void deny() { denied = true; }
    }
}
