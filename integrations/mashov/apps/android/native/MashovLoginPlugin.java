package il.aluma.app;

import android.app.Activity;
import android.content.Intent;
import android.webkit.CookieManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Login through Mashov's own site (SMS / the Ministry's unified login / a password typed there).
 * Opens MashovLoginActivity with Mashov's real login page; Aluma never sees the password or the SMS code –
 * it gets back only the session Mashov's page created (student id, CSRF header, cookies).
 */
@CapacitorPlugin(name = "MashovLogin")
public class MashovLoginPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        Intent i = new Intent(getContext(), MashovLoginActivity.class);
        i.putExtra("url", call.getString("url", "https://web.mashov.info/students/login"));
        if (call.getString("hint") != null) i.putExtra("hint", call.getString("hint"));
        startActivityForResult(call, i, "loginResult");
    }

    @ActivityCallback
    private void loginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        Intent d = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || d == null) { r.put("ok", false); call.resolve(r); return; }
        r.put("ok", true);
        r.put("userId", d.getStringExtra("userId"));
        r.put("csrf", d.getStringExtra("csrf"));
        r.put("cookie", d.getStringExtra("cookie"));
        r.put("tz", d.getStringExtra("tz"));
        r.put("login", d.getStringExtra("login"));
        call.resolve(r);
    }

    /** logout: Mashov's cookies are removed from the app */
    @PluginMethod
    public void clear(PluginCall call) {
        CookieManager.getInstance().removeAllCookies(done -> { CookieManager.getInstance().flush(); call.resolve(); });
    }
}
