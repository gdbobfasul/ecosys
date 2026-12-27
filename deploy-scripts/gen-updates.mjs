// Version: 1.0253
// Прави apk/updates.json — по него приложенията разбират, че има нова версия (версия, файл, sha256).
//   node gen-updates.mjs <файлове за качване…>      (вика го sync-apps.sh)
// android: само APK-та с вграден ъпдейт (…/site/); windows: по apk/other/desktop.json (publish-desktop.cjs).
// Тръгва от живия списък на сайта → при частичен билд другите приложения не изчезват от него.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const OUT = 'apk/updates.json';
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
let base;
try {
  const r = await fetch('https://pupikes.app/updates.json?t=' + Date.now(), { signal: AbortSignal.timeout(20000) });
  if (r.ok) base = await r.json();
  else if (r.status === 404) base = read(OUT) || {};
  else throw new Error('HTTP ' + r.status);
} catch (e) {
  // Качват се само избрани файлове: местният списък може да обещава и други, още некачени версии → не се ползва.
  if (process.env.KCY_SYNC_FILES) { console.log('✗ не прочетох списъка с версии от сайта (' + e.message + ')'); process.exit(1); }
  base = read(OUT);
  console.log('! не прочетох живия списък (' + e.message + ') — ' + (base ? 'ползвам местния' : 'започвам нов'));
  base ||= {};
}
const out = { v: 1, android: { ...base.android }, windows: { ...base.windows }, store: { ...base.store } };

for (const id of ['pupikes-lock']) delete out.windows[id];   // спрени програми (старата обща на клуба)
// Клубът, Install-n-Learn и Manager са на сайта само като Setup (portable се прави в точка 7 и не се качва).
for (const id of ['pupikes-club-client-office', 'pupikes-club-client-home', 'pupikes-install-n-learn', 'pupikes-manager']) if (out.windows[id]) { out.windows[id] = { ...out.windows[id] }; delete out.windows[id].portable; }

function aapt() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || 'D:/Android/Sdk';
  const bt = path.join(sdk, 'build-tools');
  const v = fs.existsSync(bt) ? fs.readdirSync(bt).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).reverse() : [];
  for (const d of v) for (const n of ['aapt2.exe', 'aapt2']) if (fs.existsSync(path.join(bt, d, n))) return path.join(bt, d, n);
  throw new Error('няма aapt2 (Android build-tools) в ' + bt);
}
const facts = (f) => ({ file: path.basename(f), size: fs.statSync(f).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') });

const files = process.argv.slice(2).map((f) => f.replace(/\\/g, '/'));
let tool = null, n = 0;
for (const f of files.filter((x) => /\/site\/[^/]+\.apk$/.test(x))) {
  tool ||= aapt();
  const b = execFileSync(tool, ['dump', 'badging', f], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const m = b.match(/package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/);
  if (!m) throw new Error('не разчетох версията на ' + f);
  out.android[m[1]] = { version: m[3], code: Number(m[2]), ...facts(f) };
  n++;
}
const desk = read('apk/other/desktop.json') || {};
let w = 0;
for (const f of files.filter((x) => /\.exe$/i.test(x))) {
  const d = desk[path.basename(f)];
  if (!d) continue;                              // стар .exe без ъпдейтър → няма какво да му се казва
  const x = facts(f);
  if (x.sha256 !== d.sha256) { console.log('! ' + path.basename(f) + ' е различен от последния билд — пропускам го в списъка'); continue; }
  out.windows[d.app] = { ...(out.windows[d.app]?.version === d.version ? out.windows[d.app] : {}), version: d.version, [d.kind]: x };
  w++;
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`  ✓ списък за автоматичния ъпдейт: ${n} телефонни и ${w} компютърни файла сега · общо ${Object.keys(out.android).length} + ${Object.keys(out.windows).length}`);
