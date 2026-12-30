package il.aluma.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * The morning summary: one notification on school mornings, also when Aluma is closed. It joins
 *  - the digest Aluma saved at its last update from Mashov (tests, work to hand in, the first lesson – reminders.js digest), and
 *  - the WhatsApp updates about today from trusted senders, understood on the phone (WaUnderstand) – never sent anywhere.
 * A day with no lessons and nothing to say (a weekend, a holiday) gets no notification.
 */
public class MorningReceiver extends BroadcastReceiver {
    static final String PREFS = "aluma-morning", ON = "on", HOUR = "hour", MINUTE = "minute", DIGEST = "digest", SAVED_AT = "savedAt", LAST = "last";
    static final String ACTION = "il.aluma.app.MORNING", CHANNEL = "aluma-morning";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i == null ? null : i.getAction();
        if (TRAINER_ACTION.equals(a)) { checkTrainer(c, goAsync()); return; }
        if (ACTION.equals(a)) post(c, false);
        schedule(c);                                             // the next morning (also after a restart / an update)
        scheduleTrainer(c);
    }

    // ---------- the trainer (admins only): "the night's results wait for your approval" ----------
    // Aluma's trainer (a PC app) trains at night; its results wait on Aluma's server until an admin approves them in
    // Aluma (דף ניהול → לימודים מהמאמן). At 07:30 the phone asks the server only HOW MANY wait (no login, no content)
    // and shows one notification if there are any. Turned on by Aluma for an admin account (roles.js / app.js).
    static final String TRAINER_ON = "trainer", TRAINER_ACTION = "il.aluma.app.TRAINER", TRAINER_CHANNEL = "aluma-trainer";
    static final String SERVER = "https://aluma.aluma-school.workers.dev", ORIGIN = "https://coolschooliltamar-bit.github.io";
    static PendingIntent trainerPending(Context c) {
        Intent i = new Intent(c, MorningReceiver.class).setAction(TRAINER_ACTION);
        return PendingIntent.getBroadcast(c, 4721, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static void scheduleTrainer(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); if (am == null) return;
        am.cancel(trainerPending(c));
        if (!prefs(c).getBoolean(TRAINER_ON, false)) return;
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, 7); t.set(Calendar.MINUTE, 30); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis() + 30_000) t.add(Calendar.DAY_OF_MONTH, 1);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), trainerPending(c));   // not exact: within a few minutes
    }
    static void checkTrainer(Context c, BroadcastReceiver.PendingResult done) {
        new Thread(() -> {
            java.net.HttpURLConnection h = null;
            try {
                if (prefs(c).getBoolean(TRAINER_ON, false)) {
                    h = (java.net.HttpURLConnection) new java.net.URL(SERVER + "/router/trainer/waiting").openConnection();
                    h.setConnectTimeout(15000); h.setReadTimeout(15000); h.setRequestProperty("Origin", ORIGIN);
                    if (h.getResponseCode() == 200) {
                        StringBuilder b = new StringBuilder();
                        try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(h.getInputStream(), "UTF-8"))) { String line; while ((line = r.readLine()) != null) b.append(line); }
                        JSONObject o = new JSONObject(b.toString());
                        int lessons = o.optInt("lessons", 0), specials = o.optInt("specials", 0);
                        if (lessons + specials > 0) trainerNotice(c, lessons, specials);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (h != null) h.disconnect();
                scheduleTrainer(c);
                done.finish();
            }
        }).start();
    }
    static boolean trainerNotice(Context c, int lessons, int specials) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return false;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(TRAINER_CHANNEL) == null) {
                NotificationChannel nc = new NotificationChannel(TRAINER_CHANNEL, "המאמן של אלומה", NotificationManager.IMPORTANCE_DEFAULT);
                nc.setDescription("בבוקר, כשהמאמן סיים לילה ויש לימודים שמחכים לאישור (רק למנהלים)"); nm.createNotificationChannel(nc);
            }
            String body = (lessons > 0 ? lessons + " לימודים מחכים לאישור" : "") + (lessons > 0 && specials > 0 ? " · " : "") + (specials > 0 ? specials + " מקרים מיוחדים" : "") + ". באלומה: דף ניהול ← לימודים מהמאמן.";
            Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            PendingIntent pi = open == null ? null : PendingIntent.getActivity(c, 4723, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            NotificationCompat.Builder nb = new NotificationCompat.Builder(c, TRAINER_CHANNEL).setSmallIcon(c.getApplicationInfo().icon)
                .setContentTitle("המאמן של אלומה סיים את הלילה").setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setAutoCancel(true);
            if (pi != null) nb.setContentIntent(pi);
            nm.notify(4722, nb.build());
            return true;
        } catch (Exception ignored) { return false; }
    }

    static PendingIntent pending(Context c) {
        Intent i = new Intent(c, MorningReceiver.class).setAction(ACTION);
        return PendingIntent.getBroadcast(c, 4711, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); if (am == null) return;
        am.cancel(pending(c));
        SharedPreferences sp = prefs(c); if (!sp.getBoolean(ON, false)) return;
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, sp.getInt(HOUR, 7)); t.set(Calendar.MINUTE, sp.getInt(MINUTE, 0)); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis() + 30_000) t.add(Calendar.DAY_OF_MONTH, 1);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pending(c));   // not exact (no special permission): within a few minutes
    }

    /** today's WhatsApp updates from trusted senders in the picked groups (the same rules as the alerts) */
    static List<String> whatsapp(Context c, String today) {
        Set<String> out = new LinkedHashSet<>();
        try {
            SharedPreferences wa = c.getSharedPreferences(WaNotificationService.PREFS, Context.MODE_PRIVATE);
            JSONArray items = new JSONArray(wa.getString(WaNotificationService.ITEMS, "[]"));
            List<WaUnderstand.Lesson> ls = WaNotificationService.lessons(c);
            for (int k = 0; k < items.length(); k++) {
                JSONObject o = items.getJSONObject(k); long at = o.optLong("at");
                if (System.currentTimeMillis() - at > 4 * 86400_000L) continue;
                String group = o.optString("group"), from = o.optString("from"), text = o.optString("text");
                if (!WaNotificationService.trusted(c, group, from) || !WaNotificationService.allowed(c).contains(WaNotificationService.norm(group))) continue;
                Calendar when = Calendar.getInstance(); when.setTimeInMillis(at);
                WaUnderstand.Result r = WaUnderstand.understand(text, ls, when, WaNotificationService.groupOf(c, group, from, text));
                if (r == null || Boolean.FALSE.equals(r.relevant) || !today.equals(r.day)) continue;
                out.add(r.summary);
            }
        } catch (Exception ignored) { }
        return new ArrayList<>(out);
    }

    /** builds and shows today's summary; force = the "send an example now" button (shown even on a day with nothing) */
    static boolean post(Context c, boolean force) {
        try {
            SharedPreferences sp = prefs(c);
            String today = WaUnderstand.ymd(Calendar.getInstance());
            if (!force && today.equals(sp.getString(LAST, ""))) return false;                 // once a day
            JSONObject days = new JSONObject(sp.getString(DIGEST, "{}"));
            JSONObject e = days.optJSONObject(today);
            int lessons = e == null ? 0 : e.optInt("lessons", 0);
            String first = e == null ? "" : e.optString("first", "");
            List<String> lines = new ArrayList<>(), wa = whatsapp(c, today);
            if (e != null) { JSONArray l = e.optJSONArray("lines"); if (l != null) for (int k = 0; k < l.length(); k++) lines.add(l.optString(k)); }
            if (!force && lessons == 0 && lines.isEmpty() && wa.isEmpty()) return false;     // no school today
            StringBuilder b = new StringBuilder();
            for (String s : wa) b.append("• ").append(s).append('\n');
            for (String s : lines) b.append("• ").append(s).append('\n');
            if (wa.isEmpty() && lines.isEmpty()) b.append(e == null ? "אין עדיין מידע על היום – פתחו את אלומה כדי לעדכן ממשוב.\n" : "אין שינויים ידועים היום.\n");
            if (!first.isEmpty()) b.append("השיעור הראשון: ").append(first).append('\n');
            long saved = sp.getLong(SAVED_AT, 0);
            if (saved > 0 && System.currentTimeMillis() - saved > 36 * 3600_000L) b.append("(המידע ממשוב לא עודכן יותר מיום – פתחו את אלומה לעדכון)\n");
            String title = wa.isEmpty() ? "בוקר טוב – מה יש היום" : "בוקר טוב – יש שינויים היום";
            String body = b.toString().trim();

            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return false;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "סיכום בוקר", NotificationManager.IMPORTANCE_DEFAULT);
                ch.setDescription("התראה אחת בבוקר: מה השתנה היום, ממשוב ומוואטסאפ"); nm.createNotificationChannel(ch);
            }
            Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            PendingIntent pi = open == null ? null : PendingIntent.getActivity(c, 4712, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            String firstLine = body.contains("\n") ? body.substring(0, body.indexOf('\n')) : body;
            NotificationCompat.Builder nb = new NotificationCompat.Builder(c, CHANNEL).setSmallIcon(c.getApplicationInfo().icon)
                .setContentTitle(title).setContentText(firstLine).setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_REMINDER).setAutoCancel(true);
            if (pi != null) nb.setContentIntent(pi);
            // "🔊 הקראה": Android reads the summary aloud (MorningSpeakService) – without opening Aluma
            Intent say = new Intent(c, MorningSpeakService.class).putExtra(MorningSpeakService.TEXT, title + ". " + body);
            nb.addAction(0, "🔊 הקראה", PendingIntent.getService(c, 4715, say, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            nm.notify(4713, nb.build());
            if (!force) sp.edit().putString(LAST, today).apply();
            return true;
        } catch (Exception ignored) { return false; }
    }

    static final String GRADES_CHANNEL = "aluma-grades";
    /** another notification from Aluma while it is open (new-grades.js: "ציון חדש במשוב") – its own channel, so it can be turned off alone */
    static boolean notice(Context c, String title, String body, boolean grades) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return false;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            String ch = grades ? GRADES_CHANNEL : CHANNEL;
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ch) == null) {
                NotificationChannel nc = new NotificationChannel(ch, grades ? "ציונים חדשים" : "סיכום בוקר", NotificationManager.IMPORTANCE_DEFAULT);
                nc.setDescription(grades ? "כשמופיע ציון חדש במשוב (רק המקצוע – הציון עצמו מוצג רק באלומה)" : "התראה אחת בבוקר: מה השתנה היום, ממשוב ומוואטסאפ");
                nm.createNotificationChannel(nc);
            }
            Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            PendingIntent pi = open == null ? null : PendingIntent.getActivity(c, 4716, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            NotificationCompat.Builder nb = new NotificationCompat.Builder(c, ch).setSmallIcon(c.getApplicationInfo().icon)
                .setContentTitle(title).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
            if (pi != null) nb.setContentIntent(pi);
            nm.notify(grades ? 4717 : 4718, nb.build());
            return true;
        } catch (Exception ignored) { return false; }
    }
}
