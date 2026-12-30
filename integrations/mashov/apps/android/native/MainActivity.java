package il.aluma.app;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private AlertDialog exitAsk;
    private boolean wasAway = false;   // Aluma was in the background (home screen / another app) until now

    /** AssistActivity (the assistant's floating window) is this same screen, see-through */
    protected boolean floating() { return false; }

    /** a phone that chose Aluma before 30.12 may still send the gesture here: on to the floating window, and this screen steps back */
    private void passAssist(Intent i, boolean stepBack) {
        if (floating() || !AssistPlugin.isAssist(i)) return;
        startActivity(new Intent(this, AssistActivity.class).setAction(Intent.ACTION_ASSIST).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        if (stepBack) moveTaskToBack(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // 30.12 (the user): called while Aluma was only in the background, the whole app came up behind the window → back it goes.
        // Aluma was on the screen → it stays there, with the window over it.
        passAssist(intent, wasAway);
    }

    @Override
    public void onStop() { super.onStop(); wasAway = true; }

    @Override
    public void onResume() {
        super.onResume();
        wasAway = false;
        // the floating window may have added to the conversations while it was over this screen (app.js fromFloat)
        WebView web = !floating() && getBridge() != null ? getBridge().getWebView() : null;
        if (web != null) web.evaluateJavascript("window.alumaResume && window.alumaResume(); 0", null);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MashovLoginPlugin.class);   // login through Mashov's own site (SMS / unified login)
        registerPlugin(SpeechPlugin.class);        // speaking to Aluma: Android speech recognition, words shown while speaking
        registerPlugin(WaPlugin.class);            // WhatsApp updates from notifications (approved groups, read only)
        registerPlugin(BioPlugin.class);           // the fingerprint lock (the phone's own fingerprint / screen-lock code)
        registerPlugin(MorningPlugin.class);       // the morning summary (settings + the digest of the next days)
        registerPlugin(BarsPlugin.class);          // the strips above / below the page take the page's color (they were gray)
        registerPlugin(AssistPlugin.class);        // Aluma as the phone's assistant (the gesture that opens Gemini) + reading answers aloud
        AssistPlugin.freshStart = savedInstanceState == null;
        super.onCreate(savedInstanceState);
        // until the page says its color: the app's background for the phone's light / dark mode (aluma/css/app.css --bg)
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        if (!floating()) BarsPlugin.apply(getWindow(), night ? 0xFF13151D : 0xFFFFFFFF, !night);
        if (savedInstanceState == null) passAssist(getIntent(), true);
        // the back button: the page closes what is open or goes back one screen; on the first screen we ask before leaving
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) { leave(); return; }
                web.evaluateJavascript("(window.alumaBack ? window.alumaBack() : 'exit')", res -> {
                    if (!"\"ok\"".equals(res)) leave();
                });
            }
        });
    }

    private void leave() { if (floating()) finishAndRemoveTask(); else askExit(); }

    private void askExit() {
        if (isFinishing() || (exitAsk != null && exitAsk.isShowing())) return;
        exitAsk = new AlertDialog.Builder(this)
            .setTitle("לצאת מאלומה?")
            .setPositiveButton("יציאה", (d, w) -> finish())
            .setNegativeButton("ביטול", (d, w) -> d.dismiss())
            .create();
        exitAsk.show();
        View root = exitAsk.getWindow() != null ? exitAsk.getWindow().getDecorView() : null;
        if (root != null) root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
    }
}
