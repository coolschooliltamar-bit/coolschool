# אלומה כאפליקציה – Windows ואנדרואיד

בשתי האפליקציות הסיסמה של משוב עוברת **מהמכשיר ישר למשוב**, בלי שום שרת שלנו.

| | איך זה עובד |
|---|---|
| **Windows** (Electron) | הגשר המקומי (`src/server.js`) רץ בתוך האפליקציה על `127.0.0.1:47890`, והחלון מציג את `/aluma-mashov/`. אין צורך ב-Node.js. |
| **אנדרואיד** (Capacitor) | אין שרת בכלל. `aluma/js/mashov-direct.js` מריץ את קוד הגשר בתוך האפליקציה, ושכבת ה-HTTP של הטלפון (CapacitorHttp ו-CapacitorCookies) פונה למשוב ישירות. |

## "להישאר מחובר במכשיר הזה"
- **תיבה בכניסה, לא מסומנת כברירת מחדל.** מופיעה רק באפליקציות. בגרסת הדפדפן עם קובץ START היא לא מופיעה.
- **איפה נשמר:**
  - **Windows:** ב-`safeStorage` של Electron, כלומר בהצפנה של Windows עבור המשתמש הנוכחי (DPAPI), בקובץ `mashov-login.bin` שבתיקיית הנתונים של האפליקציה.
  - **אנדרואיד:** ב-Android Keystore, דרך `capacitor-secure-storage-plugin`.
- **אף פעם לא כטקסט רגיל:** לא ב-localStorage ולא בקובץ פתוח. אם למערכת אין הצפנה אמיתית, למשל Linux בלי keyring, לא נשמר כלום.
- **"התנתקות" מוחקת את הפרטים השמורים.** אם ההתחברות השמורה נכשלת (למשל כי הסיסמה השתנתה), הפרטים נמחקים, ואלומה מבקשת להתחבר שוב.
- **בבנייה:** ל-Windows מעתיקים גם את `preload.cjs` לתוך `app/`. לאנדרואיד מוסיפים `npm i capacitor-secure-storage-plugin@0.14.2` לפני `npx cap sync`.

## כניסה עם SMS או הזדהות אחידה (Windows)
- **בחלון נפרד:** הכפתור "כניסה עם SMS או הזדהות אחידה" פותח את **דף הכניסה האמיתי של משוב**. שם בוחרים כל דרך כניסה שמשוב מציעים.
- **אלומה לא רואה את הסיסמה או את הקוד.** אחרי הכניסה, דף משוב פונה ל-API שלו, ומהפניות האלה האפליקציה לוקחת רק את פרטי ההתחברות: מזהה התלמיד, כותרת ה-CSRF והעוגיות. אחר כך החלון נסגר.
- **החלון של משוב לא שומר כלום:** הנתונים שלו נמחקים בכל פעם.
- **עם "להישאר מחובר":** נשמרת ההתחברות עצמה, אף פעם לא סיסמה. היא נשמרת מוצפנת בהצפנה של Windows, בקובץ `mashov-session.bin`.
  - **בהפעלה הבאה:** האפליקציה בודקת מול משוב שההתחברות עדיין בתוקף. אם משוב סיים אותה, הקובץ נמחק ומופיעה הודעה.
- **"התנתקות"** מוחקת את הכול.
- **אנדרואיד:** מסך כניסה מקורי, `native/MashovLoginActivity.java`, ובו WebView עם דף משוב. ה-WebView מזהה את הפנייה הראשונה ל-`/api/students/{id}/` ולוקח ממנה את מזהה התלמיד ואת כותרת ה-CSRF. את העוגיות הוא לוקח מה-CookieManager.
  - **קוד ה-SMS** נקרא דרך **SMS User Consent API** של Google. אנדרואיד שואל "לאפשר לאלומה לקרוא את ההודעה הזו?", ורק אחרי אישור הקוד מוזן לשדה שבדף משוב.
  - **בלי הרשאת SMS:** האפליקציה לא מבקשת הרשאה כזו, ולא קוראת שום הודעה אחרת.
  - **בבנייה:** מעתיקים את `native/*.java` לתוך `android/app/src/main/java/il/aluma/app/`. מוסיפים למניפסט את `<activity android:name=".MashovLoginActivity" android:exported="false" android:theme="@style/AppTheme" />`, ול-`app/build.gradle` את `com.google.android.gms:play-services-auth-api-phone:18.1.0`.
