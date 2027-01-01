#!/usr/bin/env node
// Version: 1.0253
// Билд на програмите в тази папка: node build.cjs [име …] [--prepare] [--dir]
//   install-n-learn и manager са на сайта само като Setup; --portable (точка 7) прави само техните portable в private/pupikes-lock/release
//   без име = всички; --prepare = само подготвя кода; --dir = без инсталатор (бърза проба, нищо не публикува)
// Готовите .exe отиват в <име>/release и в apk/ (оттам точка 8 ги качва на pupikes.app).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const HERE = __dirname, ROOT = path.join(HERE, '../..');
const ALL = ['authenticator', 'organizer', 'chat', 'install-n-learn', 'ai', 'accounting', 'tools', 'manager'];   // Manager е последен: носи всички останали в себе си
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const SETUP_ONLY = ['install-n-learn', 'accounting', 'manager'], PORT = args.includes('--portable'), PORT_DIR = path.join(ROOT, 'private/pupikes-lock/release');
const names = PORT ? SETUP_ONLY.filter((n) => n !== 'accounting').filter((n) => !only.length || only.includes(n)) : only.length ? ALL.filter((n) => only.includes(n)) : ALL, built = [];
for (const n of only) if (!ALL.includes(n)) { console.error('✗ непозната програма: ' + n + ' (има: ' + ALL.join(', ') + ')'); process.exit(1); }
const node = (...a) => execFileSync(process.execPath, a, { cwd: ROOT, stdio: 'inherit' });
const npm = (cwd, a) => execFileSync('npm ' + a, { cwd, stdio: 'inherit', shell: true });
const replaceDir = (from, to) => { fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true }); };

// Уеб частта на телефонно приложение → <име>/web
function fromPhone(from, name) {
  const src = path.join(ROOT, from);
  if (!fs.existsSync(path.join(src, 'node_modules/vite'))) npm(src, 'install --no-audit --no-fund');
  node(path.join(src, 'node_modules/vite/bin/vite.js'), 'build', src, '--logLevel', 'warn', '--config', path.join(src, 'vite.config.js'), '--outDir', path.join(HERE, name, 'web'), '--emptyOutDir');
}
// Какво се взема от другаде в проекта (копията не са в git, не ги редактирай).
const PREPARE = {
  accounting() {                                                   // поправките са същите като в -admin
    const to = path.join(HERE, 'accounting/engine'); fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to);
    for (const f of ['corrections.cjs', 'env-file.cjs']) fs.copyFileSync(path.join(ROOT, 'private/pupikes-lock/shared', f), path.join(to, f));
    fs.writeFileSync(path.join(to, 'env-path.json'), JSON.stringify(path.join(ROOT, 'private/configs/.env')));      // само къде е .env; паролите ги няма в програмата
  },
  authenticator: () => fromPhone('rustore/authenticator', 'authenticator'),   // същите приложения като на телефона
  tools() {
    fromPhone('rustore/services-toolkit', 'tools');
    const f = path.join(HERE, 'tools/web/index.html'), h = fs.readFileSync(f, 'utf8');   // руският по подразбиране е за руския магазин; тук езикът се избира веднъж
    fs.writeFileSync(f, h.replace(/<script>\/\*RU-DEFAULT\*\/[\s\S]*?<\/script>/, () => "<script>try{if(localStorage.getItem('servicestoolkit.lang'))window.__PUPIKES_LANGGATE_OFF__=true}catch(e){}</script>"));
  },
  'install-n-learn'() {                                            // общите правила за групи, графици и цени живеят при клуба
    const club = path.join(ROOT, 'private/pupikes-lock'), to = path.join(HERE, 'install-n-learn/engine');
    fs.rmSync(to, { recursive: true, force: true });
    for (const f of ['shared/model.cjs', 'shared/courses.cjs', 'shared/trainings.cjs', 'shared/login.cjs', 'shared/guard.cjs', 'shared/run-sign.cjs', 'shared/seal.cjs', 'shared/grade.cjs', 'shared/exercises.cjs', 'shared/typing-texts.cjs', 'shared/lesson-langs.cjs', 'shared/lesson-templates.cjs', 'shared/club-key.json', 'shared/courses.json', 'shared/ai-install-bridge.cjs', 'shared/ai-launcher.cjs', 'master/server.cjs', 'master/commands.cjs', 'master/desk-service.cjs', 'master/crash-log.cjs', 'master/install.cjs', 'master/quick.cjs', 'master/notes.cjs', 'master/has-app.cjs', 'master/firewall.cjs', 'master/study.cjs', 'shared/lan.cjs', 'client/desk.cjs', 'master/renderer/app.js', 'master/renderer/i18n.js', 'master/renderer/style.css', 'client/renderer/i18n.js']) {
      fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
      fs.copyFileSync(path.join(club, f), path.join(to, f));
    }
    fs.copyFileSync(path.join(ROOT, 'private/migrate-bot/app-install.mjs'), path.join(to, 'shared/app-install.mjs'));
    if (!fs.existsSync(path.join(HERE, 'install-n-learn/node_modules/ws'))) npm(path.join(HERE, 'install-n-learn'), 'install --omit=dev --no-audit --no-fund');
  }
};

