package il.aluma.app;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The morning summary's settings and the digest of the next days (reminders.js digest) – kept in the app's private storage.
 * Also: reading the summary aloud (MorningSpeakService), the new-grade notification (new-grades.js) and the
 * battery-optimization check (battery.js) – small phone-only helpers that belong to the same notifications page.
 */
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
    /** the trainer's morning check (admins only – app.js applyRole): on / off; "test" = check the server now */
    @PluginMethod
    public void trainerWatch(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        boolean was = MorningReceiver.prefs(getContext()).getBoolean(MorningReceiver.TRAINER_ON, false);
        MorningReceiver.prefs(getContext()).edit().putBoolean(MorningReceiver.TRAINER_ON, on).apply();
        MorningReceiver.scheduleTrainer(getContext());
        if (on && !was && android.os.Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            androidx.core.app.ActivityCompat.requestPermissions(getActivity(), new String[]{"android.permission.POST_NOTIFICATIONS"}, 4714);
        JSObject r = new JSObject(); r.put("on", on); call.resolve(r);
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
        MorningReceiver.prefs(getContext()).edit().clear().apply();   // also the trainer's check (an admin's account turns it on again)
        MorningReceiver.schedule(getContext()); MorningReceiver.scheduleTrainer(getContext());
        call.resolve();
    }

    /** reading the summary aloud now (the "🔊" button in Aluma) – Android's own text-to-speech, nothing sent anywhere */
    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        JSObject r = new JSObject();
        if (text == null || text.trim().isEmpty()) { r.put("ok", false); r.put("message", "אין מה להקריא."); call.resolve(r); return; }
        try { getContext().startService(new android.content.Intent(getContext(), MorningSpeakService.class).putExtra(MorningSpeakService.TEXT, text)); r.put("ok", true); }
        catch (Exception e) { r.put("ok", false); r.put("message", "לא הצלחתי להפעיל את ההקראה."); }
        call.resolve(r);
    }
    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        try { getContext().stopService(new android.content.Intent(getContext(), MorningSpeakService.class)); } catch (Exception ignored) { }
        call.resolve();
    }

    /** a notification from Aluma (now: "ציון חדש במשוב" – the subject only, never the score) */
    @PluginMethod
    public void notify(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", MorningReceiver.notice(getContext(), call.getString("title", "אלומה"), call.getString("body", ""), "grades".equals(call.getString("kind", ""))));
        call.resolve(r);
    }

    /** is Aluma limited by the phone's battery saving? (the morning summary and WhatsApp may then come late) */
    @PluginMethod
    public void battery(PluginCall call) {
        JSObject r = new JSObject();
        boolean ignoring = true;
        if (android.os.Build.VERSION.SDK_INT >= 23) {
            android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        r.put("ignoring", ignoring); r.put("maker", android.os.Build.MANUFACTURER == null ? "" : android.os.Build.MANUFACTURER);
        call.resolve(r);
    }
    /** opens the phone's battery-optimization list (the user picks Aluma → "ללא הגבלה"); else the app's info page */
    @PluginMethod
    public void openBattery(PluginCall call) {
        android.content.Context c = getContext();
        try {
            android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception e) {
            try { c.startActivity(new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + c.getPackageName())).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { }
        }
        call.resolve();
    }
}
