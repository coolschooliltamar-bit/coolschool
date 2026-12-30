// Adds what the native code needs to the Capacitor project's own files (idempotent – run on every build by build-apps.sh):
// the Gradle dependencies and the AndroidManifest entries listed in native/manifest-additions.xml.
// Usage: node patch-native.mjs <the Capacitor project's android/app folder>
import { readFileSync, writeFileSync } from 'node:fs';
const app = process.argv[2]; if (!app) { console.error('usage: patch-native.mjs <android/app>'); process.exit(1); }
const gradle = `${app}/build.gradle`, manifest = `${app}/src/main/AndroidManifest.xml`;

const DEPS = [
  'implementation "com.google.android.gms:play-services-auth-api-phone:18.1.0"',   // SMS User Consent (the Mashov login)
  'implementation "androidx.webkit:webkit:$androidxWebkitVersion"',                 // login-hook.js before Mashov's scripts
  'implementation "androidx.biometric:biometric:1.1.0"',                            // the fingerprint lock (BioPlugin)
];
let g = readFileSync(gradle, 'utf8');
for (const d of DEPS) if (!g.includes(d.split('"')[1].split(':').slice(0, 2).join(':'))) g = g.replace(/(\n\s*implementation project\(':capacitor-android'\))/, `$1\n    ${d}`);
writeFileSync(gradle, g);

const IN_APP = [
  ['.MashovLoginActivity', '<activity android:name=".MashovLoginActivity" android:exported="false" android:theme="@style/AppTheme" android:label="כניסה למשוב" />'],
  ['.WaNotificationService', `<service android:name=".WaNotificationService" android:label="אלומה – עדכונים מוואטסאפ" android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE" android:exported="true">
            <intent-filter><action android:name="android.service.notification.NotificationListenerService" /></intent-filter>
        </service>`],
  ['.MorningSpeakService', '<service android:name=".MorningSpeakService" android:exported="false" />'],   // reading the morning summary aloud
  ['.MorningReceiver', `<receiver android:name=".MorningReceiver" android:exported="false">
            <intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /><action android:name="android.intent.action.MY_PACKAGE_REPLACED" /></intent-filter>
        </receiver>`],
];
const PERMS = ['android.permission.RECORD_AUDIO', 'android.permission.POST_NOTIFICATIONS', 'android.permission.RECEIVE_BOOT_COMPLETED'];
let m = readFileSync(manifest, 'utf8');
for (const [name, xml] of IN_APP) if (!m.includes(`android:name="${name}"`)) m = m.replace(/(\n[ \t]*)<\/application>/, `$1    ${xml}$1</application>`);
for (const p of PERMS) if (!m.includes(`"${p}"`)) m = m.replace(/(\n[ \t]*)<uses-permission android:name="android.permission.INTERNET" \/>/, `$&$1<uses-permission android:name="${p}" />`);
if (!m.includes('android.speech.RecognitionService')) m = m.replace(/\n<\/manifest>/, '\n    <queries><intent><action android:name="android.speech.RecognitionService" /></intent><package android:name="com.whatsapp" /><package android:name="com.whatsapp.w4b" /></queries>\n</manifest>');
// Android 11+: the text-to-speech engine must be visible to the app (reading the morning summary aloud)
if (!m.includes('android.intent.action.TTS_SERVICE')) m = m.replace(/<queries>/, '<queries><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>');
// Aluma in Android's share sheet (a WhatsApp group's invite link), and the class-code page's "open in Aluma" (aluma://groups) – WaPlugin.take
if (!m.includes('android.intent.action.SEND')) {
  const was = m;
  m = m.replace(/(<action android:name="android\.intent\.action\.MAIN" \/>[\s\S]*?<\/intent-filter>)/, `$1
            <intent-filter><action android:name="android.intent.action.SEND" /><category android:name="android.intent.category.DEFAULT" /><data android:mimeType="text/plain" /></intent-filter>
            <intent-filter><action android:name="android.intent.action.VIEW" /><category android:name="android.intent.category.DEFAULT" /><category android:name="android.intent.category.BROWSABLE" /><data android:scheme="aluma" android:host="groups" /></intent-filter>`);
  if (m === was) { console.error('AndroidManifest.xml changed – the share entry was not added'); process.exit(1); }
}
// the phone's assistant (AssistPlugin): MainActivity answers the assistant gesture, so Android offers Aluma as the
// "digital assistant app" (next to Gemini); VOICE_COMMAND = the long press on a headset's button
if (!m.includes('android.intent.action.ASSIST"')) m = m.replace(/(\n[ \t]*)(<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN" \/>[\s\S]*?<\/intent-filter>)/,
  '$1$2$1<intent-filter><action android:name="android.intent.action.ASSIST" /><category android:name="android.intent.category.DEFAULT" /></intent-filter>$1<intent-filter><action android:name="android.intent.action.VOICE_COMMAND" /><category android:name="android.intent.category.DEFAULT" /></intent-filter>');
if (!m.includes('android.intent.action.ASSIST"')) { console.error('no MainActivity intent-filter – the assistant was not added'); process.exit(1); }
writeFileSync(manifest, m);
console.log('native entries ok');
