// Version: 1.0252
/* Офис компютърът пази шифрованите копия на администратора. Не може да ги прочете; само ги записва и ги връща при поискване. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const NAME = /^\d{4}-\d\d-\d\d(-\d+)?$/, MAX = 60 * 1024 * 1024, KEEP = 30;
module.exports = function store(dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Pupikes-Club-Backup')) {
  const file = (n) => path.join(dir, n + '.pkb'), list = () => { try { return fs.readdirSync(dir).filter((f) => f.endsWith('.pkb')).map((f) => f.slice(0, -4)).filter((n) => NAME.test(n)).sort().reverse(); } catch { return []; } };
  return function onMsg(m) {
    const a = { type: 'backup-reply', id: m.id };
    try {
      if (m.type === 'backup-list') return { ...a, list: list() };
      if (!NAME.test(m.name)) return a;
      if (m.type === 'backup-get') return { ...a, data: fs.readFileSync(file(m.name)).toString('base64') };
      const b = Buffer.from(String(m.data || ''), 'base64'); if (!b.length || b.length > MAX || b.subarray(0, 4).toString() !== 'PKB1') return a;
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(m.name) + '.tmp', b); fs.renameSync(file(m.name) + '.tmp', file(m.name));
      for (const n of list().slice(KEEP)) fs.rmSync(file(n), { force: true });
      return { ...a, sha: crypto.createHash('sha256').update(fs.readFileSync(file(m.name))).digest('hex') };
    } catch (e) { return { ...a, error: String(e.code || e.message) }; }
  };
};
