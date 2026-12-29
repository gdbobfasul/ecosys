// Version: 1.0252
/* Команди, които клиентската програма върши сама: слага Pupikes-Manager от сайта и отваря Pupikes-Desk, която идва с него.
   Manager е зад парола: идва в подписаната команда (auth), не стои в тази програма, защото нея всеки може да я изтегли. */
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const WHERE = { desk: ['pupikes-desk', 'Pupikes-Desk.exe'], manager: ['pupikes-manager', 'Pupikes-Manager.exe'] };
const findExe = (n) => { const f = path.join(process.env.LOCALAPPDATA || '', 'Programs', ...WHERE[n]); return fs.existsSync(f) ? f : null; };
const openExe = (exe, args = []) => new Promise((ok, no) => {
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete env[k];
  const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env }); p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
});
module.exports = ({ dir, log = () => {}, find = findExe, get = require('./get-learn.cjs'), open = openExe, link = null, home = false }) => {
  const bring = async (id, auth, note) => { log('тегля ' + id); await get({ dir, id, auth, note }); };
  const safe = (f) => async (auth, _job, note = () => {}) => { try { return await f(auth, note); } catch (e) { return { code: 1, log: 'ERROR: ' + e.message }; } };
  return {
    manager: safe(async (auth, say) => { if (find('manager')) return { code: 0, log: 'OK: already installed' }; await bring('pupikes-manager', auth, say); return find('manager') ? { code: 0, log: 'OK: installed' } : { code: 1, log: 'Pupikes-Manager: not found after install' }; }),
    // Не стане ли с Manager, Desk я има и отделно на сайта: помощта не чака.
    desk: safe(async (auth, say) => {
      let note = ''; if (!find('desk')) { try { await bring('pupikes-manager', auth, say); } catch (e) { note = '\nPupikes-Manager: ' + e.message; } if (!find('desk')) await bring('pupikes-desk', auth, say); }
      const exe = find('desk'); if (!exe) return { code: 1, log: 'Pupikes-Desk: not found after install' + note }; if (link) await link.asked(); await open(exe, home ? [] : ['--quiet']);
      if (link && !(await link.wait())) return { code: 1, log: 'Pupikes-Desk is open, but it has no number yet. Restart the computer and try again.' + note };
      return { code: 0, log: 'OK: Pupikes-Desk is open' + note };
    }),
  };
};
Object.assign(module.exports, { findExe, openExe });
