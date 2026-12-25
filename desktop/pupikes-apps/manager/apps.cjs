// Version: 1.0252
// Кои програми пуска Pupikes-Manager и как ги намира. Инсталаторите им са вътре в него (resources/bundle,
// прави ги bundle.cjs) — нищо не се тегли.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

// exe = името на програмата (и началото на името на portable файла)
const APPS = [
  { id: 'pupikes-club-client-office', name: 'Pupikes-Club-Client-office', exe: 'Pupikes-Club-Client-office', icon: '🖥️', pick: true },   // програмата на администратора нарочно я няма тук
  { id: 'pupikes-club-client-home', name: 'Pupikes-Club-Client-home', exe: 'Pupikes-Club-Client-home', icon: '🏠', pick: true },   // pick: слага се само с натискане на бутона, и то едната от двете
  { id: 'pupikes-install-n-learn', name: 'Pupikes-Install-n-Learn', exe: 'Pupikes-Install-n-Learn', icon: '🎓' },
  { id: 'pupikes-desk', name: 'Pupikes-Desk', exe: 'Pupikes-Desk', icon: '🖱️' },
  { id: 'pupikes-sendto', name: 'Pupikes-SendTo', exe: 'PupikesSendTo', icon: '📤' },
  { id: 'pupikes-authenticator', name: 'Pupikes-Authenticator', exe: 'Pupikes-Authenticator', icon: '🔐' },
  { id: 'pupikes-organizer', name: 'Pupikes-Organizer', exe: 'Pupikes-Organizer', icon: '🗂️' },
  { id: 'pupikes-chat', name: 'Pupikes-Chat', exe: 'Pupikes-Chat', icon: '💬' },
  { id: 'pupikes-ai', name: 'Pupikes-AI', exe: 'Pupikes-AI', icon: '🤖' }
];

const isFile = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

// Изход на „reg query … /s" → [{ name, dir, icon }]
function parseUninstall(text) {
  const out = []; let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { cur = {}; out.push(cur); continue; }
    const m = /^\s+(DisplayName|InstallLocation|DisplayIcon|UninstallString)\s+REG_\w+\s+(.*)$/.exec(line);
    if (m && cur) cur[m[1]] = m[2].trim();
  }
  return out.filter((x) => x.DisplayName);
}
function installedExe(list, app) {
  const re = new RegExp('^' + app.exe + '(\\s+[\\d.]+)?$', 'i');
  for (const e of list) {
    if (!re.test(e.DisplayName)) continue;
    const dirs = [e.InstallLocation, path.dirname(String(e.DisplayIcon || '').replace(/^"|"?(,-?\d+)?$/g, '')), path.dirname((/^"([^"]+)"/.exec(e.UninstallString || '') || [])[1] || '')];
    for (const d of dirs) if (d && d !== '.' && isFile(path.join(d, app.exe + '.exe'))) return path.join(d, app.exe + '.exe');
  }
  return null;
}
function readRegistry() {
  const keys = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'];
  return Promise.all(keys.map((k) => new Promise((ok) => execFile('reg.exe', ['query', k, '/s'], { windowsHide: true, maxBuffer: 32 << 20 }, (_e, out) => ok(parseUninstall(out)))))).then((a) => a.flat());
}
function portableExe(dirs, app) {
  const re = new RegExp('^' + app.exe + '(?:-(\\d+(?:\\.\\d+)*))?-portable(?: ?\\(\\d+\\))?\\.exe$', 'i');
  const found = [];
  dirs.forEach((d, order) => {
    let names = []; try { names = fs.readdirSync(d); } catch {}
    for (const f of names) { const m = re.exec(f); if (m && isFile(path.join(d, f))) found.push({ p: path.join(d, f), v: m[1] || '', order }); }
  });
  // папката на Manager е първа: там файлът сам се обновява; иначе — най-новата версия по име
  found.sort((a, b) => a.order - b.order || newer(b.v, a.v));
  return found.length ? found[0].p : null;
}

// dirs: къде да търси portable; memo: { id: път } → { id: { exe, installed } }
async function locate({ dirs, memo }) {
  const reg = await readRegistry();
  const out = {};
  for (const a of APPS) { const i = installedExe(reg, a); out[a.id] = { installed: !!i, exe: i || (isFile(memo[a.id]) ? memo[a.id] : null) || portableExe(dirs, a) }; }
  return out;
}


// Коя от другите програми „по избор“ вече е на компютъра: в залата е office, вкъщи е home, двете заедно не се слагат.
const rival = (app, found) => (app.pick && !found[app.id].exe && APPS.find((a) => a.pick && a.id !== app.id && found[a.id].exe)) || null;

// Без променливите на portable обвивката на самия Manager: иначе пуснатата програма би решила, че тя е Manager.
function cleanEnv(env) {
  const e = Object.assign({}, env);
  for (const k of Object.keys(e)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete e[k];
  return e;
}
// Тиха инсталация от чантата; готово е, когато инсталаторът приключи И програмата се вижда в Windows.
async function install(app, bundle) {
  const fail = Object.assign(new Error('install'), { code: 'install' });
  await new Promise((ok, no) => { const p = spawn(path.join(bundle, app.exe + '.exe'), ['/S'], { stdio: 'ignore', cwd: bundle, env: cleanEnv(process.env) }); p.once('error', () => no(fail)); p.once('exit', (c) => (c ? no(fail) : ok())); });
  const exe = installedExe(await readRegistry(), app);
  if (!exe) throw fail;
  return exe;
}
function launch(exe, args = []) {
  return new Promise((ok, no) => {
    const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: cleanEnv(process.env) });
    p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
  });
}
module.exports = { APPS, parseUninstall, installedExe, portableExe, locate, install, launch, cleanEnv, rival };
