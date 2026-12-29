// Version: 1.0253
/* Снимките към уроците: един пакет за курс, тегли се веднъж от pupikes.app и остава на компютъра. Прекъснато теглене продължава от същото място.
   Пакетите прави deploy-scripts/lesson-pics.mjs. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SITE = 'https://pupikes.app/', SHA = /^[0-9a-f]{64}$/;
module.exports = ({ dir, site = SITE, fetchImpl = fetch, onChange = () => {} }) => {
  let list = {}, listAt = 0; const open = {}, going = {}, failed = {};
  const at = (k, sha) => path.join(dir, k + '-' + sha.slice(0, 12) + '.pack');
  const files = (k) => { try { return fs.readdirSync(dir).filter((f) => f.startsWith(k + '-') && f.slice(k.length + 1).match(/^[0-9a-f]{12}\.pack$/)); } catch { return []; } };
  function pack(k) {                                         // отваря пакета: чете се само описанието, снимките — една по една, когато потрябват
    if (open[k]) return open[k]; const f = files(k).map((x) => path.join(dir, x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]; if (!f) return null;
    try { const fd = fs.openSync(f, 'r'); try { const h = Buffer.alloc(12); fs.readSync(fd, h, 0, 12, 0); if (h.toString('latin1', 0, 8) !== 'PUPICS1\n') throw new Error('пакет'); const n = h.readUInt32LE(8), j = Buffer.alloc(n); fs.readSync(fd, j, 0, n, 12); return (open[k] = { f, base: 12 + n, head: JSON.parse(j.toString('utf8')) }); } finally { fs.closeSync(fd); } } catch { return null; }
  }
  const same = (k) => { const p = pack(k), l = list[k]; return !!p && (!l || p.f === at(k, l.sha256)); };
  async function look() {
    if (Date.now() - listAt < 600000) return; listAt = Date.now();
    try { const r = await fetchImpl(site + 'lesson-pics.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); list = Object.fromEntries(Object.entries(j).filter(([k, x]) => /^[a-z_]+$/.test(k) && x.file === 'lesson-pics-' + k + '.pack' && SHA.test(x.sha256) && x.size > 0)); onChange(); } catch { listAt = Date.now() - 540000; }
  }
  async function get(k) {
    if (k in going) return; going[k] = 0; delete failed[k]; onChange();
    try {
      listAt = Math.min(listAt, Date.now() - 600000); await look(); const l = list[k]; if (!l) throw new Error('няма ги на сайта'); if (same(k)) return;
      fs.mkdirSync(dir, { recursive: true }); const out = at(k, l.sha256), part = out + '.part'; for (const f of fs.readdirSync(dir)) if (f.startsWith(k + '-') && f.endsWith('.part') && path.join(dir, f) !== part) fs.rmSync(path.join(dir, f), { force: true });
      for (let n = 0; ; n++) try {
        let had = fs.existsSync(part) ? fs.statSync(part).size : 0; if (had > l.size) { fs.rmSync(part); had = 0; }
        if (had < l.size) {
          const stop = new AbortController(); let quiet; const tick = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 60000); }; tick();
          try {
            const r = await fetchImpl(site + l.file + '?v=' + l.sha256.slice(0, 12), { signal: stop.signal, headers: had ? { Range: 'bytes=' + had + '-' } : {} }); if (!r.ok) throw new Error('HTTP ' + r.status); if (had && r.status !== 206) { fs.rmSync(part); had = 0; }
            const fd = fs.openSync(part, had ? 'a' : 'w'); try { for await (const b of r.body) { tick(); had += b.length; if (had > l.size) throw new Error('размер'); fs.writeSync(fd, b); const p = Math.floor(100 * had / l.size); if (p !== going[k]) { going[k] = p; n = 0; onChange(); } } } finally { fs.closeSync(fd); }
          } finally { clearTimeout(quiet); }
          if (had !== l.size) throw new Error('прекъснато');
        }
        const h = crypto.createHash('sha256'); for await (const b of fs.createReadStream(part)) h.update(b); if (h.digest('hex') !== l.sha256) { fs.rmSync(part); throw new Error('sha256'); }
        break;
      } catch (e) { if (n >= 4) throw e; await new Promise((ok) => setTimeout(ok, 3000 * (n + 1))); }
      fs.renameSync(part, out); delete open[k]; for (const f of files(k)) if (path.join(dir, f) !== out) fs.rmSync(path.join(dir, f), { force: true });
    } catch (e) { failed[k] = e.message; } finally { delete going[k]; onChange(k); }
  }
  return {
    look, get,
    // За реда на курса: има ли какво да се тегли, колко е, докъде е стигнало
    state: (k) => ({ size: list[k] ? list[k].size : 0, have: same(k), going: k in going ? going[k] : null, failed: !!failed[k] }),
    pic(k, id) { const p = pack(k), x = p && Object.hasOwn(p.head, id) && p.head[id]; if (!x) return null; try { const fd = fs.openSync(p.f, 'r'); try { const b = Buffer.alloc(x[1]); fs.readSync(fd, b, 0, x[1], p.base + x[0]); return { src: 'data:image/webp;base64,' + b.toString('base64'), by: x[2], lic: x[3] }; } finally { fs.closeSync(fd); } } catch { return null; } }
  };
};
