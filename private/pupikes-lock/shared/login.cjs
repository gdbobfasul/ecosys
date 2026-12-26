// Version: 1.0252
// Вход на курсистите: потребител + парола. Паролата не се пази и не пътува по мрежата:
// сървърът пази ключ (scrypt) и пита със случайно число, а програмата на курсиста отговаря с HMAC.
'use strict';
const crypto = require('crypto');

const norm = (user) => String(user || '').normalize('NFC').trim().toLowerCase().slice(0, 60);
const makeKey = (pass, salt) => crypto.scryptSync(String(pass || '').normalize('NFC').trim(), Buffer.from(salt, 'hex'), 32).toString('hex');
const proof = (key, nonce) => crypto.createHmac('sha256', Buffer.from(key, 'hex')).update(String(nonce)).digest('hex');
const nonce = () => crypto.randomBytes(16).toString('hex');

function setPassword(students, user, pass, name) {
  const salt = crypto.randomBytes(16).toString('hex');
  const was = students[norm(user)] || {};
  students[norm(user)] = { name: name || was.name || '', salt, key: makeKey(pass, salt), at: Date.now(), ...(was.home ? { home: was.home } : {}) };       // home: на кой домашен компютър е програмата
}
const find = (students, user) => (Object.prototype.hasOwnProperty.call(students, norm(user)) ? students[norm(user)] : null);
// За непознат потребител солта е измислена, но постоянна: отвън не личи дали има такъв.
const saltOf = (students, user, secret) => (find(students, user) || {}).salt || crypto.createHmac('sha256', secret).update(norm(user)).digest('hex').slice(0, 32);
function check(students, user, nonce, given) {
  const s = find(students, user), want = Buffer.from(proof(s ? s.key : crypto.randomBytes(32).toString('hex'), nonce)), got = Buffer.from(String(given || ''));
  return !!s && want.length === got.length && crypto.timingSafeEqual(want, got);
}
// Лесна за четене парола (без 0/O, 1/l): xxxx-xxxx-xx
function suggest() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', pick = () => abc[crypto.randomInt(abc.length)];
  return Array.from({ length: 10 }, pick).join('').replace(/^(.{4})(.{4})/, '$1-$2-');
}
// Клубът и Install-n-Learn имат общи курсисти: важи по-новата парола. Връща дали има промяна.
function merge(mine, theirs) {
  let n = 0; for (const u of Object.keys(theirs || {})) if (!find(mine, u) || (theirs[u].at || 0) > (mine[u].at || 0)) { const h = (mine[u] || {}).home; mine[u] = { ...theirs[u] }; delete mine[u].home; if (h) mine[u].home = h; n++; }
  return n > 0;
}
module.exports = { merge, norm, makeKey, proof, nonce, setPassword, find, saltOf, check, suggest };
