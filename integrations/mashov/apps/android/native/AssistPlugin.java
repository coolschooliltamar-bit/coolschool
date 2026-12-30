package il.aluma.app;

import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Aluma as the phone's digital assistant (aluma/js/assistant.js), in the place of Gemini / Google Assistant.
 * AssistActivity (the floating window) answers ACTION_ASSIST (added by patch-native.mjs), so Android lists Aluma under "Digital assistant app";
 * once the user picks it there, the assistant gesture (holding the power / home button, a swipe from the corner) opens
 * Aluma and she listens. Only the user can pick it: Android does not let an app ask for this role.
 *
 * On purpose an activity and not a VoiceInteractionService: a service would have to bring its own speech recognition
 * for the whole phone, and it could show over the lock screen. This way Android asks to unlock the phone first.
 * What is on the screen of other apps is not read (EXTRA_ASSIST_* is ignored).
 * Event: "assist" {} – the gesture, while Aluma is running; take() tells whether it (also) started Aluma.
 */
@CapacitorPlugin(name = "AlumaAssist")
public class AssistPlugin extends Plugin implements TextToSpeech.OnInitListener {
    /** MainActivity: a new start, not Android bringing back an old screen with its old intent */
    static boolean freshStart = true;

    private static final int NEW = 0, READY = 1, FAILED = 2;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean pending = false;
    private TextToSpeech tts;
    private int ttsState = NEW;
    private PluginCall speaking;      // resolved when the reading ends (main thread only)
    private int utterance = 0;

    @Override
    public void load() {
        if (freshStart && getActivity() instanceof AssistActivity && isAssist(getActivity().getIntent())) pending = true;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (!isAssist(intent) || !(getActivity() instanceof AssistActivity)) return;   // MainActivity passes it on to the window
        pending = true;
        notifyListeners("assist", new JSObject());
    }

    static boolean isAssist(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        return Intent.ACTION_ASSIST.equals(i.getAction()) || Intent.ACTION_VOICE_COMMAND.equals(i.getAction());
    }

