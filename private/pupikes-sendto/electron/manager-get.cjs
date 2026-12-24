// Version: 1.0252
'use strict';
// Бутонът „Изтегли Pupikes-Manager": тегли инсталатора от pupikes.app в папката „Изтегляния".
// Паролата я проверява сървърът (nginx, PUPIKES_MANAGER_DL_PASS от private/configs/.env) — тук не е записана.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const SITE = 'https://pupikes.app/', NAME = 'Pupikes-Manager-Setup.exe';

/** → { ok, file } или { error: 'pass' | 'net' | 'disk' } */
async function get(pass, dir, onProgress, fetchImpl = fetch) {
  let r, want = null;
  try {
    r = await fetchImpl(SITE + 'get/pupikes-manager', { cache: 'no-store', headers: { Authorization: 'Basic ' + Buffer.from('manager:' + pass).toString('base64') } });
    if (r.status === 401) return { error: 'pass' };
    if (!r.ok) return { error: 'net' };
    const u = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' });
    want = u.ok ? (((await u.json()).windows || {})['pupikes-manager'] || {}).setup || null : null;
  } catch { return { error: 'net' }; }
  const file = path.join(dir, NAME), part = file + '.part', h = crypto.createHash('sha256');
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
module.exports = { get, NAME };
