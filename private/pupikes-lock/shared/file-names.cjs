// Version: 1.0253
/* Пътища и имена при прехвърляне на файлове между -admin и компютър в залата. */
'use strict';
const fs = require('fs'), path = require('path'), BOX = require('./box.cjs'), MAX = 300 * 1048576, COUNT = 5000;
/** Пълен път на диск: D:\Папка или %USERPROFILE%\Desktop. Връща '' за всичко друго (мрежов път, „..“, само име). */
const place = (p, env = null) => {
  let s = String(p || '').trim().replace(/^"(.*)"$/, '$1').replace(/\//g, '\\'); if (env) s = s.replace(/%(\w+)%/g, (_m, k) => env[k] || env[k.toUpperCase()] || '%'); else if (/^%[A-Za-z]\w*%(\\|$)/.test(s)) s = s.replace(/^%\w+%/, 'C:\\x');
  if (!/^[A-Za-z]:\\/.test(s) || s.length > 200 || s.split('\\').includes('..') || /[<>:"|?*%\x00-\x1f]/.test(s.slice(2))) return ''; return path.win32.normalize(s);
};
const part = (x) => { const s = x.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_@+.,()&'!# -]/gu, '_').replace(/^ +/, '').replace(/[. ]+$/, '') || '_'; return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s; };
/** Файл или цяла папка като [{ name, data }]. Непозволен знак в името става „_“. */
function gather(list, max = MAX) {
  const out = [], used = new Set(); let sum = 0;
  const add = (f, name) => {
    sum += fs.statSync(f).size; if (sum > max) throw new Error('TOO BIG'); if (out.length >= COUNT) throw new Error('TOO MANY FILES');
    let n = name; for (let i = 2; used.has(n.toLowerCase()); i++) n = name.replace(/(\.[^./]*)?$/, (e) => `-${i}${e}`); used.add(n.toLowerCase()); if (!BOX.okName(n)) throw new Error('NAME TOO LONG: ' + n.slice(0, 80)); out.push({ name: n, data: fs.readFileSync(f) });
  };
  const walk = (d, pre) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name), n = pre + part(e.name); if (e.isDirectory()) walk(f, n + '/'); else if (e.isFile()) add(f, n); } };
  for (const f of list) { const s = fs.statSync(f), n = part(path.basename(f) || f[0]); if (s.isDirectory()) walk(f, n + '/'); else add(f, n); } return out;
}
module.exports = { place, gather, MAX, COUNT };