    /** was Aluma opened by the assistant gesture? (true once) */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject r = new JSObject(); r.put("assist", pending); pending = false; call.resolve(r);
    }

    /** the floating window goes away */
    @PluginMethod
    public void close(PluginCall call) {
        call.resolve();
        main.post(() -> { if (getActivity() instanceof AssistActivity) getActivity().finishAndRemoveTask(); });
    }

    /** from the floating window into Aluma itself */
    @PluginMethod
    public void openApp(PluginCall call) {
        main.post(() -> {
            try {
                getActivity().startActivity(new Intent(getContext(), MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                if (getActivity() instanceof AssistActivity) getActivity().finishAndRemoveTask();
            } catch (Exception e) { call.reject("open-failed"); }
        });
    }

    /** is Aluma the phone's assistant now? */
    @PluginMethod
    public void status(PluginCall call) {
        boolean on = false;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                RoleManager m = (RoleManager) getContext().getSystemService(Context.ROLE_SERVICE);
                on = m != null && m.isRoleHeld(RoleManager.ROLE_ASSISTANT);
            } else {
                String s = Settings.Secure.getString(getContext().getContentResolver(), "assistant");
                ComponentName c = s == null ? null : ComponentName.unflattenFromString(s);
                on = c != null && getContext().getPackageName().equals(c.getPackageName());
            }
        } catch (Exception ignored) { }
        JSObject r = new JSObject(); r.put("on", on); call.resolve(r);
    }

    /** Android's page for choosing the assistant (where a phone does not have it: default apps, then the settings) */
    @PluginMethod
    public void openSettings(PluginCall call) {
        for (String a : new String[] { Settings.ACTION_VOICE_INPUT_SETTINGS, Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS, Settings.ACTION_SETTINGS }) {
            try { getActivity().startActivity(new Intent(a)); call.resolve(); return; } catch (Exception ignored) { }
        }
        call.reject("no-settings");
    }

    // ---------- reading an answer aloud: Android's own text-to-speech; resolves when the reading ENDS ----------
    @PluginMethod
    public void speak(PluginCall call) {
        main.post(() -> {
            end(true, null);                                   // the previous reading, if any
            speaking = call;
            if (ttsState == READY) { say(); return; }
            if (tts != null) { if (ttsState == NEW) return; tts.shutdown(); }   // still starting: onInit reads it
            ttsState = NEW;
            // 30.12 (the user: "her voice / pronunciation is terrible"): some phones' own engine (Samsung…) has a poor or no
            // Hebrew voice – Google's engine is used when it is installed, and its best Hebrew voice is chosen (voice()).
            tts = installed(GOOGLE_TTS) ? new TextToSpeech(getContext().getApplicationContext(), this, GOOGLE_TTS)
                                        : new TextToSpeech(getContext().getApplicationContext(), this);
        });
    }

    @Override
    public void onInit(int status) {
        main.post(() -> {
            if (tts == null) return;
            if (status != TextToSpeech.SUCCESS) { ttsState = FAILED; end(false, "no-engine"); return; }
            ttsState = READY;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { finished(id, true); }
                @Override public void onError(String id) { finished(id, false); }
                @Override public void onError(String id, int code) { finished(id, false); }
                @Override public void onStop(String id, boolean interrupted) { finished(id, true); }
            });
            say();
        });
    }

    private void say() {
        if (speaking == null) return;
        String text = speaking.getString("text", ""), lang = speaking.getString("lang", "he-IL");
        boolean ok = "he-IL".equals(lang) ? voice(new Locale("he", "IL")) || voice(new Locale("iw", "IL")) : voice(Locale.forLanguageTag(lang));
        if (!ok) { end(false, "no-voice"); return; }
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, new Bundle(), "a" + (++utterance)) != TextToSpeech.SUCCESS) { ttsState = FAILED; end(false, "failed"); }
    }

    private static final String GOOGLE_TTS = "com.google.android.tts";
    private boolean installed(String pkg) {
        try { getContext().getPackageManager().getPackageInfo(pkg, 0); return true; } catch (Exception e) { return false; }
    }

    private boolean voice(Locale l) {
        int r = tts.setLanguage(l);
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) return false;
        // the best voice of that language: highest quality, an installed one first (a network voice stops without internet)
        try {
            android.speech.tts.Voice best = null; int bestScore = -1;
            java.util.Set<android.speech.tts.Voice> all = tts.getVoices();
            if (all != null) for (android.speech.tts.Voice v : all) {
                Locale vl = v.getLocale(); if (vl == null) continue;
                String lang = vl.getLanguage();
                if (!(lang.equals(l.getLanguage()) || (l.getLanguage().equals("he") && lang.equals("iw")) || (l.getLanguage().equals("iw") && lang.equals("he")))) continue;
                java.util.Set<String> f = v.getFeatures();
                if (f != null && f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                int score = v.getQuality() + (v.isNetworkConnectionRequired() ? 0 : 50);
                if (score > bestScore) { bestScore = score; best = v; }
            }
            if (best != null) tts.setVoice(best);
        } catch (Exception e) { /* keep the language's default voice */ }
        tts.setSpeechRate(1.0f); tts.setPitch(1.0f);
        return true;
    }

    private void finished(String id, boolean ok) {
        main.post(() -> { if (("a" + utterance).equals(id)) end(ok, ok ? null : "failed"); });
    }

    private void end(boolean ok, String why) {
        PluginCall c = speaking; speaking = null;
        if (c == null) return;
        JSObject r = new JSObject(); r.put("ok", ok); if (why != null) r.put("why", why); c.resolve(r);
    }

    private void hush() { utterance++; if (tts != null && ttsState == READY) tts.stop(); end(true, null); }

    @PluginMethod
    public void stopSpeaking(PluginCall call) { main.post(() -> { hush(); call.resolve(); }); }

    /** Aluma left the screen: she never goes on talking in the background */
    @Override
    protected void handleOnStop() { super.handleOnStop(); hush(); }

    @Override
    protected void handleOnDestroy() {
        hush();
        if (tts != null) { tts.shutdown(); tts = null; ttsState = NEW; }
        super.handleOnDestroy();
    }
}
