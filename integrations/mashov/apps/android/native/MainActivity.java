package il.aluma.app;

import android.app.AlertDialog;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private AlertDialog exitAsk;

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
        BarsPlugin.apply(getWindow(), night ? 0xFF13151D : 0xFFFFFFFF, !night);
        // the back button: the page closes what is open or goes back one screen; on the first screen we ask before leaving
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) { askExit(); return; }
                web.evaluateJavascript("(window.alumaBack ? window.alumaBack() : 'exit')", res -> {
                    if (!"\"ok\"".equals(res)) askExit();
                });
            }
        });
    }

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
