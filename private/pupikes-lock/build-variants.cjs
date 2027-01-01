#!/usr/bin/env node
// Version: 1.0253
// Трите програми на клуба от един код: node build-variants.cjs [admin] [office] [home] [--dir | --portable]     (без име = и трите)
//   admin  → Pupikes-Club-Manager-admin   само за компютъра на администратора: остава в release/, НЕ отива в apk/, на сайта и в Pupikes-Manager
//   office → Pupikes-Club-Client-office   компютрите в залата: заключва се без платено време
//   home   → Pupikes-Club-Client-home     компютър вкъщи: никога не се заключва
// Всяка се сглобява в release/<име>/ само със своята част от кода. --dir = без инсталатор (за чантата на Pupikes-Manager).
// Portable се прави само с --portable (точка 7) и остава в release/: на сайта клубът е само като Setup, защото portable се маха без код.
'use strict';
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const HERE = __dirname, ROOT = path.join(HERE, '../..'), EB = path.join(HERE, 'node_modules/electron-builder/cli.js');
const VARIANTS = {
  admin: { name: 'Pupikes-Club-Manager-admin', part: 'master', about: 'програмата на администратора и модератора: места, резервации, счетоводство' },
  office: { name: 'Pupikes-Club-Client-office', part: 'client', about: 'компютър в клуба: платено време и заключване' },
  home: { name: 'Pupikes-Club-Client-home', part: 'client', about: 'домашен компютър, свързан с клуба: не се заключва' }
};
// -admin за телефон (phone/): пътува вътре в -admin и се дава само по QR код в клуба; не отива в apk/ и на сайта. Прави се наново само при промяна.
function phoneApk() {
  const D = path.join(HERE, 'phone'), H = path.join(D, '.build-hash'), pj = path.join(D, 'package.json'), out = path.join(D, 'release'), h = require('crypto').createHash('sha256');
  for (const f of ['www/index.html', 'www/shell.js', 'www/texts.js', 'android-extra.cjs', 'android-permissions.txt', 'capacitor.config.json', '../../../app-shared/android-apk/build.cjs']) h.update(fs.readFileSync(path.join(D, f), 'utf8').replace(/\r\n/g, '\n'));
  const now = h.digest('hex'), was = fs.existsSync(H) ? fs.readFileSync(H, 'utf8').trim() : '', have = () => (fs.existsSync(out) ? fs.readdirSync(out).find((f) => f.endsWith('-android-release.apk')) : null);
  if (was !== now || !have()) {
    const s = fs.readFileSync(pj, 'utf8'); if (was !== now) fs.writeFileSync(pj, s.replace(/("version":\s*"\d+\.\d+\.)(\d+)"/, (_m, a, b) => a + (Number(b) + 1) + '"'));
    try { execFileSync(process.execPath, ['app-shared/android-apk/build.cjs', 'private/pupikes-lock/phone', VARIANTS.admin.name, '--no-publish'], { cwd: ROOT, stdio: 'inherit' }); fs.writeFileSync(H, now + '\n'); }
    catch (e) { fs.writeFileSync(pj, s); console.log('  ! -admin за телефон не се направи (няма Android SDK?): ' + (have() ? 'остава предишното' : '-admin ще е без него')); }
  }
  return have() && path.join(out, have());
}
let apk = null, suffix = ''; const dirOf = (v) => path.join(HERE, 'release', v + suffix);

function stage(v) {
  const V = VARIANTS[v], to = dirOf(v), src = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')), id = V.name.toLowerCase();
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
  for (const d of [V.part, 'shared', 'build', 'node_modules/ws']) fs.cpSync(path.join(HERE, d), path.join(to, d), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'launch.cjs'), path.join(to, 'launch.cjs'));
  fs.copyFileSync(path.join(ROOT, 'private/migrate-bot/app-install.mjs'), path.join(to, 'shared/app-install.mjs'));
  if (v === 'admin') fs.copyFileSync(path.join(ROOT, 'private/pupikes-desk/electron/service-b64.txt'), path.join(to, 'master/desk-service.b64'));      // за системните прозорци в залата
  if (v === 'admin' && apk) fs.copyFileSync(apk, path.join(to, 'master/phone.apk'));
  if (v === 'admin') { fs.mkdirSync(path.join(to, 'client')); for (const f of ['learn.cjs', 'get-learn.cjs', 'desk.cjs', 'tools.cjs', 'run.cjs', 'shot.cjs', 'programs.cjs', 'ai.cjs']) fs.copyFileSync(path.join(HERE, 'client', f), path.join(to, 'client', f)); fs.cpSync(path.join(HERE, 'client/run'), path.join(to, 'client/run'), { recursive: true }); }   // примерният урок и командите на №1
  if (v !== 'admin') for (const f of ['access.cjs', 'corrections.cjs', 'club-files.cjs', 'env-file.cjs', 'exercises.cjs', 'typing-texts.cjs', 'grade.cjs', 'lesson-langs.cjs', 'lesson-templates.cjs', 'lesson-texts', 'lessons-full', 'courses.json']) fs.rmSync(path.join(to, 'shared', f), { recursive: true });   // без courses.json: уроците ги дава само администраторът   // входът и счетоводните файлове са само при администратора
  const electron = JSON.parse(fs.readFileSync(path.join(HERE, 'node_modules/electron/package.json'), 'utf8')).version, files = ['launch.cjs', V.part + '/**/*', ...(v === 'admin' ? ['client/**/*'] : []), 'shared/**/*', 'node_modules/ws/**/*', 'package.json'];
  fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify({ name: id, productName: V.name, version: src.version, private: true, description: V.name, main: 'launch.cjs', author: src.author, clubApp: v, ...(v === 'admin' && { clubRelease: path.join(HERE, 'release'), clubSecrets: path.join(ROOT, 'private/configs/.env') }), dependencies: src.dependencies,
    build: { ...src.build, afterPack: path.join(ROOT, 'app-shared/win-name/after-pack.cjs'), appId: 'com.daigroup.' + id.replace(/-/g, ''), productName: V.name, electronVersion: electron, npmRebuild: false, files, nsis: { artifactName: '${productName}-Setup-${version}.${ext}', include: 'shared/pupikes-updater/setup.nsh' } } }, null, 2) + '\n');
  return to;
}
function eb(v, dirOnly) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [EB, '--projectDir', stage(v), '--win', ...(dirOnly ? ['--dir'] : [suffix ? 'portable' : 'nsis'])], { cwd: HERE, windowsHide: true }); let out = '';
    p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
    p.on('close', (c) => (c === 0 ? ok() : no(new Error(VARIANTS[v].name + ':\n' + (out.split('\n').filter((l) => /⨯|rror/.test(l)).slice(0, 6).join('\n') || 'electron-builder ' + c)))));
  });
}
async function main() {
  const args = process.argv.slice(2), dirOnly = args.includes('--dir'), portable = args.includes('--portable'), names = args.filter((a) => !a.startsWith('--')), todo = names.length ? names : Object.keys(VARIANTS);
  for (const v of todo) if (!VARIANTS[v]) throw new Error('непозната програма: ' + v);
  if (portable) {                                          // отделна папка, за да останат готовите Setup
    suffix = '-portable'; for (const v of todo) { if (v === 'admin') continue; await eb(v); const V = VARIANTS[v], d = path.join(dirOf(v), 'release'), f = fs.readdirSync(d).find((x) => /portable.*\.exe$/i.test(x) || /\.exe$/i.test(x)); const to = path.join(HERE, 'release', V.name + '-portable.exe'); fs.copyFileSync(path.join(d, f), to); fs.rmSync(dirOf(v), { recursive: true, force: true }); console.log('  ✓ ' + V.name + ' portable → ' + to + ' (не се качва)'); }
    return;
  }
  if (todo.includes('admin') && !dirOnly) apk = phoneApk();
  for (const v of todo) {                                  // една по една: паралелно си пречат за общия кеш на electron-builder
    await eb(v, dirOnly); const V = VARIANTS[v], ver = JSON.parse(fs.readFileSync(path.join(dirOf(v), 'package.json'), 'utf8')).version;
    if (dirOnly) continue;
    if (v === 'admin') { const f = path.join(HERE, 'release', V.name + '-Setup.exe'); fs.copyFileSync(path.join(dirOf(v), 'release', `${V.name}-Setup-${ver}.exe`), f); const b = fs.readFileSync(f);
      fs.writeFileSync(path.join(HERE, 'release/admin.json'), JSON.stringify({ version: ver, file: path.basename(f), size: b.length, sha256: require('crypto').createHash('sha256').update(b).digest('hex') }));   // оттук инсталираната програма разбира, че има нова (master/new-version.cjs)
      console.log('  ✓ ' + V.name + ' ' + ver + ' → ' + f + ' (само за този компютър, не се качва)'); }
    else execFileSync(process.execPath, ['deploy-scripts/publish-desktop.cjs', 'private/pupikes-lock/release/' + v, 'release', V.name.toLowerCase(), V.name], { cwd: ROOT, stdio: 'inherit' });
  }
  if (!dirOnly) {                                          // старите общи файлове (администратор и клиент в едно) вече не се качват
    for (const n of ['Pupikes-Lock-portable.exe', 'Pupikes-Club-Manager-portable.exe', 'Pupikes-Club-Manager-Setup.exe', 'Pupikes-Club-Client-office-portable.exe', 'Pupikes-Club-Client-home-portable.exe']) fs.rmSync(path.join(ROOT, 'apk', n), { force: true });
    const note = path.join(ROOT, 'apk/other/desktop.json'); let j = null; try { j = JSON.parse(fs.readFileSync(note, 'utf8')); } catch {}
    if (j) { for (const k of Object.keys(j)) if (j[k].app === 'pupikes-lock' || /^Pupikes-Club-Client-.*-portable\.exe$/.test(k)) delete j[k]; fs.writeFileSync(note, JSON.stringify(j, null, 1) + '\n'); }
  }
}
module.exports = { VARIANTS, stage };
if (require.main === module) main().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
