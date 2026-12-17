package il.aluma.app;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The morning summary's settings and the digest of the next days (reminders.js digest) – kept in the app's private storage. */
@CapacitorPlugin(name = "AlumaMorning")
public class MorningPlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        SharedPreferences sp = MorningReceiver.prefs(getContext());
        JSObject r = new JSObject();
        r.put("enabled", sp.getBoolean(MorningReceiver.ON, false)); r.put("hour", sp.getInt(MorningReceiver.HOUR, 7)); r.put("minute", sp.getInt(MorningReceiver.MINUTE, 0));
        call.resolve(r);
    }
    @PluginMethod
    public void set(PluginCall call) {
        SharedPreferences sp = MorningReceiver.prefs(getContext());
        sp.edit().putBoolean(MorningReceiver.ON, Boolean.TRUE.equals(call.getBoolean("enabled", false)))
            .putInt(MorningReceiver.HOUR, call.getInt("hour", 7)).putInt(MorningReceiver.MINUTE, call.getInt("minute", 0)).apply();
        MorningReceiver.schedule(getContext());
        if (Boolean.TRUE.equals(call.getBoolean("enabled", false)) && android.os.Build.VERSION.SDK_INT >= 33 && getActivity() != null      // Android 13+: asked once
            && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            androidx.core.app.ActivityCompat.requestPermissions(getActivity(), new String[]{"android.permission.POST_NOTIFICATIONS"}, 4714);
        call.resolve();
    }
    @PluginMethod
    public void setDigest(PluginCall call) {
        MorningReceiver.prefs(getContext()).edit().putString(MorningReceiver.DIGEST, call.getString("days", "{}")).putLong(MorningReceiver.SAVED_AT, call.getDouble("savedAtMs", 0d).longValue()).apply();
        call.resolve();
    }
    /** "שליחת דוגמה עכשיו": today's summary at once (even if empty), to see how it looks */
    @PluginMethod
    public void test(PluginCall call) {
        JSObject r = new JSObject(); r.put("ok", MorningReceiver.post(getContext(), true)); call.resolve(r);
    }
    /** logout: the digest (the account's data) is deleted and the alarm stopped */
    @PluginMethod
    public void clear(PluginCall call) {
        MorningReceiver.prefs(getContext()).edit().clear().apply();
        MorningReceiver.schedule(getContext());
        call.resolve();
    }
}
