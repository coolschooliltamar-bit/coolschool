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
import java.util.HashSet;
import java.util.Set;

/**
 * WhatsApp updates on the phone WITHOUT connecting to WhatsApp: Android's notification access (asked once, in the
 * phone's settings). Only WhatsApp notifications of GROUPS that an admin approved for this account are kept
 * (group, sender's display name, text, time; last 200, in the app's private storage). Everything else – private
 * chats, other groups, other apps – is ignored and never stored. Nothing is sent anywhere.
 */
public class WaNotificationService extends NotificationListenerService {
    static final String PREFS = "aluma-wa", ITEMS = "items", GROUPS = "groups", SEEN = "seen", CHOSEN = "chosen", DISMISS = "dismiss";
    private static final int MAX = 200;

    static String norm(String s) {
        if (s == null) return "";
        String t = Normalizer.normalize(s, Normalizer.Form.NFC).replaceAll("[\\u200e\\u200f\\u202a-\\u202e]", "").replaceAll("[״\"׳']", "");
        return t.replaceAll("\\s+", " ").trim().toLowerCase();
    }
    static Set<String> allowed(Context c) {
        Set<String> out = new HashSet<>();
        try { JSONArray a = new JSONArray(c.getSharedPreferences(PREFS, MODE_PRIVATE).getString(GROUPS, "[]")); for (int i = 0; i < a.length(); i++) out.add(norm(a.getString(i))); } catch (Exception ignored) { }
        return out;
    }

    // the running service (null when notification access is off) – to read what is still in the shade
    private static WaNotificationService live;
    @Override public void onListenerConnected() { live = this; rescan(); }
    @Override public void onListenerDisconnected() { if (live == this) live = null; }
    /** a group was just picked (or a test group added): read its notifications that are STILL in the shade,
     *  so a message that came a moment earlier is not lost (save() skips what is already kept) */
    static void rescan() {
        WaNotificationService s = live; if (s == null) return;
        try { StatusBarNotification[] all = s.getActiveNotifications(); if (all != null) for (StatusBarNotification n : all) s.onNotificationPosted(n); } catch (Exception ignored) { }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            String pkg = sbn.getPackageName();
            if (!"com.whatsapp".equals(pkg) && !"com.whatsapp.w4b".equals(pkg)) return;
            Notification n = sbn.getNotification(); if (n == null) return;
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;          // the "3 new messages" summary
            Bundle x = n.extras; if (x == null) return;
            CharSequence conv = x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE);
            boolean group = x.getBoolean("android.isGroupConversation", false) || conv != null;
            if (!group) return;                                                     // private chats are never read
            String name = conv != null ? conv.toString() : String.valueOf(x.getCharSequence(Notification.EXTRA_TITLE));
            name = name.replaceAll("\\s*\\(\\d+[^)]*\\)\\s*$", "");                  // "הורי ט׳2 (3 הודעות)" → "הורי ט׳2"
            seen(this, name);                                                        // the group's NAME only – to pick from
            Set<String> ok = allowed(this);
            if (!ok.contains(norm(name))) return;                                   // only the picked groups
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
            save(this, name, from, text, at);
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

    static synchronized void save(Context c, String group, String from, String text, long at) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray a = new JSONArray(sp.getString(ITEMS, "[]"));
        String id = Integer.toHexString((group + "|" + from + "|" + text + "|" + (at / 60000)).hashCode());
        for (int i = 0; i < a.length(); i++) if (id.equals(a.getJSONObject(i).optString("id"))) return;   // the same message again (notification update)
        JSONObject o = new JSONObject(); o.put("id", id); o.put("group", group); o.put("from", from); o.put("text", text.length() > 2000 ? text.substring(0, 2000) : text); o.put("at", at);
        a.put(o);
        JSONArray keep = new JSONArray(); for (int i = Math.max(0, a.length() - MAX); i < a.length(); i++) keep.put(a.get(i));
        sp.edit().putString(ITEMS, keep.toString()).apply();
    }
}
