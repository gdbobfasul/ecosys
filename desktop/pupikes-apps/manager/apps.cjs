// Version: 1.0253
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
  { id: 'pupikes-sendto', name: 'Pupikes-SendTo', exe: 'Pupikes-SendTo', was: 'PupikesSendTo', icon: '📤' },
  { id: 'pupikes-authenticator', name: 'Pupikes-Authenticator', exe: 'Pupikes-Authenticator', icon: '🔐' },
  { id: 'pupikes-organizer', name: 'Pupikes-Organizer', exe: 'Pupikes-Organizer', icon: '🗂️' },
  { id: 'pupikes-chat', name: 'Pupikes-Chat', exe: 'Pupikes-Chat', icon: '💬' },
  { id: 'pupikes-ai', name: 'Pupikes-AI', exe: 'Pupikes-AI', icon: '🤖' },
  { id: 'pupikes-accounting', name: 'Pupikes-Accounting', exe: 'Pupikes-Accounting', icon: '📊', admin: true }   // admin: само на компютъра с Pupikes-Club-Manager-admin, там са данните
];

const isFile = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

// Изход на „reg query … /s" → [{ name, dir, icon }]
function parseUninstall(text) {
  const out = []; let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { cur = {}; out.push(cur); continue; }
    const m = /^\s+(DisplayName|DisplayVersion|InstallLocation|DisplayIcon|UninstallString)\s+REG_\w+\s+(.*)$/.exec(line);
    if (m && cur) cur[m[1]] = m[2].trim();
  }
  return out.filter((x) => x.DisplayName);
}
const byAny = (app, f) => f(app) || (app.was ? f({ ...app, exe: app.was }) : null);      // was: предишното име на програмата
const installedExe = (list, app) => (installedApp(list, app) || {}).exe || null;
const installedApp = (list, app) => byAny(app, (a) => installedOne(list, a));
function installedOne(list, app) {
  const re = new RegExp('^' + app.exe + '(\\s+[\\d.]+)?$', 'i');
  for (const e of list) {
    if (!re.test(e.DisplayName)) continue;
    const dirs = [e.InstallLocation, path.dirname(String(e.DisplayIcon || '').replace(/^"|"?(,-?\d+)?$/g, '')), path.dirname((/^"([^"]+)"/.exec(e.UninstallString || '') || [])[1] || '')];
    for (const d of dirs) if (d && d !== '.' && isFile(path.join(d, app.exe + '.exe'))) return { exe: path.join(d, app.exe + '.exe'), version: e.DisplayVersion || '' };
  }
  return null;
}
// Версията, записана в самия файл (инсталатор или portable), напр. 1.0.13; няма ли я → ''.
function fileVersion(file) {
  let h; try {
    h = fs.openSync(file, 'r'); const b = Buffer.alloc(Math.min(fs.fstatSync(h).size, 2 << 20)); fs.readSync(h, b, 0, b.length, 0);
    const i = b.indexOf(Buffer.from([0xBD, 0x04, 0xEF, 0xFE])); if (i < 0 || i + 20 > b.length) return '';
    return [b.readUInt16LE(i + 10), b.readUInt16LE(i + 8), b.readUInt16LE(i + 14)].join('.');
  } catch { return ''; } finally { if (h !== undefined) try { fs.closeSync(h); } catch {} }
}
function readRegistry() {
  const keys = ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'];
  return Promise.all(keys.map((k) => new Promise((ok) => execFile('reg.exe', ['query', k, '/s'], { windowsHide: true, maxBuffer: 32 << 20 }, (_e, out) => ok(parseUninstall(out)))))).then((a) => a.flat());
}
const portableExe = (dirs, app) => byAny(app, (a) => portableOne(dirs, a));
function portableOne(dirs, app) {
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
  for (const a of APPS) { const i = installedApp(reg, a); out[a.id] = { installed: !!i, version: i ? i.version : '', exe: (i && i.exe) || (isFile(memo[a.id]) ? memo[a.id] : null) || portableExe(dirs, a) }; }
  return out;
}


// Какво пише на бутона: инсталираната версия; няма ли → на portable файла; няма ли и него → на тази, която ще се сложи.
const versions = (found, bundle) => Object.fromEntries(APPS.map((a) => { const f = found[a.id]; return [a.id, f.version || (f.exe && !f.installed && fileVersion(f.exe)) || (f.exe ? '' : fileVersion(path.join(bundle, a.exe + '.exe')))]; }));

// Коя от другите програми „по избор“ вече е на компютъра: в залата е office, вкъщи е home, двете заедно не се слагат.
// Програмите за този компютър; data = %APPDATA%. access.json го прави само програмата на администратора.
const here = (data) => APPS.filter((a) => !a.admin || isFile(path.join(data, 'Pupikes-Lock', 'access.json')));

const rival = (app, found) => (app.pick && !found[app.id].exe && APPS.find((a) => a.pick && a.id !== app.id && found[a.id].exe)) || null;

// Без променливите на portable обвивката на самия Manager: иначе пуснатата програма би решила, че тя е Manager.
function cleanEnv(env) {
  const e = Object.assign({}, env);
  for (const k of Object.keys(e)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete e[k];
  return e;
}
// Тиха инсталация от чантата; готово е, когато инсталаторът приключи И програмата се вижда в Windows.
// Не стане ли, грешката казва защо: why = missing | blocked | exit | unseen, detail = кодът от Windows или от инсталатора.
const fail = (why, detail) => Object.assign(new Error(why + ' ' + detail), { code: 'install', why, detail: String(detail) });
async function once(app, bundle, reg, args) {
  const file = path.join(bundle, app.exe + '.exe');
  if (!isFile(file)) throw fail('missing', app.exe + '.exe');
  await new Promise((ok, no) => { const bad = (e) => no(fail('blocked', e.code || e.message)); let p; try { p = spawn(file, args, { stdio: 'ignore', cwd: bundle, env: cleanEnv(process.env) }); } catch (e) { return bad(e); }   // отказ от Windows идва и направо, и като събитие
    p.once('error', bad); p.once('exit', (c, sig) => (c === 0 ? ok() : no(fail('exit', c === null ? sig : c)))); });
  const exe = installedExe(await reg(), app);
  if (!exe) throw fail('unseen', 0);
  return exe;
}
// Антивирусът понякога държи току-що записан файл: до tries опита. Липсващ файл не се чака.
async function install(app, bundle, { tries = 3, pause = 2000, reg = readRegistry, onTry = () => {}, args = ['/S'] } = {}) {
  for (let n = 1; ; n++) {
    onTry(n);
    try { return await once(app, bundle, reg, args); }
    catch (e) { e.tries = n; if (e.why === 'missing' || n >= tries) throw e; await new Promise((ok) => setTimeout(ok, pause)); }
  }
}
function launch(exe, args = []) {
  return new Promise((ok, no) => {
    const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: cleanEnv(process.env) });
    p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
  });
}
module.exports = { APPS, parseUninstall, installedExe, installedApp, fileVersion, versions, portableExe, locate, install, launch, cleanEnv, rival, here };
