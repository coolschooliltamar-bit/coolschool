package il.aluma.app;

import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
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
 *  - The page may make its API calls from a service worker (not seen by the WebViewClient) or without the CSRF header
 *    in the intercepted request, so: service-worker requests are watched too, the CSRF token is also taken from
 *    Mashov's Csrf-Token cookie, the cookie store is checked every second, and a "done" button closes the screen
 *    by hand with what was found.
 */
public class MashovLoginActivity extends AppCompatActivity {
    private static final Pattern STUDENT = Pattern.compile("/api/students/([0-9a-fA-F-]{36})(?:/|\\?|$)");
    private static final Pattern ANY_ID = Pattern.compile("/api/[^?]*?([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})");
    private volatile String seenId = null, seenCsrf = null;
    private final Handler tick = new Handler(Looper.getMainLooper());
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
                watch(req.getUrl().toString(), req.getRequestHeaders());
                return null;   // the request itself goes on as usual
            }
            @Override public void onPageFinished(WebView view, String url) { check(); }
        });
        if (Build.VERSION.SDK_INT >= 24) {
            try {
                ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                    @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest req) {
                        watch(req.getUrl().toString(), req.getRequestHeaders()); return null;
                    }
                });
            } catch (Exception ignored) { }
        }
        // the screen: a short line on top, Mashov's page, and a bar with "done" / "cancel"
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        TextView info = new TextView(this);
        String hint = getIntent().getStringExtra("hint");
        info.setText(hint != null && !hint.isEmpty() ? hint : "מתחברים כאן למשוב. כשההתחברות מסתיימת, המסך נסגר לבד.");
        info.setPadding(32, 24, 32, 24); info.setGravity(Gravity.CENTER);
        root.addView(info, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        LinearLayout bar = new LinearLayout(this); bar.setOrientation(LinearLayout.HORIZONTAL); bar.setPadding(16, 8, 16, 8);
        Button doneBtn = new Button(this); doneBtn.setText("סיימתי להתחבר");
        doneBtn.setOnClickListener(v -> { if (!check()) Toast.makeText(this, "עוד לא זיהיתי כניסה למשוב. סיימו להתחבר ופתחו למשל את עמוד הציונים, ואז נסו שוב.", Toast.LENGTH_LONG).show(); });
        Button cancelBtn = new Button(this); cancelBtn.setText("ביטול");
        cancelBtn.setOnClickListener(v -> { setResult(RESULT_CANCELED); finish(); });
        bar.addView(doneBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 2f));
        bar.addView(cancelBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(root);
        web.loadUrl(url);
        tick.postDelayed(new Runnable() { @Override public void run() { if (done) return; check(); tick.postDelayed(this, 1000); } }, 1000);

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

    /** a request of Mashov's page: remember the student id (and the CSRF header if the request has it) */
    private void watch(String u, Map<String, String> headers) {
        if (done || u == null) return;
        Uri x = Uri.parse(u);
        if (x.getHost() == null || x.getPath() == null || !x.getHost().endsWith("mashov.info") || !x.getPath().startsWith("/api/")) return;
        Matcher m = STUDENT.matcher(u);
        if (m.find()) seenId = m.group(1);
        else if (seenId == null) { Matcher a = ANY_ID.matcher(u); if (a.find() && !u.contains("/schools")) seenId = a.group(1); }
        if (headers != null) for (Map.Entry<String, String> h : headers.entrySet())
            if ("x-csrf-token".equalsIgnoreCase(h.getKey()) && h.getValue() != null && !h.getValue().isEmpty()) seenCsrf = h.getValue();
        if (seenId != null) runOnUiThread(this::check);
    }

    /** Mashov's cookies for the site the page is on */
    private String cookies() {
        CookieManager cm = CookieManager.getInstance();
        String c = cm.getCookie(base);
        if (c == null || c.isEmpty()) c = cm.getCookie("https://web.mashov.info");
        return c == null ? "" : c;
    }
    private static String cookieValue(String all, String name) {
        for (String part : all.split(";")) { String p = part.trim(); int i = p.indexOf('=');
            if (i > 0 && p.substring(0, i).equalsIgnoreCase(name)) return Uri.decode(p.substring(i + 1)); }
        return null;
    }
    /** done when there is a student id and a CSRF token (from the request or from the cookie) → true if it closed */
    private boolean check() {
        if (done) return true;
        if (seenId == null) return false;
        String all = cookies(), csrf = seenCsrf != null ? seenCsrf : cookieValue(all, "Csrf-Token");
        if (csrf == null || csrf.isEmpty()) csrf = cookieValue(all, "XSRF-TOKEN");
        if (csrf == null || csrf.isEmpty()) return false;
        finishWith(seenId, csrf);
        return true;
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
        d.putExtra("cookie", cookies());
        CookieManager.getInstance().flush();
        setResult(RESULT_OK, d);
        finish();
    }

    @Override
    protected void onDestroy() {
        tick.removeCallbacksAndMessages(null);
        if (smsReceiver != null) { try { unregisterReceiver(smsReceiver); } catch (Exception ignored) { } }
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
