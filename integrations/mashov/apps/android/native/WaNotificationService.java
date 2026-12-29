package il.aluma.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

/**
 * WhatsApp updates on the phone WITHOUT connecting to WhatsApp: Android's notification access (asked once, in the
 * phone's settings). Only WhatsApp notifications of GROUPS that an admin approved for this account are kept
 * (group, sender's display name, text, time; last 200, in the app's private storage). Everything else – private
 * chats, other groups, other apps – is ignored and never stored. Nothing is sent anywhere.
 */
public class WaNotificationService extends NotificationListenerService {
    static final String PREFS = "aluma-wa", ITEMS = "items", GROUPS = "groups", SEEN = "seen", CHOSEN = "chosen", DISMISS = "dismiss", TRUST = "trust", HINTS = "hints", DISMISS_ALL = "dismissAll", ACCOUNTS = "accounts", CONTEXT = "context", ALERTS = "alerts", ALERTED = "alerted", HW_ALERTS = "hwalerts", LAST_ANY = "lastAny", ENABLED_AT = "enabledAt", SEEN_AT = "seenAt";
    static final String CHANNEL = "aluma-changes";
    private static final int MAX = 200;

    static String norm(String s) {
        if (s == null) return "";
        String t = Normalizer.normalize(s, Normalizer.Form.NFC).replaceAll("[\\u00ad\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]", "").replaceAll("[״\"׳']", "");
        return t.replaceAll("\\s+", " ").trim().toLowerCase();
    }
    /** the groups of EVERY account that picked groups on this phone: their messages are kept, also while another
     *  account is signed in (each account is handed only its own groups' messages – allowed() / WaPlugin.list) */
    static Set<String> reading(Context c) {
        Set<String> out = allowed(c);
        try {
            JSONObject all = new JSONObject(c.getSharedPreferences(PREFS, MODE_PRIVATE).getString(ACCOUNTS, "{}"));
            for (java.util.Iterator<String> it = all.keys(); it.hasNext(); ) { JSONArray a = all.optJSONArray(it.next()); if (a != null) for (int i = 0; i < a.length(); i++) out.add(norm(a.getString(i))); }
        } catch (Exception ignored) { }
        return out;
    }
    /** the groups of the account using Aluma now (or the last one, after a logout) – what is shown and alerted */
    static Set<String> allowed(Context c) {
        Set<String> out = new HashSet<>();
        try { JSONArray a = new JSONArray(c.getSharedPreferences(PREFS, MODE_PRIVATE).getString(GROUPS, "[]")); for (int i = 0; i < a.length(); i++) out.add(norm(a.getString(i))); } catch (Exception ignored) { }
        return out;
    }

