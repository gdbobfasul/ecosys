// Version: 1.0253
/* Файлове от и към администратора (само в залата). put: записва изпратеното в избраната папка; take: връща файл или папка.
   Идва като подписана команда; самите файлове минават направо между двата компютъра (shared/link, както в Pupikes-SendTo). */
'use strict';
const fs = require('fs'), BOX = require('../shared/box.cjs'), N = require('../shared/file-names.cjs'), SHA = /^[0-9a-f]{64}$/, CODE = /^[0-9a-f]{48}$/;
const meter = (note) => { const t0 = Date.now(); let t = 0; return (a, b) => { if (Date.now() - t < 2000) return; t = Date.now(); const mb = (x) => Math.round(x / 1048576), sec = (t - t0) / 1000; note(`DOWNLOAD ${mb(a)} ${mb(b)} ${Math.floor(100 * a / Math.max(1, b))} ${a && sec ? Math.round((b - a) / (a / sec)) : 0}`); }; };
module.exports = ({ link = require('../shared/link/index.cjs'), env = process.env, url } = {}) => async (_auth, job, note = () => {}) => {
  const f = (job && job.files) || {}; try {
    const at = N.place(f.path, env); if (!at || !CODE.test(f.code)) throw new Error('непозната команда');
    if (f.do === 'put') {
      if (!SHA.test(f.sha)) throw new Error('непозната команда'); const files = await BOX.unpack(await link.guest({ code: f.code, sha: f.sha, note: meter(note), url }), { count: N.COUNT });
      fs.mkdirSync(at, { recursive: true }); BOX.write(at, files); return { code: 0, log: `OK: ${files.length} → ${at}` };
    }
    if (f.do === 'take') {
      if (!fs.existsSync(at)) throw new Error('няма такъв файл или папка: ' + at); const files = N.gather([at]); if (!files.length) throw new Error('папката е празна: ' + at);
      await link.guest({ code: f.code, data: await BOX.pack(files), note: meter(note), url }); return { code: 0, log: `OK: ${files.length} ← ${at}` };
    }
    throw new Error('непозната команда');
  } catch (e) { return { code: 1, log: 'ERROR: ' + e.message }; }
};
