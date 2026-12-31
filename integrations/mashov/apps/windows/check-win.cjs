// Check a built Windows app folder before zipping it: the version, Aluma.exe, and that every file the app runs
// (main.cjs, the preloads, aluma/, the Mashov bridge) is exactly the repository's – nothing old, nothing missing.
// Usage: node integrations/mashov/apps/windows/check-win.cjs <dist/Aluma> <version>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [dir, version] = process.argv.slice(2);
const repo = path.resolve(__dirname, '../../../..'), app = path.join(dir, 'resources', 'app');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const pkg = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')); ok((pkg.alumaBeta === true) === (process.env.ALUMA_BETA === '1'), `אלומה נסיונות: ${pkg.alumaBeta === true}`);
const hash = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch { return null; } };
const same = (a, b) => { const x = hash(a); return !!x && x === hash(b); };
const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(d, e.name)).map(f => path.join(e.name, f)) : [e.name]);
ok(fs.existsSync(path.join(dir, 'Aluma.exe')), 'Aluma.exe');
ok(JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version === version, `version ${version}`);
for (const f of ['main.cjs', 'preload.cjs', 'official-preload.cjs']) ok(same(path.join(app, f), path.join(repo, 'integrations/mashov/apps/windows', f)), `${f} = the repository's`);
ok(fs.existsSync(path.join(dir, 'קרא-אותי.txt')), 'קרא-אותי.txt');
const tree = (from, to, label, skip = /^(tests|server|gemini-proxy|tools)\//) => {
  const want = files(from).filter(f => !skip.test(f.replace(/\\/g, '/'))), bad = want.filter(f => !same(path.join(from, f), path.join(to, f)));
  ok(!bad.length, `${label}: ${want.length} files = the repository's${bad.length ? ' – different/missing: ' + bad.slice(0, 5).join(', ') : ''}`);
};
tree(path.join(repo, 'aluma'), path.join(app, 'aluma'), 'aluma/');
tree(path.join(repo, 'integrations/mashov/src'), path.join(app, 'integrations/mashov/src'), 'the Mashov bridge (src/)', /^$/);
tree(path.join(repo, 'integrations/shahaf/src'), path.join(app, 'integrations/shahaf/src'), 'the Shahaf code (server.js imports it through shahaf-link.js)', /^$/);
tree(path.join(repo, 'integrations/mashov/public'), path.join(app, 'integrations/mashov/public'), 'integrations/mashov/public', /^$/);
ok(!fs.existsSync(path.join(app, 'aluma', 'tests')), 'no test files');
for (const f of ['pdf.min.js', 'pdf.worker.min.js', 'mammoth.browser.min.js']) ok(same(path.join(app, 'vendor', f), path.join(repo, 'vendor', f)), `vendor/${f} (reading PDF / Word files)`);
// the page the app really serves knows its version (settings → עדכונים)
let page = ''; try { page = require('child_process').execFileSync('node', ['--input-type=module', '-e', "const m = await import(process.argv[1]); process.stdout.write(m.alumaMashovPage()); process.exit(0);", require('url').pathToFileURL(path.resolve(app, 'integrations/mashov/src/server.js')).href], { env: { ...process.env, ALUMA_DIR: path.resolve(app, 'aluma'), ALUMA_VERSION: version, ALUMA_VARIANT: '' } }).toString(); } catch (e) { page = String(e.message); }
ok(page.includes(`window.ALUMA_APP = { app: 'windows', version: '${version}' }`) && /process\.env\.ALUMA_VERSION = /.test(fs.readFileSync(path.join(app, 'main.cjs'), 'utf8')), 'the page knows the app\'s version (settings → עדכונים)');
console.log(fails ? `${fails} FAILED – do not send this build` : 'WINDOWS OK'); process.exit(fails ? 1 : 0);
