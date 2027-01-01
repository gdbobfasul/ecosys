// Version: 1.0253
/* Много файлове в един, за да минат наведнъж между два компютъра. Имената се проверяват и при получаване: нищо не излиза извън избраната папка. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), { promisify } = require('util');
const NAME = /^[\p{L}\p{M}\p{N}_@+.,()&'!# -]+(\/[\p{L}\p{M}\p{N}_@+.,()&'!# -]+)*$/u, okName = (n) => n.length < 240 && NAME.test(n) && !n.split('/').some((x) => /^\.+$/.test(x) || /[. ]$/.test(x) || /^ /.test(x) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/** files: [{ name: 'a/b.txt', data: Buffer }] */
async function pack(files) {
  const bad = files.find((f) => !okName(f.name)); if (bad) throw new Error('име: ' + bad.name);
  const head = Buffer.from(JSON.stringify(files.map((f) => [f.name, f.data.length])) + '\n'); return promisify(zlib.gzip)(Buffer.concat([head, ...files.map((f) => f.data)]), { level: 6 });
}
/** allow: кои имена се приемат; max: колко байта най-много след разопаковане. Една грешка в кутията я отказва цялата. */
async function unpack(buf, { allow = () => true, max = 600e6, count = 20000 } = {}) {
  const all = await promisify(zlib.gunzip)(buf, { maxOutputLength: max }), at = all.indexOf(10); if (at < 0) throw new Error('кутията е повредена');
  const list = JSON.parse(all.subarray(0, at).toString('utf8')), out = []; let p = at + 1; if (!Array.isArray(list) || list.length > count) throw new Error('кутията е повредена');
  for (const [name, len] of list) { if (typeof name !== 'string' || !okName(name) || !allow(name) || !Number.isInteger(len) || len < 0 || p + len > all.length) throw new Error('непозволен файл: ' + String(name).slice(0, 80)); out.push({ name, data: all.subarray(p, p += len) }); }
  return out;
}
const write = (dir, files) => { for (const f of files) { const to = path.join(dir, f.name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, f.data); } };
/** Всички файлове под dir, с имена от prefix нататък. */
const read = (dir, prefix = '', keep = () => true) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []).flatMap((e) => { const n = prefix ? prefix + '/' + e.name : e.name, f = path.join(dir, e.name); return e.isDirectory() ? read(f, n, keep) : e.isFile() && keep(n) ? [{ name: n, data: fs.readFileSync(f) }] : []; });
module.exports = { pack, unpack, write, read, sha, okName };
