// Version: 1.0253
/* Номерът и паролите на Pupikes-Desk от този компютър → при -admin, и пак при всяка промяна.
   Desk сам си ги прави при първото пускане и ги пази в pupikes-desk.json; тук файлът само се чете.
   Пътуват заключени с публичния ключ на клуба (CLUB_RUN_KEY): отваря ги само -admin, нито мрежата, нито сървърът.
   Залата: винаги. Вкъщи: само след „Да“ на човека и за 1 седмица; спирането на режима го спира веднага; „⟳ нови пароли“ в Desk и край на срока спират достъпа. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DAY = 24 * 3600000, WEEK = 7 * DAY, NAME = 'pupikes-desk.json';
const files = () => [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'pupikes-desk', NAME), path.join(process.env.APPDATA || '', 'Pupikes-Desk', NAME)];
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '')); } catch { return null; } };
const RSA = (key) => ({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' });

function lock(pub, o) {
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv), b = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]);
  return [crypto.publicEncrypt(RSA(crypto.createPublicKey({ key: { kty: 'RSA', n: pub.n, e: pub.e }, format: 'jwk' })), k), iv, c.getAuthTag(), b].map((x) => x.toString('base64')).join('.');
}
// Връща { id, full, view } или null; чужд код значи, че редът е сложен от друг компютър.
function unlock(b64, code, box) {
  try {
    const [k, iv, tag, b] = String(box).split('.').map((x) => Buffer.from(x, 'base64')), d = crypto.createDecipheriv('aes-256-gcm', crypto.privateDecrypt(RSA(crypto.createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' })), k), iv); d.setAuthTag(tag);
    const o = JSON.parse(Buffer.concat([d.update(b), d.final()]).toString('utf8')); return o.code === code && /^\d{6,12}$/.test(o.id) ? { id: o.id, full: String(o.full || ''), view: String(o.view || '') } : null;
  } catch { return null; }
}
// Компютър на клуба: Desk е платен и тръгва скрит до часовника, за да не стоят паролите на екрана пред клиента.
function prepare(list = files(), hidden = true) {
  const f = list.find((x) => read(x)) || list[0], was = read(f) || {}; if (was.activated && (!hidden || was.club)) return;
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...was, ...(!was.activated && { activated: true, method: 'owner', date: new Date().toISOString() }), ...(hidden && { club: true }) }, null, 2));
}

module.exports = ({ home, code, pub, send, file, list = files(), log = () => {}, now = Date.now }) => {
  let sent = null; const until = () => (home ? Number((read(file) || {}).until) || 0 : 0);
  const get = () => { if (home && until() <= now()) return null; const o = list.map(read).find((x) => x && x.id && x.fullPassword); return o ? { code, id: String(o.id).replace(/\s/g, ''), full: String(o.fullPassword), view: String(o.viewPassword || '') } : null; };
  function look(again) {
    // В залата Desk е платена от клуба, както и да е тръгнала: иначе при самостоятелно пускане брои употребите и на третата иска плащане
    try { if (!home && list.some(read)) prepare(list); } catch (e) { log('Desk, запис: ' + e.message); }
    try { const o = get(), key = o ? JSON.stringify([o, until()]) : ''; if (!again && key === sent) return !!o; if (send({ type: 'desk', box: o ? lock(pub, o) : null, ...(home && o && { until: until() }) }) !== false) sent = key; return !!o; } catch (e) { log('Desk, данни: ' + e.message); return false; }
  }
  return {
    look, online: () => look(true), stop: () => { sent = null; },
    async asked() { if (home) fs.writeFileSync(file, JSON.stringify({ until: now() + WEEK })); else prepare(list); },
    stop() { if (home && until()) { try { fs.writeFileSync(file, '{"until":0}'); } catch (e) { log('Desk, спиране: ' + e.message); } this.look(); } },
    /** Първото пускане си прави номера за секунди. */
    async wait(ms = 40000, step = 500) { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, step))) if (look()) return true; return look(); },
  };
};
Object.assign(module.exports, { lock, unlock, prepare, files, DAY });
