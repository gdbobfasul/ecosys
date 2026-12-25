// Version: 1.0252
/* Връзката клуб → Pupikes-Install-n-Learn не може да се подмени:
   - уроците тръгват от администратора с разбъркани думи; подрежда ги само ключ, подписан от клуба за точно този компютър и курсист.
     С друг, липсващ или подправен ключ думите остават каша: няма проверка, която да се изключи, за да станат четими;
   - инсталация се изпълнява само с подпис от клуба за точно този компютър и тази програма.
   Тайният ключ (CLUB_SIGN_KEY) е само в private/configs/.env, публичният е в club-key.json. Нов: node deploy-scripts/club-key.mjs */
'use strict';
const crypto = require('crypto');
const SKIP = new Set(['type', 'kind', 'date', 'id', 'key', 'lang', 'month']);          // служебни полета, не са текст
const secret = (b64) => crypto.createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' });
const sign = (b64, parts) => crypto.sign(null, Buffer.from(JSON.stringify(parts)), secret(b64)).toString('base64');
function verify(pub, parts, sig) { try { return crypto.verify(null, Buffer.from(JSON.stringify(parts)), crypto.createPublicKey({ key: Buffer.from(pub, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(sig || ''), 'base64')); } catch { return false; } }

// Същата структура, други низове: fn(низ) → низ
const map = (o, fn, k) => (typeof o === 'string' ? (SKIP.has(k) ? o : fn(o)) : Array.isArray(o) ? o.map((x) => map(x, fn, k)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([n, x]) => [n, map(x, fn, n)])) : o);
function order(n, key) {                                                               // размяна според ключа
  const p = Array.from({ length: n }, (_x, i) => i); let buf = Buffer.alloc(0), at = 0, c = 0;
  for (let i = n - 1; i > 0; i--) { if (at + 4 > buf.length) { buf = crypto.createHmac('sha512', key).update(String(c++)).digest(); at = 0; } const j = buf.readUInt32LE(at) % (i + 1); at += 4; [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}
function shuffle(o, key, back) {
  const words = []; map(o, (s) => { words.push(...s.split(/\s+/).filter(Boolean)); return s; });
  const p = order(words.length, String(key)), out = new Array(words.length); p.forEach((from, to) => { if (back) out[from] = words[to]; else out[to] = words[from]; });
  let i = 0; return map(o, (s) => s.replace(/\S+/g, () => out[i++]));
}

function sealCourse(b64, code, d) {
  if (!d) return d; const id = d.enrollment.id, key = crypto.createHmac('sha256', b64).update('lesson|' + code + '|' + id).digest('hex');
  const x = shuffle({ lessons: d.course.lessons, entries: d.group.entries }, key);
  return { ...d, course: { ...d.course, lessons: x.lessons }, group: { ...d.group, entries: x.entries }, pass: { key, sig: sign(b64, ['lesson', code, id, key]) } };
}
function openCourse(pub, code, d) {
  const p = d.pass || {}, good = verify(pub, ['lesson', code, d.enrollment.id, p.key], p.sig);
  const x = shuffle({ lessons: d.course.lessons, entries: d.group.entries }, good ? p.key : crypto.randomBytes(16).toString('hex'), true);
  const { pass, ...rest } = d; return { ...rest, course: { ...d.course, lessons: x.lessons }, group: { ...d.group, entries: x.entries } };
}
const job = (code, m) => { const p = m.proposal || {}; return ['install', code, m.id, p.method || null, p.id || p.app || null, p.version || null, p.dir || null, p.url || null, p.magnet || null, p.command || null]; };
module.exports = { sealCourse, openCourse, signJob: (b64, code, m) => ({ ...m, sig: sign(b64, job(code, m)) }), jobOk: (pub, code, m) => verify(pub, job(code, m), m.sig) };
