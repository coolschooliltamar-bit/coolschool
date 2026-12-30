package il.aluma.app;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The strips above and below the page (status bar + navigation bar).
 * The page does not draw behind the system bars, so Android showed its default gray (#303030) there.
 * The page tells us its own background color (light / dark mode) and the strips take it; the bar icons
 * are dark on a light page and light on a dark one. Nothing else is read or kept.
 */
@CapacitorPlugin(name = "AlumaBars")
public class BarsPlugin extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        final String hex = call.getString("color", "");
        final boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        final int color;
        try { color = Color.parseColor(hex); } catch (Exception e) { call.reject("bad color"); return; }
        getActivity().runOnUiThread(() -> {
            apply(getActivity().getWindow(), color, light);
            call.resolve();
        });
    }

    /** also used by MainActivity before the page has loaded */
    @SuppressWarnings("deprecation")
    static void apply(Window window, int color, boolean light) {
        if (window == null) return;
        View decor = window.getDecorView();
        decor.setBackgroundColor(color);                       // Android 15+: the area behind the bars (the page is padded away from them)
        if (Build.VERSION.SDK_INT < 35) {                      // older Android: the bars have their own color
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(window, decor);
        c.setAppearanceLightStatusBars(light);
        c.setAppearanceLightNavigationBars(light);
    }
}
