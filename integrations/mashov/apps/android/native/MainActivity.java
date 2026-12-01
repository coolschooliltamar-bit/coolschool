package il.aluma.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MashovLoginPlugin.class);   // login through Mashov's own site (SMS / unified login)
        super.onCreate(savedInstanceState);
    }
}
