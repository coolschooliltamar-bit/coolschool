package il.aluma.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Shahaf (שחף) updates WITHOUT logging in to Shahaf (27.12, the user's choice): most students use the Shahaf app with the
 * Ministry of Education's login, which Aluma cannot use. The Shahaf app already shows the day's changes as notifications
 * ("בוטל", "מילוי מקום", "החלפת חדר"…), so Aluma reads THOSE – through the same notification access as WhatsApp
 * (WaNotificationService). Only notifications of the Shahaf app are read, only while the user turned the switch on
 * (settings → משוב → "לקרוא את ההתראות של אפליקציית שחף"). Title + text + time, last 100, in the app's private storage.
 * Nothing is sent anywhere; the text is understood on the phone (wa-understand.js), never by an AI.
 */
public class ShahafNotes {
    static final String PREFS = "aluma-shahaf-notes", ON = "on", ITEMS = "items";
    private static final int MAX = 100;

    /** the Shahaf app (com.shahafsoft.timetableapp) – and any other app of Shahaf's maker, in case the name differs */
    static boolean isShahaf(String pkg) { return pkg != null && (pkg.equals("com.shahafsoft.timetableapp") || pkg.startsWith("com.shahafsoft.") || pkg.contains("shahaf")); }
    static boolean on(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ON, false); }
    static void setOn(Context c, boolean v) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(ON, v);
        if (!v) e.remove(ITEMS);                                   // turned off: what was kept is deleted
        e.apply();
    }

    static void handle(Context c, StatusBarNotification sbn) {
        try {
            if (!on(c)) return;
            Notification n = sbn.getNotification(); if (n == null) return;
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle x = n.extras; if (x == null) return;
            CharSequence t = x.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence b = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (b == null) b = x.getCharSequence(Notification.EXTRA_TEXT);
            String title = t == null ? "" : t.toString().trim(), text = b == null ? "" : b.toString().trim();
            if (title.isEmpty() && text.isEmpty()) return;
            save(c, title, text, sbn.getPostTime());
        } catch (Exception ignored) { }
    }

    static synchronized void save(Context c, String title, String text, long at) {
        try {
            SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray a = new JSONArray(sp.getString(ITEMS, "[]"));
            for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); if (o.optString("title").equals(title) && o.optString("text").equals(text)) return; }   // the same note again (rescan / update)
            JSONObject o = new JSONObject(); o.put("id", Long.toString(at, 36) + Integer.toString(Math.abs((title + text).hashCode()) % 1296, 36));
            o.put("title", title.length() > 200 ? title.substring(0, 200) : title); o.put("text", text.length() > 1000 ? text.substring(0, 1000) : text); o.put("at", at);
            a.put(o); JSONArray keep = new JSONArray(); for (int i = Math.max(0, a.length() - MAX); i < a.length(); i++) keep.put(a.get(i));
            sp.edit().putString(ITEMS, keep.toString()).apply();
        } catch (Exception ignored) { }
    }

    static JSONArray list(Context c) {
        try { return new JSONArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(ITEMS, "[]")); } catch (Exception e) { return new JSONArray(); }
    }
}
