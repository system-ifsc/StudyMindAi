package com.studymind.app;

import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.LinearLayout;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.rule.ActivityTestRule;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class StartupRecoveryTest {
    @Rule public ActivityTestRule<MainActivity> activity = new ActivityTestRule<>(MainActivity.class);

    private Object field(MainActivity app, String name) throws Exception {
        Field field = MainActivity.class.getDeclaredField(name);
        field.setAccessible(true);
        return field.get(app);
    }

    private void call(MainActivity app, String name) throws Exception {
        Method method = MainActivity.class.getDeclaredMethod(name);
        method.setAccessible(true);
        method.invoke(app);
    }

    @Test public void startupRevalidatesFilesAndHasNativeDeadline() throws Throwable {
        activity.runOnUiThread(() -> {
            try {
                MainActivity app = activity.getActivity();
                WebView web = (WebView) field(app, "web");
                assertEquals(WebSettings.LOAD_NO_CACHE, web.getSettings().getCacheMode());
                call(app, "watchStartup");
                assertNotNull(field(app, "startupCheck"));
                call(app, "cancelStartupCheck");
                assertNull(field(app, "startupCheck"));
            } catch (Exception e) { throw new AssertionError(e); }
        });
    }

    @Test public void stalledStartupRetriesOnceThenOffersRecoveryWithoutDuplicateScreens() throws Throwable {
        activity.runOnUiThread(() -> {
            try {
                MainActivity app = activity.getActivity();
                call(app, "recoverStartup");
                assertEquals(true, field(app, "recoveredStartup"));
                call(app, "recoverStartup");
                Object message = field(app, "connectionMessage");
                assertNotNull(message);
                assertEquals(View.GONE, ((WebView) field(app, "web")).getVisibility());
                assertTrue(((LinearLayout) message).getChildCount() >= 4);
                call(app, "showConnectionError");
                assertSame(message, field(app, "connectionMessage"));
                assertNull(field(app, "startupCheck"));
            } catch (Exception e) { throw new AssertionError(e); }
        });
    }
}
