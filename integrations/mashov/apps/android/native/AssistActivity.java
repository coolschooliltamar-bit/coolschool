package il.aluma.app;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import com.getcapacitor.CapConfig;

/**
 * The assistant's floating window (30.12, the user: "like Gemini – not the app itself"): the assistant gesture opens this
 * see-through screen over whatever is open. Inside it runs the same page as the app, with ?assist=1 (make-index.mjs), which
 * shows only a card at the bottom (aluma/js/assistant.js); "פתיחת אלומה" there opens MainActivity (AssistPlugin.openApp).
 * Its own task, not in the recent apps: opening it never brings the app itself forward.
 */
public class AssistActivity extends MainActivity {
    @Override protected boolean floating() { return true; }

    /** Capacitor puts the app's own (opaque) theme on every screen it opens – this one stays see-through */
    @Override public void setTheme(int resid) { super.setTheme(R.style.AlumaFloating); }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        config = CapConfig.loadFromAssets(this, "assist");   // the app's config + the start page with ?assist=1 (patch-native.mjs)
        super.onCreate(savedInstanceState);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        if (getBridge() != null) getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
    }
}
