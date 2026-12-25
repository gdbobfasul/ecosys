#!/usr/bin/env node
// Version: 1.0252
// Трите програми на клуба от един код: node build-variants.cjs [admin] [office] [home] [--dir]     (без име = и трите)
//   admin  → Pupikes-Club-Manager-admin   само за компютъра на администратора: остава в release/, НЕ отива в apk/, на сайта и в Pupikes-Manager
//   office → Pupikes-Club-Client-office   компютрите в залата: заключва се без платено време
//   home   → Pupikes-Club-Client-home     компютър вкъщи: никога не се заключва
// Всяка се сглобява в release/<име>/ само със своята част от кода. --dir = без инсталатор (за чантата на Pupikes-Manager).
'use strict';
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const HERE = __dirname, ROOT = path.join(HERE, '../..'), EB = path.join(HERE, 'node_modules/electron-builder/cli.js');
const VARIANTS = {
  admin: { name: 'Pupikes-Club-Manager-admin', part: 'master', about: 'програмата на администратора и модератора: места, резервации, счетоводство' },
  office: { name: 'Pupikes-Club-Client-office', part: 'client', about: 'компютър в клуба: платено време и заключване' },
  home: { name: 'Pupikes-Club-Client-home', part: 'client', about: 'домашен компютър, свързан с клуба: не се заключва' }
};
const dirOf = (v) => path.join(HERE, 'release', v);

function stage(v) {
  const V = VARIANTS[v], to = dirOf(v), src = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')), id = V.name.toLowerCase();
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
  for (const d of [V.part, 'shared', 'build', 'node_modules/ws']) fs.cpSync(path.join(HERE, d), path.join(to, d), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'launch.cjs'), path.join(to, 'launch.cjs'));
  fs.copyFileSync(path.join(ROOT, 'private/migrate-bot/app-install.mjs'), path.join(to, 'shared/app-install.mjs'));
  if (v !== 'admin') for (const f of ['access.cjs', 'club-files.cjs', 'env-file.cjs', 'exercises.cjs', 'typing-texts.cjs', 'grade.cjs', 'lesson-langs.cjs', 'lesson-templates.cjs', 'lesson-texts', 'courses.json']) fs.rmSync(path.join(to, 'shared', f), { recursive: true });   // без courses.json: уроците ги дава само администраторът   // входът и счетоводните файлове са само при администратора
  const electron = JSON.parse(fs.readFileSync(path.join(HERE, 'node_modules/electron/package.json'), 'utf8')).version, files = ['launch.cjs', V.part + '/**/*', 'shared/**/*', 'node_modules/ws/**/*', 'package.json'];
  fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify({ name: id, productName: V.name, version: src.version, private: true, description: V.name + ' — ' + V.about, main: 'launch.cjs', author: src.author, clubApp: v, ...(v === 'admin' && { clubRelease: path.join(HERE, 'release'), clubSecrets: path.join(ROOT, 'private/configs/.env') }), dependencies: src.dependencies,
    build: { ...src.build, appId: 'com.daigroup.' + id.replace(/-/g, ''), productName: V.name, electronVersion: electron, npmRebuild: false, files, nsis: { artifactName: '${productName}-Setup-${version}.${ext}', include: 'shared/pupikes-updater/setup.nsh' } } }, null, 2) + '\n');
  return to;
}
function eb(v, dirOnly) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [EB, '--projectDir', stage(v), '--win', ...(dirOnly ? ['--dir'] : v === 'admin' ? ['nsis'] : ['nsis', 'portable'])], { cwd: HERE, windowsHide: true }); let out = '';
    p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
    p.on('close', (c) => (c === 0 ? ok() : no(new Error(VARIANTS[v].name + ':\n' + (out.split('\n').filter((l) => /⨯|rror/.test(l)).slice(0, 6).join('\n') || 'electron-builder ' + c)))));
  });
}
async function main() {
  const args = process.argv.slice(2), dirOnly = args.includes('--dir'), names = args.filter((a) => !a.startsWith('--')), todo = names.length ? names : Object.keys(VARIANTS);
  for (const v of todo) if (!VARIANTS[v]) throw new Error('непозната програма: ' + v);
  for (const v of todo) {                                  // една по една: паралелно си пречат за общия кеш на electron-builder
    await eb(v, dirOnly); const V = VARIANTS[v], ver = JSON.parse(fs.readFileSync(path.join(dirOf(v), 'package.json'), 'utf8')).version;
    if (dirOnly) continue;
    if (v === 'admin') { const f = path.join(HERE, 'release', V.name + '-Setup.exe'); fs.copyFileSync(path.join(dirOf(v), 'release', `${V.name}-Setup-${ver}.exe`), f); const b = fs.readFileSync(f);
      fs.writeFileSync(path.join(HERE, 'release/admin.json'), JSON.stringify({ version: ver, file: path.basename(f), size: b.length, sha256: require('crypto').createHash('sha256').update(b).digest('hex') }));   // оттук инсталираната програма разбира, че има нова (master/new-version.cjs)
      console.log('  ✓ ' + V.name + ' ' + ver + ' → ' + f + ' (само за този компютър, не се качва)'); }
    else execFileSync(process.execPath, ['deploy-scripts/publish-desktop.cjs', 'private/pupikes-lock/release/' + v, 'release', V.name.toLowerCase(), V.name], { cwd: ROOT, stdio: 'inherit' });
  }
  if (!dirOnly) {                                          // старите общи файлове (администратор и клиент в едно) вече не се качват
    for (const n of ['Pupikes-Lock-portable.exe', 'Pupikes-Club-Manager-portable.exe', 'Pupikes-Club-Manager-Setup.exe']) fs.rmSync(path.join(ROOT, 'apk', n), { force: true });
    const note = path.join(ROOT, 'apk/other/desktop.json'); let j = null; try { j = JSON.parse(fs.readFileSync(note, 'utf8')); } catch {}
    if (j) { for (const k of Object.keys(j)) if (j[k].app === 'pupikes-lock') delete j[k]; fs.writeFileSync(note, JSON.stringify(j, null, 1) + '\n'); }
  }
}
module.exports = { VARIANTS, stage };
if (require.main === module) main().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
