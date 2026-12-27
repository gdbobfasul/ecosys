#!/usr/bin/env node
// Version: 1.0252
// Телефонното издание (APK) на приложение, което не е в магазините: SendTo, Desk, Manager.
//   node app-shared/android-apk/build.cjs <папка> <име в apk/> [--no-publish]
// Един и същ ред за всички: android проект → разрешения → икона → запис на файлове → ъпдейтър → подпис → APK в
// <папка>/release и в apk/other/site (оттам точка 113 го качва). Подписът е постоянен (keystores/): с друг подпис
// Android отказва новата версия върху старата.
// По избор в папката: android-permissions.txt (по едно на ред), android-extra.cjs (собствен код: Manager).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '../..');
const [rel, pub] = process.argv.slice(2);
const DIR = path.resolve(ROOT, rel), AND = path.join(DIR, 'android'), MAIN = path.join(AND, 'app/src/main'), KEYS = path.join(ROOT, 'keystores');
const read = (f) => fs.readFileSync(f, 'utf8');
const json = (f) => JSON.parse(read(f));
const sh = (cmd, cwd, env) => { const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', env: Object.assign({}, process.env, env), maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(cmd.slice(0, 60) + '\n' + (r.stdout + r.stderr).split('\n').filter((l) => /error|failed|wrong|exception|✗/i.test(l)).slice(0, 12).join('\n')); return r.stdout; };
const node = (...a) => execFileSync(process.execPath, a, { cwd: ROOT, stdio: 'inherit' });

const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || 'D:/Android/Sdk';
function tool(name) {
  const bt = path.join(SDK, 'build-tools');
  for (const v of fs.readdirSync(bt).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) for (const n of [name + '.exe', name + '.bat', name]) if (fs.existsSync(path.join(bt, v, n))) return path.join(bt, v, n);
  throw new Error('няма ' + name + ' в ' + bt);
}
const cert = (apk) => (sh(`"${tool('apksigner')}" verify --print-certs "${apk}"`, ROOT).match(/SHA-256 digest: (\w+)/) || [])[1];

function key(name) {
  const jks = path.join(KEYS, name + '-release.jks'), cred = path.join(KEYS, name + '-release.cred');
  if (!fs.existsSync(jks)) {
    if (fs.existsSync(cred)) throw new Error('липсва ' + jks + ' — върни го от резервното копие; нов ключ би спрял ъпдейтите');
    fs.mkdirSync(KEYS, { recursive: true });
    const pw = crypto.randomBytes(20).toString('hex');
    execFileSync('keytool', ['-genkeypair', '-keystore', jks, '-alias', name, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-storepass', pw, '-keypass', pw, '-dname', 'CN=DAI GROUP OOD, OU=Mobile, O=DAI GROUP OOD, L=Bishkek, ST=Chuy, C=KG'], { stdio: 'pipe' });
    fs.writeFileSync(cred, `# Release ключ за ${name} — ПАЗИ ГО! Загуба = невъзможен ъпдейт.\nkeystore: ${jks}\nalias: ${name}\nstorePassword: ${pw}\nkeyPassword: ${pw}\ncreated: ${new Date().toISOString()}\n`);
    console.log('  + нов ключ за подпис: ' + jks);
  }
  return { KCY_KS: jks, KCY_KS_PW: read(cred).match(/^storePassword:\s*(\S+)/m)[1], KCY_KS_ALIAS: name };
}

async function icon(src) {
  if (!fs.existsSync(src)) return;
  let sharp; try { sharp = require(path.join(ROOT, 'node_modules/sharp')); } catch { return console.log('  ! икона: няма sharp — остава обикновената'); }
  for (const [d, n] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
    const b = await sharp(src).resize(n, n).png().toBuffer();
    for (const f of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground']) fs.writeFileSync(path.join(MAIN, 'res/mipmap-' + d, f + '.png'), b);
  }
  fs.rmSync(path.join(MAIN, 'res/mipmap-anydpi-v26'), { recursive: true, force: true });
}

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
// Ред в MainActivity след super.onCreate (или нов метод), веднъж
function hook(line) {
  const f = walk(path.join(MAIN, 'java')).find((x) => path.basename(x) === 'MainActivity.java'); let j = read(f);
  if (j.includes(line)) return;
  if (/super\.onCreate\([^)]*\);\r?\n/.test(j)) j = j.replace(/super\.onCreate\([^)]*\);\r?\n/, (m) => m + '    ' + line + '\n');
  else j = j.replace(/extends BridgeActivity\s*\{\s*\}/, () => 'extends BridgeActivity {\n  @Override public void onCreate(android.os.Bundle b) {\n    super.onCreate(b);\n    ' + line + '\n  }\n}');
  if (!j.includes(line)) throw new Error('не разпознах MainActivity.java');
  fs.writeFileSync(f, j);
}
function manifest(fn) { const f = path.join(MAIN, 'AndroidManifest.xml'); fs.writeFileSync(f, fn(read(f))); }
const permission = (p, extra = '') => manifest((m) => (m.includes('"' + p + '"') ? m : m.replace('</manifest>', () => `    <uses-permission android:name="${p}"${extra} />\n</manifest>`)));
function java(from, pkg) {
  const to = path.join(MAIN, 'java', ...pkg.split('.')); fs.mkdirSync(to, { recursive: true });
  for (const f of [].concat(from)) fs.copyFileSync(f, path.join(to, path.basename(f)));
}

(async () => {
  const cfg = json(path.join(DIR, 'capacitor.config.json')), name = path.basename(DIR);
  const extra = fs.existsSync(path.join(DIR, 'android-extra.cjs')) ? require(path.join(DIR, 'android-extra.cjs')) : {};
  const api = { ROOT, DIR, MAIN, hook, manifest, permission, java, tool, cert };
  if (!fs.existsSync(path.join(DIR, 'node_modules/@capacitor/android'))) sh('npm install --no-audit --no-fund', DIR);
  if (extra.before) await extra.before(api);                 // съдържание и версия, преди да ги прочетем
  if (!fs.existsSync(path.join(MAIN, 'AndroidManifest.xml'))) { fs.rmSync(AND, { recursive: true, force: true }); sh('npx cap add android', DIR); }
  sh('npx cap sync android', DIR);

  const perms = path.join(DIR, 'android-permissions.txt');
  if (fs.existsSync(perms)) for (const p of read(perms).split(/\r?\n/).map((x) => x.trim())) if (p && !p.startsWith('#')) permission(p);
  manifest((m) => (m.includes('android.permission.CAMERA') && !m.includes('android.hardware.camera"') ? m.replace('</manifest>', '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />\n</manifest>') : m));
  permission('android.permission.WRITE_EXTERNAL_STORAGE', ' android:maxSdkVersion="28"');
  await icon(extra.icon || path.join(ROOT, 'apk/icons', name + '.png'));

  fs.mkdirSync(path.join(MAIN, 'assets'), { recursive: true });
  java(path.join(__dirname, 'PupikesFiles.java'), 'com.pupikes.files');
  fs.copyFileSync(path.join(__dirname, 'files.js'), path.join(MAIN, 'assets/pupikes-files.js'));
  hook('com.pupikes.files.PupikesFiles.attach(this);');

  const version = json(path.join(DIR, 'package.json')).version;
  node('deploy-scripts/inject-updater.mjs', AND, '--all', '--version', version);
  if (extra.after) await extra.after(api);

  node('deploy-scripts/inject-signing.mjs', path.join(AND, 'app/build.gradle'));
  // Антивирусът понякога държи току-що записан файл и gradle пада без вина на кода → втори опит продължава оттам
  const g = '"' + path.join(AND, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew') + '" assembleRelease --console=plain', env = key(extra.key || name);
  try { sh(g, AND, env); } catch { sh(g, AND, env); }
  const apk = path.join(AND, 'app/build/outputs/apk/release/app-release.apk'), sign = cert(apk);
  if (!sign) throw new Error('готовият файл не е подписан');
  const badge = execFileSync(tool('aapt2'), ['dump', 'badging', apk], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (!badge.includes(`name='${cfg.appId}'`) || !badge.includes(`versionName='${version}'`)) throw new Error('готовият файл е с друго име или версия');

  const rel2 = path.join(DIR, 'release'); fs.mkdirSync(rel2, { recursive: true });
  for (const f of fs.readdirSync(rel2)) if (/-android-(debug|release)\.apk$/.test(f)) fs.rmSync(path.join(rel2, f));
  const out = path.join(rel2, `${pub}-${version}-android-release.apk`); fs.copyFileSync(apk, out);
  if (!process.argv.includes('--no-publish')) {
    const site = path.join(ROOT, 'apk/other/site'); fs.mkdirSync(site, { recursive: true });
    fs.copyFileSync(apk, path.join(site, pub + '-android-release.apk'));
  }
  console.log(`  ✓ ${pub} ${version} за телефон: ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
})().catch((e) => { console.error('  ✗ ' + pub + ' за телефон: ' + e.message); process.exit(1); });