- **בדיקה:** מול אתר משוב מזויף ב-localhost, שמבקש קוד SMS (`ALUMA_MASHOV_WEB`, `MASHOV_API_BASE`). מול משוב האמיתי זה **עוד לא נבדק**.

## בנייה מחדש

**הדרך המומלצת – סקריפט אחד:**
```
ALUMA_ANDROID_DIR=<פרויקט Capacitor> ALUMA_WIN_DIR=<תיקיית Electron> ALUMA_OUT=<תיקיית פלט> \
  integrations/mashov/apps/build-apps.sh <גרסה> [android|windows|both]
```
הסקריפט:
- בונה את דף הפתיחה של האפליקציה (`android/make-index.mjs`);
- מעתיק את הקבצים במבנה הנכון;
- מעלה את versionCode;
- בודק את התוצאה בעצמו (`android/check-apk.cjs`, `windows/check-win.cjs`).

אם בדיקה נכשלת, הקובץ מסומן `.BROKEN` ולא נשלח.

הצעדים הידניים שלמטה נשארו לתיעוד בלבד.

**Windows**
1. תיקייה חדשה ובתוכה תיקייה בשם `app/`.
2. מעתיקים לתוך `app/`:
   - את `aluma/` (בלי `tests`, `server`, `tools`);
   - את `integrations/mashov/src` ואת `integrations/mashov/public`;
   - קובץ `integrations/mashov/package.json` שבו כתוב `{"type":"module"}`.
3. מעתיקים את `main.cjs` לתוך `app/`, ואת `app.package.json` לתוך `app/package.json`.
4. מוסיפים את `icon.png` בגודל 512×512 גם לתוך `app/` וגם לתוך `build/`, ו-`icon.ico` לתוך `build/`.
5. מעתיקים את `build.package.json` לתיקייה הראשית בשם `package.json`.
6. מריצים: `(cd app && npm install --omit=dev) && npm install && npx electron-builder --win --x64`.
- **אם רוצים קובץ התקנה (Setup.exe) במקום תיקייה:** משנים את `win.target` ל-`nsis`. מ-Linux זה דורש Wine שעובד, ולכן כדאי לבנות את זה על מחשב Windows.

**אנדרואיד** (Node 22 ומעלה, JDK 21, Android SDK 36)
1. יוצרים תיקיית `www/`:
   - בתוכה `aluma/` ו-`integrations/mashov/src` (בלי `server.js`);
   - קובץ `index.html` שמבוסס על `aluma/index.html`, ובו `<base href="aluma/">` וגם `window.ALUMA_NO_GOOGLE = window.ALUMA_MASHOV = window.ALUMA_DIRECT = true`.
2. מעתיקים לאותה תיקייה ראשית את `capacitor.config.json`.
3. מריצים:
   - `npm i @capacitor/core@8 @capacitor/cli@8 @capacitor/android@8`
   - `npx cap add android && npx cap sync android`
   - `cd android && ./gradlew assembleDebug`
- **הקובץ שנוצר:** `android/app/build/outputs/apk/debug/app-debug.apk`.
- **לפני Google Play:** צריך לבנות `assembleRelease`, ולחתום במפתח קבוע משלכם.

## בדיקה
- **Windows:** נבדק כאן על אותה בנייה ל-Linux, עם נתונים מומצאים (כניסה, גרף).
- **אנדרואיד:** את זרימת המסכים במצב הישיר בדקתי בדפדפן, עם נתונים מומצאים. **על טלפון אמיתי, מול משוב אמיתי, זה עוד לא נבדק.**
