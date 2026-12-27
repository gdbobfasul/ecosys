// Version: 1.0252
/* Команди от администратора към компютрите. Всяка е подписана с CLUB_RUN_KEY (само в private/configs/.env) за точно един компютър
   и важи веднъж, до един ден. Подписът е RSA, защото в залата го проверява и PowerShell с администраторски права (client/run/runner.ps1).
   Нов ключ: node deploy-scripts/club-key.mjs */
'use strict';
const crypto = require('crypto');
const DAY = 24 * 3600000;
const JOB = /^[\w-]{3,60}$/;
const sign = (b64, o) => { const b = Buffer.from(JSON.stringify(o)); return { p: b.toString('base64'), sig: crypto.sign('sha256', b, crypto.createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64') }; };
// Връща { job } или { error: 'sign' | 'other' | 'clock' }.
function open(pub, code, m, now = Date.now()) {
  let o; try { const b = Buffer.from(String(m.p), 'base64'); if (!crypto.verify('sha256', b, crypto.createPublicKey({ key: { kty: 'RSA', n: pub.n, e: pub.e }, format: 'jwk' }), Buffer.from(String(m.sig), 'base64'))) return { error: 'sign' }; o = JSON.parse(b); } catch { return { error: 'sign' }; }
  if (o.v !== 1 || o.code !== code || !JOB.test(o.job || '') || typeof o.script !== 'string' || !['admin', 'user'].includes(o.as)) return { error: 'other' };
  if (!(now < o.exp && now > o.exp - 2 * DAY)) return { error: 'clock' }; return { job: o };
}
module.exports = { sign, open, DAY, JOB };
