package il.aluma.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * Speaking to Aluma in the phone app: Android's own speech recognition, with the words shown while speaking
 * (partial results). The microphone permission is asked once. The recognition is Android's (usually Google's
 * speech service); Aluma keeps no recording.
 * Events: "partial" {text} while speaking, "final" {text}, "end" {}, "error" {code}.
 */
@CapacitorPlugin(name = "AlumaSpeech", permissions = { @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }) })
public class SpeechPlugin extends Plugin {
    private SpeechRecognizer sr;
    private String said = "";      // what was already recognised in this session (Android ends a segment after a pause)
    private boolean wanted = false;
    private String lang = "he-IL";
    private boolean once = false;  // the assistant: one sentence, ends by itself at the first pause

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject(); r.put("ok", SpeechRecognizer.isRecognitionAvailable(getContext())); call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) { requestPermissionForAlias("mic", call, "micAnswer"); return; }
        begin(call);
    }

    @PermissionCallback
    private void micAnswer(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) begin(call); else call.reject("mic-denied");
    }

    private void begin(PluginCall call) {
        lang = call.getString("lang", "he-IL"); said = ""; wanted = true; once = Boolean.TRUE.equals(call.getBoolean("once", false));
        getActivity().runOnUiThread(() -> { listen(); call.resolve(); });
    }

    private void listen() {
        if (sr != null) sr.destroy();
        sr = SpeechRecognizer.createSpeechRecognizer(getContext());
        sr.setRecognitionListener(new RecognitionListener() {
            @Override public void onPartialResults(Bundle b) { emit("partial", join(best(b))); }
            @Override public void onResults(Bundle b) {
                String t = best(b); if (!t.isEmpty()) said = join(t);
                emit("partial", said);
                if (wanted && !once) listen(); else finish();       // keep listening after a short pause, until the user presses stop
            }
            @Override public void onError(int code) {
                // no speech / timeout while the user still wants to talk → listen again; other errors end it
                if (wanted && (code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) { if (once) finish(); else listen(); return; }
                if (wanted) { JSObject o = new JSObject(); o.put("code", code); notifyListeners("error", o); }
                finish();
            }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, once ? 2000 : 2500);   // 30.12: 1.5 s cut the assistant's sentences in the middle
        sr.startListening(i);
    }

    private String best(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() || r.get(0) == null ? "" : r.get(0).trim();
    }
    private String join(String t) { return t.isEmpty() ? said : said.isEmpty() ? t : said + " " + t; }
    private void emit(String ev, String text) { JSObject o = new JSObject(); o.put("text", text); notifyListeners(ev, o); }
    private void finish() {
        wanted = false;
        JSObject o = new JSObject(); o.put("text", said); notifyListeners("final", o);
        notifyListeners("end", new JSObject());
        if (sr != null) { sr.destroy(); sr = null; }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> { wanted = false; if (sr != null) sr.stopListening(); else finish(); call.resolve(); });
    }

    /** the app's page in Android's settings (Permissions → Microphone) */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i); call.resolve();
    }

    @Override
    protected void handleOnDestroy() { if (sr != null) { sr.destroy(); sr = null; } }
}
