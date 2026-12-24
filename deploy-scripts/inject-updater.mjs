// Version: 1.0252
// Вкарва автоматичния ъпдейт (app-shared/auto-update) в генерирания android/ проект. Идемпотентно.
//   node inject-updater.mjs <android>                     — магазинно издание + buildType „site" (assembleSite) за pupikes.app
//   node inject-updater.mjs <android> --all [--version X] [--gated] — всичко в main (частните приложения: един APK, не са в магазин);
//                                                           --version вписва и versionName/versionCode; --gated: файлът е зад парола
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const android = args[0];
const all = args.includes('--all');
const version = args.includes('--version') ? args[args.indexOf('--version') + 1] : '';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'app-shared', 'auto-update');
const fail = (m) => { console.error('✗ ъпдейт: ' + m); process.exit(1); };
if (!android || !fs.existsSync(path.join(android, 'app/src/main/AndroidManifest.xml'))) fail('няма android проект: ' + android);
const app = path.join(android, 'app');
const main = path.join(app, 'src/main');

function copyJava(from, sourceSet) {
  const to = path.join(app, 'src', sourceSet, 'java/com/pupikes/update');
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(path.join(SRC, 'android', from))) if (f.endsWith('.java')) fs.copyFileSync(path.join(SRC, 'android', from, f), path.join(to, f));
}

// 1) обща част + екранът
copyJava('main', 'main');
fs.mkdirSync(path.join(main, 'assets'), { recursive: true });
fs.copyFileSync(path.join(SRC, 'update-ui.js'), path.join(main, 'assets/pupikes-update.js'));

// 2) MainActivity → закачане след super.onCreate
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const act = walk(path.join(main, 'java')).find((f) => path.basename(f) === 'MainActivity.java');
if (!act) fail('няма MainActivity.java');
let j = fs.readFileSync(act, 'utf8');
if (!j.includes('PupikesUpdater.attach')) {
  const call = '    com.pupikes.update.PupikesUpdater.attach(this);\n';
  if (/super\.onCreate\([^)]*\);\r?\n/.test(j)) j = j.replace(/super\.onCreate\([^)]*\);\r?\n/, (m) => m + call);
  else j = j.replace(/extends BridgeActivity\s*\{\s*\}?/, (m) => 'extends BridgeActivity {\n  @Override public void onCreate(android.os.Bundle b) {\n    super.onCreate(b);\n' + call + '  }\n' + (m.trim().endsWith('}') ? '}' : ''));
  if (!j.includes('PupikesUpdater.attach')) fail('не разпознах MainActivity.java');
  fs.writeFileSync(act, j);
}

const gradle = path.join(app, 'build.gradle');
let g = fs.readFileSync(gradle, 'utf8');
if (!all) {
  // 3а) отделно издание за pupikes.app: build type „site" = release + инсталаторът и разрешенията му
  copyJava('site', 'site');
  fs.copyFileSync(path.join(SRC, 'android/site/AndroidManifest.xml'), path.join(app, 'src/site/AndroidManifest.xml'));
  fs.mkdirSync(path.join(app, 'src/site/assets'), { recursive: true });
  fs.copyFileSync(path.join(SRC, 'app-get-ui.js'), path.join(app, 'src/site/assets/pupikes-get.js'));   // само в изданието за pupikes.app
  if (!g.includes('PUPIKES_SITE')) {
    g += "\n// PUPIKES_SITE — изданието за pupikes.app (сам се обновява); release остава чист за магазините.\nandroid {\n    buildTypes {\n        site {\n            initWith release\n            matchingFallbacks = ['release']\n        }\n    }\n}\n";
  }
} else {
  // 3б) частните приложения: един APK, всичко в main
  copyJava('site', 'main');
  fs.copyFileSync(path.join(SRC, 'app-get-ui.js'), path.join(main, 'assets/pupikes-get.js'));
  const mf = path.join(main, 'AndroidManifest.xml');
  let m = fs.readFileSync(mf, 'utf8');
  if (!m.includes('com.pupikes.update.UpdateJob')) {
    const s = fs.readFileSync(path.join(SRC, 'android/site/AndroidManifest.xml'), 'utf8');
    const perms = s.match(/<uses-permission[^>]*>/g).filter((p) => !m.includes(p.match(/name="([^"]+)"/)[1]));
    const inner = s.slice(s.indexOf('<application>') + 13, s.indexOf('</application>')).trim();
    m = m.replace('</application>', '    ' + inner + '\n    </application>').replace('</manifest>', perms.map((p) => '    ' + p + '\n').join('') + '</manifest>');
    fs.writeFileSync(mf, m);
  }
  if (!m.includes('pupikesmanager.updates')) {
    m = m.replace('</manifest>', () => '    ' + fs.readFileSync(path.join(SRC, 'android/site/AndroidManifest.xml'), 'utf8').match(/<queries>[\s\S]*?<\/queries>/)[0] + '\n</manifest>');
    fs.writeFileSync(mf, m);
  }
  // Файлът на сайта е зад парола → приложението я носи (от private/configs/.env, само в самия билд).
  const auth = path.join(main, 'assets/pupikes-update-auth.txt');
  fs.rmSync(auth, { force: true });
  if (args.includes('--gated')) {
    const env = fs.existsSync(path.join(ROOT, 'private/configs/.env')) ? fs.readFileSync(path.join(ROOT, 'private/configs/.env'), 'utf8') : '';
    const get = (k) => (env.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1]?.trim() || '';
    if (get('APK_GATE_PASS')) fs.writeFileSync(auth, Buffer.from((get('APK_GATE_USER') || 'pupikes') + ':' + get('APK_GATE_PASS')).toString('base64'));
    else console.log('! ъпдейт: няма APK_GATE_PASS в .env — това приложение няма да може да си тегли новите версии');
  }
}
if (version) g = g.replace(/versionCode\s+\d+/, 'versionCode ' + Math.floor(Date.now() / 1000)).replace(/versionName\s+"[^"]*"/, 'versionName "' + version + '"');
fs.writeFileSync(gradle, g);
console.log('✓ автоматичен ъпдейт вграден' + (all ? '' : ' (магазинно + издание за pupikes.app)'));
