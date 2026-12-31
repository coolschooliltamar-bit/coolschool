package il.aluma.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Set;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;

/** The phone side of WhatsApp updates (WaNotificationService): approved groups in, kept updates out. */
@CapacitorPlugin(name = "AlumaWhatsApp")
public class WaPlugin extends Plugin {
    private boolean enabled() { return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()); }

    // ---------- "share → Aluma" (30.12): a WhatsApp group's invite link from Android's share sheet, or the class-code page ----------
    // Only the text is taken, handed to the page once, and the page asks before it adds a group. Nothing is kept or sent.
    private static String shared = null;
    @Override public void load() { take(getActivity() == null ? null : getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent intent) { super.handleOnNewIntent(intent); take(intent); }
    private void take(Intent i) {
        if (i == null || i.getAction() == null || i.getBooleanExtra("alumaTaken", false) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String text = null;
        try {
            if (Intent.ACTION_SEND.equals(i.getAction())) { CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT); text = t == null ? "" : t.toString(); }
            else if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null && "aluma".equals(i.getData().getScheme()) && "groups".equals(i.getData().getHost())) text = i.getDataString();
        } catch (Exception ignored) { }
        if (text == null) return;
        i.putExtra("alumaTaken", true);                            // the same intent comes again when the screen is rebuilt
        shared = text.length() > 20000 ? text.substring(0, 20000) : text.isEmpty() ? " " : text;
        notifyListeners("shared", new JSObject());
    }
    @PluginMethod
    public void takeShared(PluginCall call) { JSObject r = new JSObject(); r.put("text", shared == null ? "" : shared); shared = null; call.resolve(r); }
    /** Android's share sheet with the class code (the user picks where it goes) */
    @PluginMethod
    public void shareText(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            getActivity().startActivity(Intent.createChooser(i, null)); call.resolve();
        } catch (Exception e) { call.reject("לא נפתח חלון השיתוף בטלפון הזה."); }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject(); r.put("enabled", enabled());
        r.put("notify", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());   // may Aluma show notifications?
        // for the settings check (Android lets no app read or change ANOTHER app's notification settings – only these hints)
        android.content.SharedPreferences sp = getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE);
        r.put("lastAny", sp.getLong(WaNotificationService.LAST_ANY, 0));
        r.put("enabledAt", sp.getLong(WaNotificationService.ENABLED_AT, 0));
        r.put("seenAt", sp.getString(WaNotificationService.SEEN_AT, "{}"));
        r.put("waInstalled", waPackage() != null);
        call.resolve(r);
    }

    private String waPackage() {
        for (String p : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) { try { getContext().getPackageManager().getPackageInfo(p, 0); return p; } catch (Exception ignored) { } }
        return null;
    }
    /** opens WhatsApp's own notification settings page (the user turns "allow notifications" on there – an app cannot do it for them) */
    @PluginMethod
    public void openWaNotifications(PluginCall call) {
        String p = waPackage(); if (p == null) p = "com.whatsapp";
        try {
            Intent i = Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, p)
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + p));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i);
        } catch (Exception e) {
            try { Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + p)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); } catch (Exception ignored) { }
        }
        call.resolve();
    }

    /** the groups an admin approved (from Aluma's server) – the service keeps only these */
    @PluginMethod
    public void setGroups(PluginCall call) {
        JSArray g = call.getArray("groups", new JSArray());
        android.content.SharedPreferences sp = getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE);
        android.content.SharedPreferences.Editor ed = sp.edit().putString(WaNotificationService.GROUPS, g.toString());   // the account using Aluma now
        String account = call.getString("account", "");
        if (!account.isEmpty()) try {                                    // and kept per account: read on, also while another account is in
            JSONObject all = new JSONObject(sp.getString(WaNotificationService.ACCOUNTS, "{}"));
            if (g.length() == 0) all.remove(account); else all.put(account, new JSONArray(g.toString()));
            ed.putString(WaNotificationService.ACCOUNTS, all.toString());
        } catch (Exception ignored) { }
        ed.commit();
        WaNotificationService.rescan();                          // messages of these groups still in the shade
        call.resolve();
    }

    /** names of the groups seen in WhatsApp notifications (to pick from) */
    @PluginMethod
    public void seen(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("groups", new JSArray(getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).getString(WaNotificationService.SEEN, "[]"))); }
        catch (Exception e) { r.put("groups", new JSArray()); }
        call.resolve(r);
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSObject r = new JSObject(); JSArray out = new JSArray();
        try {
            Set<String> ok = WaNotificationService.allowed(getContext());
            JSONArray a = new JSONArray(getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).getString(WaNotificationService.ITEMS, "[]"));
            for (int i = a.length() - 1; i >= 0; i--) { JSONObject o = a.getJSONObject(i); if (ok.contains(WaNotificationService.norm(o.optString("group")))) out.put(o); }
        } catch (Exception ignored) { }
        r.put("items", out); call.resolve(r);
    }

    /** 27.12: the Shahaf app's notifications (ShahafNotes) – on / off (off deletes what was kept) */
    @PluginMethod
    public void setShahafNotes(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        ShahafNotes.setOn(getContext(), on);
        if (on) WaNotificationService.rescan();                   // what the Shahaf app is showing right now
        JSObject r = new JSObject(); r.put("on", on); r.put("enabled", enabled()); call.resolve(r);
    }
    @PluginMethod
    public void shahafNotes(PluginCall call) {
        JSObject r = new JSObject(); JSArray out = new JSArray();
        try { JSONArray a = ShahafNotes.list(getContext()); for (int i = a.length() - 1; i >= 0; i--) out.put(a.getJSONObject(i)); } catch (Exception ignored) { }
        r.put("on", ShahafNotes.on(getContext())); r.put("enabled", enabled()); r.put("items", out); call.resolve(r);
    }

    /** Android's page for notification access (this app's switch where possible) */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i;
        if (Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), WaNotificationService.class).flattenToString());
        } else i = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); } catch (Exception e) { Intent g = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"); g.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(g); }
        call.resolve();
    }

    /** "restricted settings" (Android 13+, an app not from Google Play): the app's info page, ⋮ → allow */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); call.resolve();
    }

    /** the user's own choice of groups, kept by the app (survives updates and signing out/in) */
    @PluginMethod
    public void saveChosen(PluginCall call) {
        JSArray g = call.getArray("groups", new JSArray());
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putString(WaNotificationService.CHOSEN, g.toString()).apply();
        call.resolve();
    }
    @PluginMethod
    public void getChosen(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("groups", new JSArray(getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).getString(WaNotificationService.CHOSEN, "[]"))); }
        catch (Exception e) { r.put("groups", new JSArray()); }
        r.put("dismiss", getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).getBoolean(WaNotificationService.DISMISS, false));
        call.resolve(r);
    }
    /** trusted senders per group ({ group: [names] }, JSON) – only their messages count as changes */
    @PluginMethod
    public void saveTrust(PluginCall call) {
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putString(WaNotificationService.TRUST, call.getString("trust", "{}")).apply();
        call.resolve();
    }
    /** the subject each trusted sender teaches, learned from signatures ({ "group|sender": subject }, JSON) */
    @PluginMethod
    public void saveHints(PluginCall call) {
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putString(WaNotificationService.HINTS, call.getString("hints", "{}")).apply();
        call.resolve();
    }
    /** the next days' timetable (JSON) – to understand messages while Aluma is closed */
    @PluginMethod
    public void setContext(PluginCall call) {
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putString(WaNotificationService.CONTEXT, call.getString("lessons", "[]")).apply();
        call.resolve();
    }
    /** alerts about changes on/off; Android 13+ asks once for permission to show notifications */
    @PluginMethod
    public void setAlerts(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putBoolean(WaNotificationService.ALERTS, on).apply();
        if (on && Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            androidx.core.app.ActivityCompat.requestPermissions(getActivity(), new String[]{"android.permission.POST_NOTIFICATIONS"}, 4711);
        call.resolve();
    }

    /** homework alerts on/off (separate from alerts about changes) */
    @PluginMethod
    public void setHwAlerts(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putBoolean(WaNotificationService.HW_ALERTS, on).apply();
        if (on && Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            androidx.core.app.ActivityCompat.requestPermissions(getActivity(), new String[]{"android.permission.POST_NOTIFICATIONS"}, 4712);
        call.resolve();
    }

    /** clear the picked groups' notifications from the shade after Aluma read them */
    @PluginMethod
    public void setDismiss(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putBoolean(WaNotificationService.DISMISS, on).commit();
        if (on) WaNotificationService.rescan();                  // also what is already there
        call.resolve();
    }

    /** remove EVERY WhatsApp notification from the shade (not only the picked groups'); calls excepted */
    @PluginMethod
    public void setDismissAll(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().putBoolean(WaNotificationService.DISMISS_ALL, on).commit();
        if (on) WaNotificationService.rescan();                  // also what is already there
        call.resolve();
    }

    /** disconnect: delete the kept updates (the user turns notification access off in the settings) */
    @PluginMethod
    public void clear(PluginCall call) {
        getContext().getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE).edit().remove(WaNotificationService.ITEMS).apply();
        call.resolve();
    }

    /**
     * Backup of the WhatsApp settings (idea 2): Android's own "save as" opens, the user picks where (the phone's files,
     * Google Drive…), and the file the page made (groups, trusted senders – no messages) is written there. Nothing else.
     */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "aluma-whatsapp.json");
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("type", "application/json")).putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(call, i, "savedFile"); }
        catch (Exception e) { call.reject("לא נפתח חלון השמירה בטלפון הזה."); }
    }
    @ActivityCallback
    private void savedFile(PluginCall call, ActivityResult result) {
        JSObject r = new JSObject();
        Uri uri = result == null || result.getData() == null ? null : result.getData().getData();
        if (result == null || result.getResultCode() != android.app.Activity.RESULT_OK || uri == null) { r.put("ok", false); r.put("cancelled", true); call.resolve(r); return; }
        try (java.io.OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) throw new java.io.IOException("no stream");
            String b64 = call.getString("base64");   // 31.12: a file attached to a Mashov message (the same "save as")
            byte[] bytes = b64 != null ? android.util.Base64.decode(b64, android.util.Base64.DEFAULT) : call.getString("text", "").getBytes(java.nio.charset.StandardCharsets.UTF_8);
            out.write(bytes);
            r.put("ok", true);
        } catch (Exception e) { r.put("ok", false); r.put("message", "הקובץ לא נשמר."); }
        call.resolve(r);
    }
}
