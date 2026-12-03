# Cyber_OS · Cyber Academy (אקדמיית הסייבר)

Eighteen lessons and hands-on cyber challenges in Hebrew (RTL), in the dark neon Cyber_OS style. Plain HTML, CSS and JavaScript: no server, no build step, no external files. Open `index.html` to start.

Every challenge starts with a short lesson (3 slides and a quick check question, +10 XP), then the hands-on mission, then a "what we learned about defence" summary. The home page is a learning path of 5 modules: foundations, cryptography, social engineering, web security, and defence and networks.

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
| `terminal.html` | טרמינל לינוקס | Simulated Linux shell: `ls -a`, `cat`, `/etc/passwd`, `chmod`, `grep` | 4 | 140 |
| `ports.html` | סורק הפורטים | IPs and ports, a simulated `nmap` scan, closing risky ports in a firewall | 3 | 120 |
| `hashing.html` | פיצוח גיבובים | SHA-256 calculator, dictionary attack on a leaked database, why salt matters | 3 | 120 |
| `xss.html` | מתקפת XSS | Comment wall: HTML and script injection (simulated, nothing runs), then the fix | 3 | 130 |
| `files.html` | קבצים מתחזים | Downloads folder: double extensions, `.scr`, `.bat`, `.lnk`, macro documents | 2 | 120 |
| `vishing.html` | השיחה החשודה | Chat scenarios: WhatsApp code takeover and a fake bank call | 2 | 120 |

Total: 57 flags and 18 lessons, 2,540 XP, 7 ranks.

## Built for months and years, not days

- **Training arena** (`practice.html`, `practice.js`): 8 tracks (Morse, shift ciphers, encodings, number bases, fake links, fake senders, ports, log forensics), 50 levels each, every 10th level a "boss". Every puzzle is generated fresh, so practice never runs out.
- **Pacing:** modules 2–5 of the academy and the harder training tracks unlock by rank (200 / 500 / 900 / 1300 XP). 13 ranks up to 14,000 XP. Daily goal (50 XP) and a day streak.
- **3-year study plan** (`roadmap.html`): 20 units over three years (foundations, attack and defence, specialisation and CTF), each linked to academy challenges, training tracks and outside practice, with goals and a "done" tick (+25 XP).

## Connection to Cyber_OS

- Every XP point earned in the academy is also added to the agent's main XP (`cyber_agent_xp`), so it shows on the dashboard, leaderboard and armory.
- Progress is marked in the skill tree (`cyber_os_skill_progress`): each challenge is one lesson (lesson + missions = 5 steps), and each training track fills 10 lessons (5 training levels per lesson) in the matching branch: computing foundations, information security, JavaScript, cryptography or penetration testing.
- When an agent is signed in (`cyber_agent_name`), the top bar shows their name with a link back to the Cyber_OS home page (`../index.html`, or `window.CYBERLAB_HOME`).

## How it works

- `lab.js` holds the list of challenges, ranks, XP and the flag form. Progress is saved in `localStorage` under `cyberos-lab` (`{ xp, flags, hints }`).
- Answers are checked against a hash, so they are not sitting in the code as plain text. To add a flag, compute its hash in the browser console with `CyberLab.hash('answer')`.
- Opening a hint halves that flag's XP.
- Every XP change fires a `cyberlab:xp` window event, so the main Cyber_OS XP can be kept in sync.
- To show a "back to Cyber_OS" button on the lab's home page, set `window.CYBERLAB_HOME = '../index.html'` (or another page) before `CyberLab.header()`.

Everything is a simulation inside the student's own browser. Nothing is sent anywhere.
