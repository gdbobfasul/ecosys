// Version: 1.0252
// Паролите на клуба стоят само в private/configs/.env. Чете и сменя отделни редове, без да пипа останалите.
'use strict';
const fs = require('fs');
const line = (t, k) => t.match(new RegExp('^' + k + '=(.*)$', 'm'));
const clean = (v) => { v = v.replace(/\r$/, '').trim(); return /^(["']).*\1$/.test(v) ? v.slice(1, -1) : v; };
function read(file, key) { try { const m = line(fs.readFileSync(file, 'utf8'), key); return m ? clean(m[1]) : ''; } catch { return ''; } }
function write(file, values) {
  let t = fs.readFileSync(file, 'utf8'); const nl = t.includes('\r\n') ? '\r\n' : '\n';
  for (const [k, v] of Object.entries(values)) {
    if (/[\r\n"']/.test(v)) throw new Error('непозволен знак');
    if (line(t, k)) t = t.replace(new RegExp('^' + k + '=[^\\r\\n]*', 'm'), () => k + '=' + v); else t += (t && !t.endsWith('\n') ? nl : '') + k + '=' + v + nl;
  }
  fs.writeFileSync(file + '.tmp', t); fs.renameSync(file + '.tmp', file);
}
// Паролите на Pupikes-Accounting
const BOOKS = { ADMIN: 'ACCOUNTING_ADMIN_PASS', MOD: 'ACCOUNTING_MOD_PASS' };
module.exports = { read, write, BOOKS, ADMIN: 'CLUB_ADMIN_PASS', MOD: 'CLUB_MOD_PASS', BRIDGE: 'PUPIKES_LOCK_OPERATOR_PASSWORD', SIGN: 'CLUB_SIGN_KEY', RUN: 'CLUB_RUN_KEY' };