    // the running service (null when notification access is off) – to read what is still in the shade
    private static WaNotificationService live;
    @Override public void onListenerConnected() {
        live = this;
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!sp.contains(ENABLED_AT)) sp.edit().putLong(ENABLED_AT, System.currentTimeMillis()).apply();   // to tell "no WhatsApp notifications yet" from "WhatsApp's notifications are off"
        rescan();
    }
    // the settings check: WHEN WhatsApp last showed a notification (any chat – only the time, nothing else) and when each group did
    private static long lastAnySaved = 0;
    private static final java.util.Map<String, Long> groupSaved = new java.util.HashMap<>();
    static void markAny(Context c, long at) {
        if (at - lastAnySaved < 60_000) return; lastAnySaved = at;
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putLong(LAST_ANY, at).apply();
    }
    static void markGroup(Context c, String name, long at) {
        String k = norm(name); Long was = groupSaved.get(k); if (was != null && at - was < 60_000) return; groupSaved.put(k, at);
        try { SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE); JSONObject o = new JSONObject(sp.getString(SEEN_AT, "{}")); o.put(k, at); sp.edit().putString(SEEN_AT, o.toString()).apply(); } catch (Exception ignored) { }
    }
    @Override public void onListenerDisconnected() { if (live == this) live = null; }
    /** a group was just picked (or a test group added): read its notifications that are STILL in the shade,
     *  so a message that came a moment earlier is not lost (save() skips what is already kept) */
    static void rescan() {
        WaNotificationService s = live; if (s == null) return;
        try { StatusBarNotification[] all = s.getActiveNotifications(); if (all != null) for (StatusBarNotification n : all) s.onNotificationPosted(n); } catch (Exception ignored) { }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        handle(sbn);
        // "לנקות את כל ההתראות של וואטסאפ" (the user's choice): every WhatsApp notification is removed from the shade –
        // private chats and other groups too. Those are only removed, never read or kept. Calls are never touched.
        try {
            String pkg = sbn.getPackageName();
            if (("com.whatsapp".equals(pkg) || "com.whatsapp.w4b".equals(pkg)) && getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(DISMISS_ALL, false)) {
                Notification n = sbn.getNotification();
                boolean call = n != null && (Notification.CATEGORY_CALL.equals(n.category) || (n.flags & (Notification.FLAG_ONGOING_EVENT | Notification.FLAG_FOREGROUND_SERVICE)) != 0 || n.fullScreenIntent != null);
                if (!call) cancelNotification(sbn.getKey());
            }
        } catch (Exception ignored) { }
    }

    private void handle(StatusBarNotification sbn) {
        try {
            String pkg = sbn.getPackageName();
            if (ShahafNotes.isShahaf(pkg)) { ShahafNotes.handle(this, sbn); return; }   // 27.12: the Shahaf app's notifications (only while the switch is on)
            if (!"com.whatsapp".equals(pkg) && !"com.whatsapp.w4b".equals(pkg)) return;
            Notification n = sbn.getNotification(); if (n == null) return;
            markAny(this, sbn.getPostTime());
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;          // the "3 new messages" summary
            Bundle x = n.extras; if (x == null) return;
            CharSequence conv = x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE);
            boolean group = x.getBoolean("android.isGroupConversation", false) || conv != null;
            if (!group) return;                                                     // private chats are never read
            String name = conv != null ? conv.toString() : String.valueOf(x.getCharSequence(Notification.EXTRA_TITLE));
            name = name.replaceAll("\\s*\\(\\d+[^)]*\\)\\s*$", "");                  // "הורי ט׳2 (3 הודעות)" → "הורי ט׳2"
            seen(this, name);                                                        // the group's NAME only – to pick from
            markGroup(this, name, sbn.getPostTime());
            Set<String> ok = reading(this);
            if (!ok.contains(norm(name))) return;                                   // only the picked groups (of any account on this phone)
            String from = "", text = null; long at = sbn.getPostTime();
            Parcelable[] msgs = x.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (msgs != null && msgs.length > 0 && msgs[msgs.length - 1] instanceof Bundle) {
                Bundle m = (Bundle) msgs[msgs.length - 1];
                CharSequence t = m.getCharSequence("text"); CharSequence s = m.getCharSequence("sender");
                text = t == null ? null : t.toString(); from = s == null ? "" : s.toString(); at = m.getLong("time", at);
            }
            if (text == null) {                                                     // older layout: "sender: text"
                CharSequence t = x.getCharSequence(Notification.EXTRA_TEXT); if (t == null) return;
                text = t.toString(); int i = text.indexOf(": "); if (i > 0 && i < 40) { from = text.substring(0, i); text = text.substring(i + 2); }
            }
            text = text.trim(); if (text.isEmpty()) return;
            String id = save(this, name, from, text, at);
            if (id != null) { alert(this, id, name, from, text, at); alertHomework(this, id, name, from, text, at); }
            // "clear what Aluma read": remove the notification from the shade (only the picked groups' – never others)
            if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(DISMISS, false)) { try { cancelNotification(sbn.getKey()); } catch (Exception ignored) { } }
        } catch (Exception ignored) { }
    }

    static synchronized void seen(Context c, String name) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
            JSONArray a = new JSONArray(sp.getString(SEEN, "[]"));
            for (int i = 0; i < a.length(); i++) if (norm(a.getString(i)).equals(norm(name))) return;
            a.put(name); JSONArray keep = new JSONArray(); for (int i = Math.max(0, a.length() - 60); i < a.length(); i++) keep.put(a.get(i));
            sp.edit().putString(SEEN, keep.toString()).apply();
        } catch (Exception ignored) { }
    }

    // ---------- a change in the timetable written by a trusted sender → a notification (also while Aluma is closed) ----------
    static String who(String s) { return norm(s).replaceAll("^[~\\s\\u00a0\\u202f]+", ""); }
    /** the same person: one name's words are all whole words of the other ("מירב" = "מירב צבירי"; "חיה" is not "אחיה") – as sameName in whatsapp-live.js */
    static boolean sameName(String a, String b) {
        String[] x = a.replaceAll("[^\\p{L}\\p{N}]+", " ").trim().split(" "), y = b.replaceAll("[^\\p{L}\\p{N}]+", " ").trim().split(" ");
        if (x[0].isEmpty() || y[0].isEmpty()) return false;
        String[] sh = x.length <= y.length ? x : y; java.util.List<String> lo = java.util.Arrays.asList(x.length <= y.length ? y : x);
        for (String w : sh) if (!lo.contains(w)) return false;
        return true;
    }
    static boolean trusted(Context c, String group, String from) {
        try {
            JSONObject all = new JSONObject(c.getSharedPreferences(PREFS, MODE_PRIVATE).getString(TRUST, "{}"));
            JSONArray t = all.optJSONArray(norm(group)); if (t == null || t.length() == 0) return true;   // no list = everyone
            String f = who(from); if (f.isEmpty()) return false;
            for (int i = 0; i < t.length(); i++) if (sameName(f, who(t.optString(i)))) return true;
        } catch (Exception ignored) { }
        return false;
    }
    /** the group's name + the subject the sender teaches (learned from a signature, here or in Aluma) – same as groupOf in whatsapp-live.js */
    static String groupOf(Context c, String group, String from, String text) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
            JSONObject h = new JSONObject(sp.getString(HINTS, "{}")); String key = norm(group) + "|" + who(from);
            String s = WaUnderstand.signatureSubject(text);
            if (s != null && !s.equals(h.optString(key, null))) { h.put(key, s); sp.edit().putString(HINTS, h.toString()).apply(); }
            String hint = h.optString(key, ""); return hint.isEmpty() ? group : group + " " + hint;
        } catch (Exception e) { return group; }
    }
    static List<WaUnderstand.Lesson> lessons(Context c) {
        List<WaUnderstand.Lesson> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(c.getSharedPreferences(PREFS, MODE_PRIVATE).getString(CONTEXT, "[]"));
            for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i);
                out.add(new WaUnderstand.Lesson(o.optString("subject"), o.optString("day"), o.isNull("lesson") ? null : o.optInt("lesson"), o.isNull("start") ? null : o.optString("start"), o.optString("teacher"))); }
        } catch (Exception ignored) { }
        return out;
    }
    static synchronized void alert(Context c, String id, String group, String from, String text, long at) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
            if (!sp.getBoolean(ALERTS, true) || System.currentTimeMillis() - at > 6 * 3600_000L) return;
            if (!trusted(c, group, from) || !allowed(c).contains(norm(group))) return;          // alerts: only the current account's groups
            Calendar when = Calendar.getInstance(); when.setTimeInMillis(at);
            WaUnderstand.Result r = WaUnderstand.understand(text, lessons(c), when, groupOf(c, group, from, text));
            if (r == null || Boolean.FALSE.equals(r.relevant)) return;
            if (r.day.compareTo(WaUnderstand.ymd(Calendar.getInstance())) < 0) return;              // about a day that passed
            post(c, id, CHANNEL, "שינויים במערכת", "שיעור שבוטל, מילוי מקום, החלפת חדר – מהקבוצות שבחרת", r.summary, group, from, text);
        } catch (Exception ignored) { }
    }

    /** homework from a trusted sender (pages, exercises, "להגיש"…) → a notification, if homework alerts are on */
    static synchronized void alertHomework(Context c, String id, String group, String from, String text, long at) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
            if (!sp.getBoolean(HW_ALERTS, true) || System.currentTimeMillis() - at > 24 * 3600_000L) return;
            if (!trusted(c, group, from) || !allowed(c).contains(norm(group))) return;
            WaUnderstand.Homework h = WaUnderstand.homework(text, lessons(c), groupOf(c, group, from, text)); if (h == null) return;
            StringBuilder t = new StringBuilder("שיעורי בית"); if (h.subject != null) t.append(" ב").append(h.subject);
            if (h.pages != null || h.exercises != null) t.append(" – ").append(h.pages != null ? "עמ' " + h.pages : "").append(h.pages != null && h.exercises != null ? ", " : "").append(h.exercises != null ? h.exercises : "");
            if (h.due != null) t.append(" (").append(h.due.startsWith("היום עד") || h.due.startsWith("בעוד") ? h.due : "שבוע הבא".equals(h.due) ? "לשבוע הבא" : "עד " + h.due).append(")");   // same words as hwSummary in whatsapp-live.js
            post(c, id + ":hw", "aluma-homework", "שיעורי בית", "שיעורי בית שנשלחו בקבוצות שבחרת", t.toString(), group, from, text);
        } catch (Exception ignored) { }
    }
    /** shows one notification, once per key */
    static void post(Context c, String key, String channel, String chName, String chDesc, String title, String group, String from, String text) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray done = new JSONArray(sp.getString(ALERTED, "[]"));
        for (int i = 0; i < done.length(); i++) if (key.equals(done.optString(i))) return;          // once per message
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(channel) == null) {
            NotificationChannel ch = new NotificationChannel(channel, chName, NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription(chDesc); nm.createNotificationChannel(ch);
        }
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(c, key.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String by = from == null || from.isEmpty() ? group : from.replaceAll("^[~\\s]+", "") + " · " + group;
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, channel).setSmallIcon(c.getApplicationInfo().icon)
            .setContentTitle(title).setContentText("וואטסאפ – " + by)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(title + "\n\"" + text + "\"\n(וואטסאפ – " + by + ")"))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER).setAutoCancel(true);
        if (pi != null) b.setContentIntent(pi);
        nm.notify(key.hashCode(), b.build());
        done.put(key); JSONArray keep = new JSONArray(); for (int i = Math.max(0, done.length() - 200); i < done.length(); i++) keep.put(done.get(i));
        sp.edit().putString(ALERTED, keep.toString()).apply();
    }

    /** keeps a message; returns its id when it is new (null when it was kept before) */
    static synchronized String save(Context c, String group, String from, String text, long at) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray a = new JSONArray(sp.getString(ITEMS, "[]"));
        String id = Integer.toHexString((group + "|" + from + "|" + text + "|" + (at / 60000)).hashCode());
        for (int i = 0; i < a.length(); i++) if (id.equals(a.getJSONObject(i).optString("id"))) return null;   // the same message again (notification update)
        JSONObject o = new JSONObject(); o.put("id", id); o.put("group", group); o.put("from", from); o.put("text", text.length() > 2000 ? text.substring(0, 2000) : text); o.put("at", at);
        a.put(o);
        JSONArray keep = new JSONArray(); for (int i = Math.max(0, a.length() - MAX); i < a.length(); i++) keep.put(a.get(i));
        sp.edit().putString(ITEMS, keep.toString()).apply();
        return id;
    }
}
