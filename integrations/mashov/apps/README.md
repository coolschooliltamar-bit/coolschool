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

## בנייה מחדש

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
