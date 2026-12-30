package il.aluma.app;

import android.app.Service;
import android.content.Intent;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.widget.Toast;
import java.util.Locale;

/**
 * Reads the morning summary aloud (idea 6): from the "🔊 הקראה" button on the morning notification (without opening
 * Aluma) or from Aluma's settings. Android's own text-to-speech engine, in Hebrew; the text never leaves the phone.
 * A short-lived service: it stops by itself when the reading ends (or after 3 minutes at most).
 */
public class MorningSpeakService extends Service implements TextToSpeech.OnInitListener {
    static final String TEXT = "text";
    private static final String UTT = "aluma-morning";
    private TextToSpeech tts;
    private boolean ready = false;
    private String pending = null;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String t = intent == null ? null : intent.getStringExtra(TEXT);
        if (t == null || t.trim().isEmpty()) { stopSelf(); return START_NOT_STICKY; }
        pending = clean(t);
        main.removeCallbacksAndMessages(null);
        main.postDelayed(this::stopSelf, 180_000);                 // never left running
        if (tts == null) tts = new TextToSpeech(getApplicationContext(), this);
        else if (ready) say();
        return START_NOT_STICKY;
    }

    /** "• א\n• ב" → sentences the voice reads well */
    static String clean(String t) {
        return t.replaceAll("(?m)^[•\\s]+", "").replaceAll("\n+", ". ").replaceAll("\\.\\s*\\.", ".").replaceAll("[()]", ", ").replaceAll("\\s+", " ").trim();
    }

    @Override
    public void onInit(int status) {
        if (status != TextToSpeech.SUCCESS) { tell("אין בטלפון מנוע הקראה. אפשר להתקין את \"Speech Services by Google\" מחנות Play."); stopSelf(); return; }
        int r = tts.setLanguage(new Locale("he", "IL"));
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) r = tts.setLanguage(new Locale("iw", "IL"));
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
            tell("אין בטלפון קול בעברית. מוסיפים אותו בהגדרות הטלפון ← שפה ← המרת טקסט לדיבור.");
            stopSelf(); return;
        }
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { main.post(MorningSpeakService.this::stopSelf); }
            @Override public void onError(String id) { main.post(MorningSpeakService.this::stopSelf); }
        });
        ready = true;
        say();
    }

    private void say() {
        if (pending == null) return;
        tts.speak(pending, TextToSpeech.QUEUE_FLUSH, null, UTT);
        pending = null;
    }

    private void tell(String msg) { main.post(() -> { try { Toast.makeText(getApplicationContext(), msg, Toast.LENGTH_LONG).show(); } catch (Exception ignored) { } }); }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (tts != null) { try { tts.stop(); tts.shutdown(); } catch (Exception ignored) { } tts = null; }
        super.onDestroy();
    }
}