if (!fs.existsSync(path.join(HERE, 'node_modules/electron-builder'))) npm(HERE, 'install --no-audit --no-fund');
let bad = 0;
const NAMED = (name) => ['-c.afterPack=' + path.join(ROOT, 'app-shared/win-name/after-pack.cjs'), '-c.extraMetadata.description=' + name];      // името, което Windows показва
for (const n of names) {
  if (process.env.KCY_ETA && fs.existsSync(process.env.KCY_ETA)) fs.appendFileSync(process.env.KCY_ETA, 'S\t' + Math.floor(Date.now() / 1000) + '\texe:' + n + '\n');   // колко остава: deploy-scripts/lib/eta.sh
  const dir = 'desktop/pupikes-apps/' + n, pub = JSON.parse(fs.readFileSync(path.join(HERE, n, 'package.json'), 'utf8')).build.productName;
  console.log('▶ ' + pub);
  try {
    if (PREPARE[n]) PREPARE[n]();
    if (args.includes('--prepare')) continue;
    if (PORT) {                                              // кодът и чантата на Manager са от току-що готовия Setup
      if (n === 'manager' && !(fs.existsSync(path.join(HERE, 'manager/bundle')) && fs.readdirSync(path.join(HERE, 'manager/bundle')).filter((f) => f.endsWith('.exe')).length === 10)) require('./manager/bundle.cjs')(built);
      const r = spawnSync(process.execPath, [path.join(HERE, 'node_modules/electron-builder/cli.js'), '--projectDir', path.join(HERE, n), '--win', 'portable', ...NAMED(pub)], { cwd: HERE, encoding: 'utf8' });
      if (r.status !== 0) throw new Error((r.stdout + r.stderr).split('\n').filter((l) => /⨯|rror/.test(l)).slice(0, 5).join('\n') || 'electron-builder ' + r.status);
      const v = JSON.parse(fs.readFileSync(path.join(HERE, n, 'package.json'), 'utf8')).version;
      fs.mkdirSync(PORT_DIR, { recursive: true }); fs.copyFileSync(path.join(HERE, n, 'release', pub + '-' + v + '-portable.exe'), path.join(PORT_DIR, pub + '-portable.exe'));
      console.log('  ✓ ' + pub + ' portable (не се качва)'); continue;
    }
    if (args.includes('--dir')) replaceDir(path.join(ROOT, 'app-shared/auto-update/desktop'), path.join(HERE, n, 'pupikes-updater')), ['update-ui.js', 'app-get-ui.js'].forEach((f) => fs.copyFileSync(path.join(ROOT, 'app-shared/auto-update', f), path.join(HERE, n, 'pupikes-updater', f))), fs.copyFileSync(path.join(ROOT, 'app-shared/installer/setup.nsh'), path.join(HERE, n, 'pupikes-updater/setup.nsh'));
    else node('deploy-scripts/desktop-prebuild.cjs', dir, 'pupikes-updater');
    if (n === 'manager') require('./manager/bundle.cjs')(built);
    const r = spawnSync(process.execPath, [path.join(HERE, 'node_modules/electron-builder/cli.js'), '--projectDir', path.join(HERE, n), '--win', ...(args.includes('--dir') ? ['--dir'] : SETUP_ONLY.includes(n) ? ['nsis'] : ['nsis', 'portable']), ...NAMED(pub)], { cwd: HERE, encoding: 'utf8' });
    if (r.status !== 0) throw new Error((r.stdout + r.stderr).split('\n').filter((l) => /⨯|rror/.test(l)).slice(0, 5).join('\n') || 'electron-builder ' + r.status);
    built.push(dir);
    if (!args.includes('--dir')) node('deploy-scripts/publish-desktop.cjs', dir, 'release', 'pupikes-' + n, pub);
    if (process.env.KCY_RS_FILE && !args.includes('--dir')) fs.appendFileSync(process.env.KCY_RS_FILE, 'D\t' + (process.env.KCY_RS_HEAD || '') + '\texe:' + n + '\n');   // виж deploy-scripts/lib/resume.sh
    if (!args.includes('--dir')) try { node('deploy-scripts/built.mjs', 'done', 'exe:' + n); } catch {}   // от какъв код е направена (само при точка 7)
    console.log('  ✓ ' + pub);
  } catch (e) { bad++; console.error('  ✗ ' + pub + ': ' + e.message); }
}
process.exit(bad ? 1 : 0);
