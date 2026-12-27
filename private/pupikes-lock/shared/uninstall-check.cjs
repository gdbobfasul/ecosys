// Version: 1.0252
// Деинсталаторът пуска програмата с --uninstall-check. Изход 0 = може; 3 = не.
//   Client-office: само с кода на компютъра (вижда се при администратора). Който още не е „офис", се освобождава без код.
//   Client-home: само с паролата на курсиста; сървърът научава и курсистът може да я сложи на друг компютър. Без вписан курсист — свободно.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const needs = (file) => { const c = read(file); return c.code && c.assign && c.assign.kind === 'office' ? String(c.code) : null; };
const owners = (file) => { const c = read(file); return c.code && Array.isArray(c.owners) ? c.owners.filter((o) => o && /^[0-9a-f]{32}$/.test(o.salt || '') && o.ver) : []; };
// Чия е паролата: връща съобщението за сървъра или null.
function goneMsg(file, pass) {
  const G = require('./guard.cjs'), LOGIN = require('./login.cjs'), code = read(file).code;
  for (const o of owners(file)) { const key = LOGIN.makeKey(pass, o.salt); if (G.verifier(key) === o.ver) { const ts = Date.now(); return { what: 'uninstalled', code, user: o.user, ts, proof: G.goneProof(key, code, ts), ...G.machine() }; } }
  return null;
}
function check(app, file, club) {
  const home = club === 'home', code = home ? null : needs(file); if (home ? !owners(file).length : !code) return app.exit(0);
  app.setPath('userData', path.join(os.tmpdir(), 'pupikes-uninstall')); app.on('window-all-closed', () => {}); let bad = 0, msg = null;      // клиентът още работи със своята папка
  const fits = (v) => (home ? !!(msg = goneMsg(file, v)) : v.trim().toUpperCase() === code.toUpperCase());
  app.whenReady().then(() => require('./ask.cjs').ask(home ? 'pass' : 'code', (v) => { if (fits(v)) return true; if (++bad >= 5) setImmediate(() => app.exit(3)); return false; })).then(async (v) => {
    if (v == null) return app.exit(3); if (!home) { try { await require('../client/run.cjs').remove(); } catch {} return app.exit(0); }
    const G = require('./guard.cjs'); let r = null; for (let i = 0; i < 2 && !r; i++) r = await G.askHub((!app.isPackaged && process.env.PL_RELAY) || G.RELAY, msg);
    // Без връзка програмата пак се маха: човекът не е заключен с нея, но клубът трябва да го освободи ръчно.
    if (r) r.close(); else await require('electron').dialog.showMessageBox({ type: 'warning', title: app.getName(), message: 'Няма връзка със сървъра на клуба. Програмата ще се деинсталира, но се обади в клуба, за да можеш да я сложиш на друг компютър.\n\nНет связи с сервером клуба. Программа удалится, но сообщите в клуб, чтобы установить её на другом компьютере.' });
    app.exit(0);
  });
}
module.exports = { check, needs, owners, goneMsg };
