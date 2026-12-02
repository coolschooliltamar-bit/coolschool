# Cyber_OS · Challenge Lab (מעבדת אתגרים)

Twelve hands-on cyber puzzles in Hebrew (RTL), in the dark neon Cyber_OS style. Plain HTML, CSS and JavaScript: no server, no build step, no external files. Open `index.html` to start.

| Page | Challenge | What students learn | Flags | XP |
|---|---|---|---|---|
| `inspect.html` | בלש ה-Inspect | DevTools: black-on-black text, HTML comments, `data-` attributes, `display:none`, CSS `::after` | 5 | 125 |
| `morse.html` | סונאר מורס | Decode sonar beeps (Web Audio + flashing light) into Morse, then into words | 3 | 120 |
| `ascii.html` | צופן ASCII | ASCII +3, −5, an unknown shift (brute force), decimal ASCII codes | 4 | 140 |
| `phishing.html` | צייד הפישינג | Webmail inbox with 8 messages, 3 of them phishing; hover links to see the real address | 4 | 150 |
| `encoding.html` | מפענח הקידודים | Binary, hex, Base64 and a chained encoding, with a mini decoder | 4 | 140 |
| `storage.html` | בלש העוגיות | Cookies, localStorage, sessionStorage, and becoming "admin" by editing client-side data | 4 | 150 |
| `password.html` | מעבדת הסיסמאות | Strength meter (entropy and crack time), quiz, build an unbreakable password | 4 | 110 |
| `url.html` | מזהה הקישורים המזויפים | Typosquatting, misleading subdomains, homographs, the `@` trick | 2 | 120 |
| `console.html` | פריצת הקונסולה | Using the JS console, finding a Base64 key, calling `openVault()` | 2 | 130 |
| `logs.html` | חוקר הלוגים | SOC work: find a brute-force attacker in an access log (grep, count by IP) | 3 | 150 |
| `sqli.html` | הזרקת SQL | Simulated login with SQL injection (`' OR 1=1 --`, `admin'--`), then the fix | 2 | 140 |
| `stego.html` | מסרים נסתרים | Acrostic, hidden capital letters, a word hidden in the red channel of an image | 3 | 135 |

Total: 40 flags, 1,610 XP.

## How it works

- `lab.js` holds the list of challenges, ranks, XP and the flag form. Progress is saved in `localStorage` under `cyberos-lab` (`{ xp, flags, hints }`).
- Answers are checked against a hash, so they are not sitting in the code as plain text. To add a flag, compute its hash in the browser console with `CyberLab.hash('answer')`.
- Opening a hint halves that flag's XP.
- Every XP change fires a `cyberlab:xp` window event, so the main Cyber_OS XP can be kept in sync.
- To show a "back to Cyber_OS" button on the lab's home page, set `window.CYBERLAB_HOME = '../index.html'` (or another page) before `CyberLab.header()`.

Everything is a simulation inside the student's own browser. Nothing is sent anywhere.
