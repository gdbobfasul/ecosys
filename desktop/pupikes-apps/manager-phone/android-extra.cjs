// Version: 1.0253
// Какво носи Pupikes-Manager на телефона. Вика се от app-shared/android-apk/build.cjs.
// Програмите без файл тук (клуб, обучения, подредба на файлове, ИИ) управляват Windows → на телефона са показани, но
// изключени: „Само за компютър".
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { APPS } = require('../manager/apps.cjs');
const HERE = __dirname, ROOT = path.join(HERE, '../../..');
// [готовият APK, другото издание на същата програма (от другия магазин)]
const PHONE = {
  'pupikes-sendto': [() => newest('private/pupikes-sendto/release')],
  'pupikes-desk': [() => newest('private/pupikes-desk/release')],
  'pupikes-authenticator': [() => 'apk/rustore/site/Authenticator-Passwords-rustore-release.apk', 'huawei/authenticator'],
  'pupikes-chat': [() => 'apk/rustore/site/Pupikes-Chat-rustore-release.apk', 'huawei/chat']
};
const newest = (d) => { const l = fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)).filter((f) => /-android-release\.apk$/.test(f)) : []; return l.length ? d + '/' + l.map((f) => [fs.statSync(path.join(ROOT, d, f)).mtimeMs, f]).sort((a, b) => b[0] - a[0])[0][1] : d + '/…-android-release.apk'; };

exports.key = 'pupikes-manager';
exports.icon = path.join(HERE, '../manager/icon.png');
exports.before = ({ tool }) => {
  const www = path.join(HERE, 'www'), bag = path.join(HERE, 'bag'); let sum = crypto.createHash('sha256');
  for (const d of [www, bag]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); }
  let html = fs.readFileSync(path.join(HERE, '../manager/index.html'), 'utf8');
  if (!html.includes('<script>\nconst D') && !html.includes('<script>\r\nconst D')) throw new Error('страницата на Manager е сменена — виж android-extra.cjs');
  html = html.replace('<script>', () => '<script src="phone.js"></script>\n<script>');
  fs.writeFileSync(path.join(www, 'index.html'), html);
  for (const f of [path.join(HERE, 'phone.js'), path.join(HERE, '../manager/icon.png')]) fs.copyFileSync(f, path.join(www, path.basename(f)));
  const list = APPS.map((a) => {
    const x = { id: a.id, name: a.name, icon: a.icon }; if (!PHONE[a.id]) return x;
    const [file, twin] = PHONE[a.id], src = path.join(ROOT, file());
    if (!fs.existsSync(src)) throw new Error('няма телефонен файл за ' + a.name + ' (' + file() + ') — първо билд: точка 7, избор 1');
    const m = execFileSync(tool('aapt2'), ['dump', 'badging', src], { encoding: 'utf8', maxBuffer: 1 << 26 }).match(/package: name='([^']+)' versionCode='\d+' versionName='([^']*)'/);
    x.version = m[2]; x.pkgs = [m[1]]; if (twin) x.pkgs.push(JSON.parse(fs.readFileSync(path.join(ROOT, twin, 'capacitor.config.json'), 'utf8')).appId);
    x.file = a.id + '.apk'; fs.copyFileSync(src, path.join(bag, x.file));
    sum.update(m[1] + m[2]); console.log('  + ' + a.name + ' ' + m[2]);
    return x;
  });
  fs.writeFileSync(path.join(bag, 'apps.json'), JSON.stringify(list));
  // Нова версия само при промяна в нас или в това, което носим (иначе всеки билд би бил „ъпдейт").
  const src = [...fs.readdirSync(path.join(HERE, 'java')).map((f) => 'java/' + f), 'android-extra.cjs', 'www/index.html', 'www/phone.js', 'bag/apps.json',
    ...['main', 'site'].flatMap((d) => fs.readdirSync(path.join(ROOT, 'app-shared/auto-update/android', d)).map((f) => '../../../app-shared/auto-update/android/' + d + '/' + f)), '../../../app-shared/auto-update/update-ui.js'];
  for (const f of src) sum.update(fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n'));
  const now = sum.digest('hex'), mark = path.join(HERE, '.build-hash'), pj = path.join(HERE, 'package.json');
  if ((fs.existsSync(mark) ? fs.readFileSync(mark, 'utf8').trim() : '') !== now) {
    let v; fs.writeFileSync(pj, fs.readFileSync(pj, 'utf8').replace(/("version":\s*"\d+\.\d+\.)(\d+)"/, (_m, a, b) => { v = Number(b) + 1; return a + v + '"'; }));
    fs.writeFileSync(mark, now + '\n'); console.log('  ✓ нова версия …' + v);
  }
};
exports.after = ({ MAIN, hook, manifest, java }) => {
  const apps = JSON.parse(fs.readFileSync(path.join(HERE, 'bag/apps.json'), 'utf8')), to = path.join(MAIN, 'assets/apps');
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
  for (const a of apps) if (a.file) fs.copyFileSync(path.join(HERE, 'bag', a.file), path.join(to, a.file));
  fs.copyFileSync(path.join(HERE, 'bag/apps.json'), path.join(MAIN, 'assets/apps.json'));
  java(fs.readdirSync(path.join(HERE, 'java')).map((f) => path.join(HERE, 'java', f)), 'com.pupikes.manager');
  hook('com.pupikes.manager.PhoneManager.attach(this);');
  const act = path.join(MAIN, 'java/com/daigroup/pupikesmanager/MainActivity.java'); let j = fs.readFileSync(act, 'utf8');
  if (!j.includes('PhoneManager.back')) { j = j.replace(/\}\s*$/, () => '  @Override public void onResume() { super.onResume(); com.pupikes.manager.PhoneManager.back(); }\n}\n'); fs.writeFileSync(act, j); }
  manifest((m) => m.replace(/\s*<!-- manager -->[\s\S]*?<!-- \/manager -->/g, '')
    .replace('</application>', () => `<!-- manager -->
        <receiver android:name="com.pupikes.manager.PhoneManager$Receiver" android:exported="false" />
        <provider android:name="com.pupikes.manager.ModeProvider" android:authorities="com.daigroup.pupikesmanager.updates" android:exported="true" />
        <!-- /manager -->
    </application>`)
    .replace('</manifest>', () => `<!-- manager -->
    <queries>${apps.flatMap((a) => a.pkgs || []).map((p) => `<package android:name="${p}" />`).join('')}</queries>
    <!-- /manager -->
</manifest>`));
};
