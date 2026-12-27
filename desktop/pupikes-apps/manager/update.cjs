// Version: 1.0253
// Бутончето ⟳ до всяка инсталирана програма: проверява на pupikes.app, а тегли и инсталира чак с „Обнови сега“.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFile } = require('child_process');
const SITE = 'https://pupikes.app/';

const running = (exe) => new Promise((ok) => execFile('tasklist.exe', ['/FI', `IMAGENAME eq ${exe}.exe`, '/FO', 'csv', '/NH'], { windowsHide: true }, (_e, out) => ok(String(out).toLowerCase().includes(`"${exe.toLowerCase()}.exe"`))));

/** o: apps (apps.cjs), find() → намерените програми, dir — къде се тегли, auth() → заглавка за сайта, onState(id, състояние) */
module.exports = ({ apps: A, find, dir, auth = () => '', onState, newer, get = fetch, isRunning = running, install = A.install }) => {
  const st = {}, entry = {};
  const set = (id, o) => { st[id] = Object.assign(st[id] || { status: 'idle', progress: 0, latest: '', version: '' }, o); onState(id, st[id]); };
  const busy = (id) => /^(checking|downloading|installing)$/.test((st[id] || {}).status);
  async function check(a) {
    if (busy(a.id)) return;
    set(a.id, { status: 'checking', progress: 0 });
    try {
      const have = (await find())[a.id].version, r = await get(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const e = ((await r.json()).windows || {})[a.id], f = e && e.setup;
      if (f && newer(e.version, have)) { entry[a.id] = f; set(a.id, { status: 'ready', latest: e.version, version: have }); } else { delete entry[a.id]; set(a.id, { status: 'latest', version: have }); }
    } catch { set(a.id, { status: 'error' }); }
  }
  async function download(a, f) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/.test(f.file)) throw new Error('име');
    fs.mkdirSync(dir, { recursive: true });
    const key = auth(), r = await get(SITE + f.file + '?v=' + f.sha256.slice(0, 12), { cache: 'no-store', headers: key ? { Authorization: key } : {} });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const out = path.join(dir, a.exe + '.exe'), part = out + '.part', h = crypto.createHash('sha256'), fd = fs.openSync(part, 'w'); let done = 0, last = -1;
    try {
      for await (const c of r.body) { fs.writeSync(fd, c); h.update(c); done += c.length; if (done > f.size) throw new Error('размер'); const p = Math.floor(done * 100 / f.size); if (p !== last) set(a.id, { progress: last = p }); }
    } finally { fs.closeSync(fd); }
    if (h.digest('hex') !== f.sha256) throw new Error('sha256');
    fs.rmSync(out, { force: true }); fs.renameSync(part, out);
  }
  /** Работела ли е програмата, след обновяването пак се пуска. → true, ако е обновена */
  async function update(a) {
    const f = entry[a.id]; if (busy(a.id) || !f) return false;
    set(a.id, { status: 'downloading', progress: 0 });
    try {
      await download(a, f); set(a.id, { status: 'installing' });
      const was = await isRunning(a.exe), exe = await install(a, dir, { args: ['/S', '--updated'] });
      if (was) await A.launch(exe);
      const v = (await find())[a.id].version; if (newer(st[a.id].latest, v)) throw new Error('останала е ' + v);
      delete entry[a.id]; set(a.id, { status: 'latest', version: v }); return true;
    } catch { set(a.id, { status: 'error' }); return false; }
    finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
  }
  return { check, update, busy, state: (id) => st[id] || null };
};
