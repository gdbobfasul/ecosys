// Version: 1.0252
// notify-mail.cjs — известяване на собственика по имейл (от моста на сървъра и от програмата на администратора).
// Ползва СЪЩИТЕ ключове като обратните връзки на портала (виж docs/PORTAL-FEEDBACK-EMAIL.md): Brevo/Resend HTTP API
// на порт 443 (DigitalOcean не го блокира), без външни пакети. Ако нищо не е настроено или няма получател — тихо
// не праща (само се връща {ok:false,reason}); извикващият записва събитието в лог така или иначе.
'use strict';
const https = require('https');
const ENV = require('./env-file.cjs');

function postJson(host, pathName, headers, payload) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(payload));
    const req = https.request({ host, path: pathName, method: 'POST', port: 443,
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': data.length }, headers) },
      (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('timeout')));
    req.write(data); req.end();
  });
}

// Праща едно текстово писмо. envFile = пътят до private/configs/.env. Връща { ok, provider?, reason? }.
async function sendMail(envFile, subject, text) {
  const g = (k) => String((envFile ? ENV.read(envFile, k) : process.env[k]) || '').trim();        // на сървъра (мостът) ключовете са в средата на услугата
  const to = g('BUG_ALERT_TO'); if (!to) return { ok: false, reason: 'no_to' };
  const fromEmail = g('BUG_ALERT_FROM') || 'no-reply@pupikes.com';
  const fromName = g('BUG_ALERT_FROM_NAME') || 'Pupikes';
  const brevo = g('BREVO_API_KEY'), resend = g('RESEND_API_KEY');
  try {
    if (brevo) {
      const r = await postJson('api.brevo.com', '/v3/smtp/email', { 'api-key': brevo },
        { sender: { email: fromEmail, name: fromName }, to: [{ email: to }], subject, textContent: text });
      return { ok: r.status >= 200 && r.status < 300, status: r.status, provider: 'brevo' };
    }
    if (resend) {
      const r = await postJson('api.resend.com', '/emails', { Authorization: 'Bearer ' + resend },
        { from: fromName + ' <' + fromEmail + '>', to: [to], subject, text });
      return { ok: r.status >= 200 && r.status < 300, status: r.status, provider: 'resend' };
    }
    return { ok: false, reason: 'no_provider' };
  } catch (e) { return { ok: false, reason: 'exc', detail: String((e && e.message) || e) }; }
}

// Известие за непознат компютър. kind: 'office-foreign' | 'admin-foreign' | 'home-reinstall'.
// info: { code, peer, host, macs, contact }. Връща Promise, не хвърля.
function intrusion(envFile, kind, info = {}) {
  const T = { 'office-foreign': 'Опит за ползване на Client-office извън мрежата на клуба',
    'admin-foreign': 'Опит за пускане на администраторската програма на чужд компютър',
    'home-reinstall': 'Опит за инсталиране на Client-home на втори компютър, без да е деинсталиран от първия' };
  const when = new Date().toLocaleString('bg-BG', { timeZone: 'Asia/Bishkek' }) + ' (Бишкек)';
  const lines = [T[kind] || kind, '', 'Час: ' + when,
    'IP: ' + (info.peer || '?'), 'Име на компютъра: ' + (info.host || '?'),
    'MAC на мрежовите карти: ' + (Array.isArray(info.macs) && info.macs.length ? info.macs.join(', ') : '?'),
    'Код на компютъра/курсиста: ' + (info.code || '?')];
  if (info.user) lines.push('Потребител на курсиста: ' + info.user);
  if (info.first) lines.push('Инсталирана е на: ' + info.first);
  if (info.contact) lines.push('', 'Данни, въведени от човека (твърди, че е грешка):', info.contact);
  lines.push('', 'Това е автоматично известие от Pupikes-Club-Manager.');
  return sendMail(envFile, '[Pupikes-Club] ' + (T[kind] || kind), lines.join('\n'));
}

module.exports = { sendMail, intrusion };
