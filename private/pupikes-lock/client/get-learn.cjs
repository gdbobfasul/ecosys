// Version: 1.0252
/* Тегли програма от pupikes.app (по подразбиране Pupikes-Install-n-Learn), проверява я и я инсталира тихо. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const SITE = 'https://pupikes.app/', ID = 'pupikes-install-n-learn';
// Инсталатор, който чака някой да натисне „ОК“, спираше всички следващи команди на компютъра: след 8 минути се затваря с децата му. Останал от предишен опит — веднага.
const kill = (args) => new Promise((ok) => { const p = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/F', '/T', ...args], { stdio: 'ignore', windowsHide: true }); p.once('error', () => ok()); p.once('exit', () => ok()); });
const setup = (exe, limit = 480000, args = ['/S']) => new Promise((ok, no) => {
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete env[k];
  const p = spawn(exe, args, { stdio: 'ignore', cwd: path.dirname(exe), env }); let late = false; const t = setTimeout(() => { late = true; kill(['/PID', String(p.pid)]); }, limit);
  p.once('error', (e) => { clearTimeout(t); no(e); }); p.once('exit', (c) => { clearTimeout(t); if (late) no(new Error('инсталаторът спря да отговаря (TIMEOUT)')); else if (c) no(new Error('инсталатор ' + c)); else ok(); });
});
// Докъде е стигнало, на всеки 2 сек.: „DOWNLOAD 66 78 84 45“ = свалени MB, всичко MB, процент, оставащи секунди; после „INSTALL“. Текста на езика го прави -admin.
const meter = (total, note, now = Date.now) => { const t0 = now(); let last = 0; return (size) => { const t = now(); if (t - last < 2000) return; last = t; const mb = (x) => Math.round(x / 1048576), left = size && t > t0 ? Math.round((total - size) / (size / (t - t0)) / 1000) : 0; note(`DOWNLOAD ${mb(size)} ${mb(total)} ${Math.floor(100 * size / total)} ${left}`); }; };
// Току-що сваленият файл понякога е зает за няколко секунди (антивирусът го преглежда): опитва се пак, вместо да се откаже.
const patient = async (go, pause = 3000) => { for (let i = 0; ; i++) try { return await go(); } catch (e) { if (i >= 9 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; await new Promise((r) => setTimeout(r, pause)); } };
// Една програма се тегли само веднъж в даден момент: командата „Обнови“ и самата програма на клуба теглеха заедно в един и същ файл и първата изтриваше файла на втората (ENOENT).
const going = new Map();
module.exports = function getLearn(o) {
  const key = path.join(o.dir, o.id || ID), was = going.get(key); if (was) { if (o.note) was.notes.push(o.note); return was.done; }
  const me = { notes: o.note ? [o.note] : [] }; going.set(key, me);
  return (me.done = one({ ...o, note: (x) => { for (const n of me.notes) n(x); } }).finally(() => going.delete(key)));
};
async function one({ dir, id = ID, auth = '', fetchImpl = fetch, run = setup, note = () => {} }) {
  const r = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const f = (((await r.json()).windows || {})[id] || {}).setup; if (!f || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/.test(f.file) || !/^[0-9a-f]{64}$/.test(f.sha256)) throw new Error('няма я на сайта');
  const out = path.join(dir, id === ID ? 'learn-setup.exe' : id + '-setup.exe'), part = out + '.part', h = crypto.createHash('sha256'); let size = 0; if (run.real) await kill(['/IM', path.basename(out)]);
  try {
    const d = await fetchImpl(SITE + f.file + '?v=' + f.sha256.slice(0, 12), { cache: 'no-store', headers: auth ? { Authorization: 'Basic ' + auth } : {} }); if (!d.ok) throw new Error('HTTP ' + d.status);
    const fd = fs.openSync(part, 'w'), step = meter(f.size, note); step(0);
    try { for await (const b of d.body) { size += b.length; if (size > f.size) throw new Error('размер'); fs.writeSync(fd, b); h.update(b); step(size); } } finally { fs.closeSync(fd); }
    if (h.digest('hex') !== f.sha256) throw new Error('sha256');
    fs.renameSync(part, out); note('INSTALL'); await patient(() => run(out));
  } finally { for (const x of [part, out]) try { fs.rmSync(x, { force: true }); } catch {} }
}
setup.real = true; module.exports.setup = setup; module.exports.meter = meter; module.exports.patient = patient;
