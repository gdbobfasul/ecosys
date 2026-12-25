// Version: 1.0252
/* Домашната (или офис) програма е сложена сама, без Pupikes-Manager: Pupikes-Install-n-Learn се тегли от pupikes.app, проверява се и се инсталира тихо. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const SITE = 'https://pupikes.app/', ID = 'pupikes-install-n-learn';
const setup = (exe) => new Promise((ok, no) => {
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete env[k];
  const p = spawn(exe, ['/S'], { stdio: 'ignore', cwd: path.dirname(exe), env }); p.once('error', no); p.once('exit', (c) => (c ? no(new Error('инсталатор ' + c)) : ok()));
});
module.exports = async function getLearn({ dir, auth = '', fetchImpl = fetch, run = setup }) {
  const r = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const f = (((await r.json()).windows || {})[ID] || {}).setup; if (!f || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/.test(f.file) || !/^[0-9a-f]{64}$/.test(f.sha256)) throw new Error('няма я на сайта');
  const out = path.join(dir, 'learn-setup.exe'), part = out + '.part', h = crypto.createHash('sha256'); let size = 0;
  try {
    const d = await fetchImpl(SITE + f.file + '?v=' + f.sha256.slice(0, 12), { cache: 'no-store', headers: auth ? { Authorization: 'Basic ' + auth } : {} }); if (!d.ok) throw new Error('HTTP ' + d.status);
    const fd = fs.openSync(part, 'w');
    try { for await (const b of d.body) { size += b.length; if (size > f.size) throw new Error('размер'); fs.writeSync(fd, b); h.update(b); } } finally { fs.closeSync(fd); }
    if (h.digest('hex') !== f.sha256) throw new Error('sha256');
    fs.renameSync(part, out); await run(out);
  } finally { for (const x of [part, out]) try { fs.rmSync(x, { force: true }); } catch {} }
};
