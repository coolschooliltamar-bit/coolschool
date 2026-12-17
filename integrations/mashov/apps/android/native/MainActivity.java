package il.aluma.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MashovLoginPlugin.class);   // login through Mashov's own site (SMS / unified login)
        registerPlugin(SpeechPlugin.class);        // speaking to Aluma: Android speech recognition, words shown while speaking
        registerPlugin(WaPlugin.class);            // WhatsApp updates from notifications (approved groups, read only)
        super.onCreate(savedInstanceState);
    }
}
