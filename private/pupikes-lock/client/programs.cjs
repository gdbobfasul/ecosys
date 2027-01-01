// Version: 1.0253
/* Кои програми Pupikes са инсталирани на този компютър, с версиите им, и обновяването им по команда от -admin.
   Няма списък с имена: брои се всяка програма, чието име в Windows започва с „Pupikes“; новата версия е по файла ѝ „<име>-Setup.exe“ в updates.json. */
'use strict';
const path = require('path'), { execFile, spawn } = require('child_process');
const SITE = 'https://pupikes.app/', EXE = /^Pupikes[\w-]{0,60}$/;
const ps = (script) => new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script], { windowsHide: true, timeout: 30000, maxBuffer: 4 << 20 }, (e, out) => (e ? no(e) : ok(out))));
const readWindows = () => ps("$u='Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; ConvertTo-Json -Compress @(Get-ItemProperty \"HKCU:\\$u\",\"HKLM:\\$u\",'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'Pupikes*' } | ForEach-Object { @{ n=[string]$_.DisplayName; v=[string]$_.DisplayVersion; d=[string]$_.InstallLocation; i=[string]$_.DisplayIcon } })").then((t) => JSON.parse(t.trim() || '[]'));
// Записите на Windows → [{ exe, v, dir }], по един на програма, по азбучен ред.
function parse(rows) {
  const out = new Map();
  for (const r of rows || []) {
    const m = /^(\S+)(?:\s+([\d.]+))?$/.exec(String(r.n || '').trim()); if (!m || !EXE.test(m[1])) continue;
    out.set(m[1], { exe: m[1], v: String(r.v || m[2] || ''), dir: r.d || path.win32.dirname(String(r.i || '').replace(/^"|"?(,-?\d+)?$/g, '')) });
  }
  return [...out.values()].sort((a, b) => a.exe.localeCompare(b.exe));
}
// Каже ли администраторът, тегли се всичко, и заключеното на сайта: паролата идва с подписаната му команда и се изтрива с края ѝ. Без негова команда домашният компютър я няма.
const NEW = { PupikesSendTo: 'Pupikes-SendTo' };      // сменено име: старата инсталация минава на новата
const running = (exe) => new Promise((ok) => execFile('tasklist.exe', ['/FI', `IMAGENAME eq ${exe}.exe`, '/FO', 'csv', '/NH'], { windowsHide: true }, (_e, out) => ok(String(out).toLowerCase().includes(`"${exe.toLowerCase()}.exe"`))));
const clean = () => { const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete env[k]; return env; };
const openExe = (exe) => new Promise((ok, no) => { const p = spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env: clean() }); p.once('error', no); p.once('spawn', () => { p.unref(); ok(); }); });
const silent = (file) => new Promise((ok, no) => { const p = spawn(file, ['/S', '--updated'], { stdio: 'ignore', cwd: path.dirname(file), env: clean() }); p.once('error', no); p.once('exit', (c) => (c ? no(new Error('инсталатор ' + c)) : ok())); });
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

/** self: { exe, version, update() } — самата клиентска програма: тя се сменя последна и чрез собствения си ъпдейт. */
module.exports = ({ self, dir, send, log = () => {}, read = readWindows, get = require('./get-learn.cjs'), fetchImpl = fetch, isRunning = running, open = openExe }) => {
  const list = async () => { const l = parse(await read()), me = l.find((x) => x.exe === self.exe); if (me) me.v = self.version; else l.push({ exe: self.exe, v: self.version, dir: '' }); return l; };
  const report = async () => { try { send({ type: 'programs', list: (await list()).map(({ exe, v }) => ({ exe, v })) }); } catch (e) { log('програми: ' + e.message); } };
  async function one(exe, site, auth, note) {
    const id = Object.keys(site).find((k) => site[k].setup && site[k].setup.file === (NEW[exe] || exe) + '-Setup.exe'); if (!id) throw new Error('няма я на сайта');
    const was = (await list()).find((x) => x.exe === exe); if (!was) throw new Error('не е инсталирана');
    if (!newer(site[id].version, was.v)) return 'OK: ' + exe + ' ' + was.v;
    if (exe === self.exe) { await self.update(); return 'OK: ' + exe + ' → ' + site[id].version; }
    const on = await isRunning(exe); await get({ dir, id, auth, run: silent, note });
    const l2 = await list(), now = l2.find((x) => x.exe === NEW[exe]) || l2.find((x) => x.exe === exe); if (!now || newer(site[id].version, now.v)) throw new Error('останала е ' + (now ? now.v : '—'));
    if (on && now.dir) await open(path.join(now.dir, now.exe + '.exe')).catch((e) => log(exe + ' не се пусна пак: ' + e.message));
    return 'OK: ' + exe + ' ' + now.v;
  }
  // „Пусни Pupikes програма“ от Команди: няма ли я тук, първо се слага от сайта. Клиентските програми не минават оттук.
  async function bring(exe, auth, note) {
    if (/^Pupikes-Club-/.test(exe)) return null; const r = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const site = (await r.json()).windows || {}, id = Object.keys(site).find((k) => site[k].setup && site[k].setup.file === exe + '-Setup.exe'); if (!id) throw new Error('няма я на сайта');
    log('слагам ' + exe); await get({ dir, id, auth, note }); await report(); return (await list()).find((x) => x.exe === exe);
  }
  /** Програмата, готова за работа: слага я, ако я няма, и я обновява, ако е по-стара от min. → { exe, v, dir } */
  async function ensure(exe, min, auth, note) {
    let p = (await list()).find((x) => x.exe === exe); if (p && newer(min, p.v)) p = null; if (!p) p = await bring(exe, auth, note);
    if (!p) throw new Error('не се инсталира'); if (newer(min, p.v)) throw new Error('на сайта е още ' + p.v + ', трябва ' + min); return p;
  }
  return {
    report, ensure,
    /** Командата „Пусни“ от -admin: отваря инсталирана програма на този екран. */
    async open(auth, job, note) {
      const out = []; let bad = 0;
      try { const all = await list(); for (const exe of (Array.isArray(job && job.apps) ? job.apps : []).filter((x) => EXE.test(x))) try {
        let p = all.find((x) => x.exe === exe); if (!p && job.bring) p = await bring(exe, auth, note); if (!p) throw new Error('не е инсталирана'); await open(exe === self.exe ? self.path || process.execPath : path.join(p.dir, exe + '.exe')); out.push('OK: ' + exe + ' ' + p.v);
      } catch (e) { bad++; out.push('ERROR: ' + exe + ': ' + e.message); } } catch (e) { return { code: 1, log: 'ERROR: ' + e.message }; }
      return { code: bad || !out.length ? 1 : 0, log: out.join('\n') };
    },
    /** Командата „Обнови“: грешка при една програма не спира другите. */
    async update(auth, job, note) {
      const apps = [...new Set((Array.isArray(job && job.apps) ? job.apps : []).filter((x) => EXE.test(x)))].sort((a, b) => (a === self.exe) - (b === self.exe)), out = []; let bad = 0, site;
      try { const r = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); site = (await r.json()).windows || {}; } catch (e) { return { code: 1, log: 'pupikes.app: ' + e.message }; }
      for (const exe of apps) { log('обновявам ' + exe); try { out.push(await one(exe, site, auth, note)); } catch (e) { bad++; out.push('ERROR: ' + exe + ': ' + e.message); } await report(); }
      return { code: bad || !apps.length ? 1 : 0, log: out.join('\n') };
    }
  };
};
Object.assign(module.exports, { parse, EXE, readWindows });
