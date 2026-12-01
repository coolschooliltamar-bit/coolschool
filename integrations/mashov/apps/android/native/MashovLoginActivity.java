package il.aluma.app;

import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mashov's real login page in a WebView.
 *  - The session: once Mashov's page is logged in it calls /api/students/{id}/…; from that request we take the
 *    student id and the X-Csrf-Token header, and Mashov's cookies from the cookie store – then the screen closes.
 *  - The SMS code: Google's SMS User Consent API. When a text message with a code arrives, Android asks the user
 *    "allow אלומה to read this one message?"; only after "Allow" the code is typed into Mashov's page.
 *    No SMS permission is requested, and no other message is ever read.
 */
public class MashovLoginActivity extends AppCompatActivity {
    private static final Pattern STUDENT = Pattern.compile("/api/students/([0-9a-fA-F-]{36})/");
    private static final Pattern CODE = Pattern.compile("(?<!\\d)(\\d{4,8})(?!\\d)");
    private WebView web;
    private String base;
    private boolean done = false;
    private BroadcastReceiver smsReceiver;
    private ActivityResultLauncher<Intent> consent;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra("url");
        Uri u = Uri.parse(url);
        base = u.getScheme() + "://" + u.getAuthority();
        setTitle("כניסה למשוב");

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String u = req.getUrl().toString();
                Matcher m = STUDENT.matcher(u);
                if (!done && u.startsWith(base + "/api/") && m.find()) {
                    String csrf = null;
                    for (Map.Entry<String, String> h : req.getRequestHeaders().entrySet())
                        if ("x-csrf-token".equalsIgnoreCase(h.getKey())) csrf = h.getValue();
                    if (csrf != null && !csrf.isEmpty()) { final String id = m.group(1), c = csrf; runOnUiThread(() -> finishWith(id, c)); }
                }
                return null;   // the request itself goes on as usual
            }
        });
        setContentView(web);
        web.loadUrl(url);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { if (web.canGoBack()) web.goBack(); else { setResult(RESULT_CANCELED); finish(); } }
        });

        consent = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), res -> {
            if (res.getResultCode() == RESULT_OK && res.getData() != null) {
                String msg = res.getData().getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE);
                Matcher c = CODE.matcher(msg == null ? "" : msg);
                if (c.find()) typeCode(c.group(1));
            }
            listenForSms();                     // one message per consent: listen again for a new code
        });
        listenForSms();
    }

    private void listenForSms() {
        try {
            SmsRetriever.getClient(this).startSmsUserConsent(null);
            if (smsReceiver != null) return;
            smsReceiver = new BroadcastReceiver() {
                @Override public void onReceive(Context ctx, Intent intent) {
                    if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction()) || intent.getExtras() == null) return;
                    Status st = (Status) intent.getExtras().get(SmsRetriever.EXTRA_STATUS);
                    if (st == null || st.getStatusCode() != CommonStatusCodes.SUCCESS) return;
                    Intent ask = intent.getExtras().getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                    if (ask != null) { try { consent.launch(ask); } catch (Exception ignored) { } }
                }
            };
            IntentFilter f = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(smsReceiver, f, SmsRetriever.SEND_PERMISSION, null, Context.RECEIVER_EXPORTED);
            else registerReceiver(smsReceiver, f, SmsRetriever.SEND_PERMISSION, null);
        } catch (Exception e) { /* no Google Play services: the code is typed by hand */ }
    }

    /** types the code into Mashov's code field (the focused input, or the first code-like input) */
    private void typeCode(String code) {
        String js = "(function(c){var a=document.activeElement;var el=(a&&a.tagName==='INPUT'&&a.type!=='hidden')?a:" +
            "document.querySelector('input[autocomplete=\"one-time-code\"],input[inputmode=\"numeric\"],input[type=\"tel\"],input[type=\"number\"],input[type=\"text\"]');" +
            "if(!el)return'none';var s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(el,c);" +
            "el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return'ok';})('" + code + "')";
        web.evaluateJavascript(js, r -> Toast.makeText(this, "\"ok\"".equals(r) ? "הקוד מה-SMS הוזן" : "הקוד מה-SMS: " + code, Toast.LENGTH_LONG).show());
    }

    private void finishWith(String userId, String csrf) {
        if (done) return;
        done = true;
        Intent d = new Intent();
        d.putExtra("userId", userId);
        d.putExtra("csrf", csrf);
        d.putExtra("cookie", CookieManager.getInstance().getCookie(base));
        CookieManager.getInstance().flush();
        setResult(RESULT_OK, d);
        finish();
    }

    @Override
    protected void onDestroy() {
        if (smsReceiver != null) { try { unregisterReceiver(smsReceiver); } catch (Exception ignored) { } }
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
