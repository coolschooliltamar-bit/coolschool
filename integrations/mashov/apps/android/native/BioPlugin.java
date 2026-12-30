package il.aluma.app;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The fingerprint lock (aluma/js/lock.js): Android's own prompt – the phone's fingerprint / face, or its screen-lock
 * code. Android checks it; Aluma gets only "ok" or not. Nothing is stored here.
 */
@CapacitorPlugin(name = "AlumaBio")
public class BioPlugin extends Plugin {
    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    @PluginMethod
    public void available(PluginCall call) {
        BiometricManager m = BiometricManager.from(getContext());
        JSObject r = new JSObject();
        r.put("available", m.canAuthenticate(AUTH) == BiometricManager.BIOMETRIC_SUCCESS);
        r.put("biometric", m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(r);
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        BiometricManager m = BiometricManager.from(getContext());
        int can = m.canAuthenticate(AUTH);
        if (can == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED || can == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) {   // no screen lock at all
            JSObject r = new JSObject(); r.put("ok", false); r.put("noLock", true); call.resolve(r); return;
        }
        String title = call.getString("title", "אלומה"), subtitle = call.getString("subtitle", "");
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt p = new BiometricPrompt((FragmentActivity) getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) { JSObject r = new JSObject(); r.put("ok", true); call.resolve(r); }
                    @Override public void onAuthenticationError(int code, CharSequence msg) {
                        JSObject r = new JSObject(); r.put("ok", false); r.put("code", code);
                        if (code == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL) r.put("noLock", true);
                        else if (code != BiometricPrompt.ERROR_USER_CANCELED && code != BiometricPrompt.ERROR_NEGATIVE_BUTTON && code != BiometricPrompt.ERROR_CANCELED) r.put("message", msg == null ? "" : msg.toString());
                        call.resolve(r);
                    }
                });
                BiometricPrompt.PromptInfo.Builder b = new BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(AUTH);
                if (!subtitle.isEmpty()) b.setSubtitle(subtitle);
                p.authenticate(b.build());
            } catch (Exception e) { JSObject r = new JSObject(); r.put("ok", false); r.put("message", e.getMessage()); call.resolve(r); }
        });
    }
}
