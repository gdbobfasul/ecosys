// Version: 1.0252
// Деинсталаторът пуска Client-office с --uninstall-check: в залата програмата се маха само с кода на компютъра (вижда се при администратора).
// Изход 0 = може; 3 = не. Компютър, който още не е записан като „офис", се освобождава без код.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const needs = (file) => { try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return c.code && c.assign && c.assign.kind === 'office' ? String(c.code) : null; } catch { return null; } };
function check(app, file) {
  const code = needs(file); if (!code) return app.exit(0);
  app.setPath('userData', path.join(os.tmpdir(), 'pupikes-uninstall')); app.on('window-all-closed', () => {}); let bad = 0;      // клиентът още работи със своята папка
  app.whenReady().then(() => require('./ask.cjs').ask('code', (v) => { if (v.trim().toUpperCase() === code.toUpperCase()) return true; if (++bad >= 5) setImmediate(() => app.exit(3)); return false; })).then((v) => app.exit(v == null ? 3 : 0));
}
module.exports = { check, needs };
