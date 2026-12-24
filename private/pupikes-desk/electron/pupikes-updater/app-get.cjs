// Version: 1.0252
// „Изтегли Pupikes-Manager / Pupikes-Tools" в компютърните програми. Включва се от pupikes-updater.cjs: start({ offers: [...] }).
// Тегли инсталатора в „Изтегляния". Паролата я проверява сървърът (nginx, PUPIKES_MANAGER_DL_PASS от private/configs/.env);
// тук не е записана и не се помни — всяко теглене я пита отново.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const SITE = 'https://pupikes.app/';
const NAMES = { 'pupikes-manager': 'Pupikes-Manager', 'pupikes-tools': 'Pupikes-Tools' };

/** → { ok, file } или { error: 'pass' | 'none' | 'net' | 'disk' } */
async function get(id, pass, dir, onProgress, fetchImpl = fetch) {
  let r, want = null;
  try {
    r = await fetchImpl(SITE + 'get/' + id, { cache: 'no-store', headers: { Authorization: 'Basic ' + Buffer.from('manager:' + pass).toString('base64') } });
    if (r.status === 401) return { error: 'pass' };
    if (r.status === 404) return { error: 'none' };
    if (!r.ok) return { error: 'net' };
    const u = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' });
    want = u.ok ? (((await u.json()).windows || {})[id] || {}).setup || null : null;
  } catch { return { error: 'net' }; }
  const file = path.join(dir, NAMES[id] + '-Setup.exe'), part = file + '.part', h = crypto.createHash('sha256');
  const size = Number(r.headers.get('content-length')) || (want && want.size) || 0;
  let fd, done = 0, last = -1;
  try { fd = fs.openSync(part, 'w'); } catch { return { error: 'disk' }; }
  const fail = (error) => { try { fs.closeSync(fd); } catch {} try { fs.rmSync(part, { force: true }); } catch {} return { error }; };
  const it = r.body[Symbol.asyncIterator]();
  for (;;) {
    let c; try { c = await it.next(); } catch { return fail('net'); }
    if (c.done) break;
    try { fs.writeSync(fd, c.value); } catch { return fail('disk'); }
    h.update(c.value); done += c.value.length;
    const p = size ? Math.min(100, Math.floor(done * 100 / size)) : 0;
    if (p !== last) { last = p; onProgress(p); }
  }
  if (!done || (size && done !== size) || (want && h.digest('hex') !== want.sha256)) return fail('net');   // прекъснат или повреден файл
  try { fs.closeSync(fd); fs.rmSync(file, { force: true }); fs.renameSync(part, file); } catch { return fail('disk'); }
  return { ok: true, file };
}

const installed = (id) => { const f = path.join(process.env.LOCALAPPDATA || '', 'Programs', id, NAMES[id] + '.exe'); return fs.existsSync(f) ? f : null; };
// Без променливите на portable обвивката: иначе пуснатата програма би решила, че тя е нашата.
function cleanEnv() { const e = Object.assign({}, process.env); for (const k of Object.keys(e)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete e[k]; return e; }

let busy = false;
function attach(E, offers) {
  const ready = {};
  E.ipcMain.handle('pupikes-get', async (e, cmd, id, pass) => {
    if (cmd === 'offers') return offers.map((x) => ({ id: x, have: !!installed(x), ready: !!ready[x] }));
    if (!offers.includes(id)) return { error: 'net' };
    if (cmd === 'open') { const f = installed(id); if (f) spawn(f, [], { detached: true, stdio: 'ignore', cwd: path.dirname(f), env: cleanEnv() }).unref(); return { ok: !!f }; }
    if (cmd === 'install') {                               // само току-що изтегленият файл
      if (!ready[id] || !fs.existsSync(ready[id])) { delete ready[id]; return { ok: false, gone: true }; }
      return new Promise((ok) => {
        const p = spawn(ready[id], [], { stdio: 'ignore', env: cleanEnv() });
        p.once('error', () => ok({ ok: false }));
        p.once('exit', () => { const h = !!installed(id); ok({ ok: h, have: h }); });
      });
    }
    if (cmd !== 'get' || busy) return { error: 'net' };
    busy = true;
    try {
      const r = await get(id, pass, E.app.getPath('downloads'), (p) => { if (!e.sender.isDestroyed()) e.sender.send('pupikes-get-progress', p); });
      if (r.ok) ready[id] = r.file;
      return r.ok ? { ok: true } : r;
    } catch { return { error: 'net' }; } finally { busy = false; }
  });
  E.session.defaultSession.setPreloads([...E.session.defaultSession.getPreloads(), path.join(__dirname, 'app-get-preload.cjs')]);
  const ui = fs.readFileSync(path.join(__dirname, 'app-get-ui.js'), 'utf8');
  const hook = (w) => w.webContents.on('did-finish-load', () => { w.webContents.executeJavaScript(ui + ';0').catch(() => {}); });
  E.BrowserWindow.getAllWindows().forEach(hook);
  E.app.on('browser-window-created', (_e, w) => hook(w));
}
module.exports = { attach, get, installed, isBusy: () => busy };
