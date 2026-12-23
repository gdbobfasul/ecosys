// Version: 1.0252
// Кои програми пуска Pupikes-Manager, как ги намира и как ги инсталира. Инсталаторът на всяка се тегли от
// pupikes.app (винаги последната версия), проверява се отпечатъкът му и се пуска тихо, за текущия потребител.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const SITE = 'https://pupikes.app/';
// id = ключът в updates.json; exe = името на програмата (и началото на името на portable файла)
const APPS = [
  { id: 'pupikes-lock', name: 'Pupikes-Club-Manager', exe: 'Pupikes-Club-Manager', icon: '🖥️' },
  { id: 'pupikes-learn', name: 'Pupikes-Learn', exe: 'Pupikes-Learn', icon: '🎓' },
  { id: 'pupikes-desk', name: 'Pupikes-Desk', exe: 'Pupikes-Desk', icon: '🖱️' },
  { id: 'pupikes-sendto', name: 'Pupikes-SendTo', exe: 'PupikesSendTo', icon: '📤' },
  { id: 'pupikes-authenticator', name: 'Pupikes-Authenticator', exe: 'Pupikes-Authenticator', icon: '🔐' },
  { id: 'pupikes-organizer', name: 'Pupikes-Organizer', exe: 'Pupikes-Organizer', icon: '🗂️' },
  { id: 'pupikes-chat', name: 'Pupikes-Chat', exe: 'Pupikes-Chat', icon: '💬' }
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

async function download(app, dir, onProgress, { fetchImpl = fetch, site = SITE } = {}) {
  const fail = (code) => Object.assign(new Error(code), { code });
  let r; try { r = await fetchImpl(site + 'updates.json?t=' + Date.now(), { cache: 'no-store' }); } catch { throw fail('offline'); }
  if (!r.ok) throw fail(r.status === 404 || r.status === 401 ? 'missing' : 'offline');   // списъкът още не е качен
  const f = (((await r.json()).windows || {})[app.id] || {}).setup;
  if (!f || !/^[\w.-]+\.exe$/.test(f.file) || !/^[0-9a-f]{64}$/i.test(f.sha256 || '')) throw fail('missing');
  fs.mkdirSync(dir, { recursive: true });
  const to = path.join(dir, app.exe + '-Setup.exe'), part = to + '.part';
  const hash = crypto.createHash('sha256'), fd = fs.openSync(part, 'w');
  try {
    const d = await fetchImpl(site + f.file, { cache: 'no-store' }); if (!d.ok) throw fail(d.status === 404 || d.status === 401 ? 'missing' : 'offline');
    const total = Number(f.size) || Number(d.headers.get('content-length')) || 0; let got = 0;
    for await (const c of d.body) { fs.writeSync(fd, c); hash.update(c); got += c.length; if (total) onProgress(Math.min(100, Math.floor(got * 100 / total))); }
  } catch (e) { fs.closeSync(fd); fs.rmSync(part, { force: true }); throw e.code && /^(missing|offline)$/.test(e.code) ? e : fail('offline'); }
  fs.closeSync(fd);
  if (hash.digest('hex') !== f.sha256.toLowerCase()) { fs.rmSync(part, { force: true }); throw fail('damaged'); }
  fs.renameSync(part, to);
  return to;
}

// Без променливите на portable обвивката на самия Manager: иначе пуснатата програма би решила, че тя е Manager.
function cleanEnv(env) {
  const e = Object.assign({}, env);
  for (const k of Object.keys(e)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete e[k];
  return e;
}
// Тиха инсталация; готово е, когато инсталаторът приключи И програмата се вижда в Windows.
async function install(app, dir, onProgress, o = {}) {
  const setup = await download(app, dir, onProgress, o);
  onProgress(100);
  try {
    await new Promise((ok, no) => { const p = spawn(setup, ['/S'], { stdio: 'ignore', cwd: dir, env: cleanEnv(process.env) }); p.once('error', no); p.once('exit', (c) => (c ? no(new Error('код ' + c)) : ok())); });
  } catch { throw Object.assign(new Error('install'), { code: 'install' }); } finally { try { fs.rmSync(setup, { force: true }); } catch {} }
  const exe = installedExe(await (o.registry || readRegistry)(), app);
  if (!exe) throw Object.assign(new Error('install'), { code: 'install' });
  return exe;
}
function launch(exe, args = []) {
  return new Promise((ok, no) => {
    const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: cleanEnv(process.env) });
    p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
  });
}
module.exports = { APPS, SITE, parseUninstall, installedExe, portableExe, locate, download, install, launch, cleanEnv };
