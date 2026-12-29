// Version: 1.0253
/* Допълнителна парола за връзка с компютър на клуба (Pupikes-Desk и Pupikes-SendTo).
   Компютър на клуба = инсталирана е Pupikes-Club-Client-office или Pupikes-Club-Manager-admin. Домашната -home не се брои.
   Паролата е само в private/configs/.env (CLUB_GUARD_PASS). В програмата влиза отпечатък: sha256(PBKDF2(парола, 2 000 000 пъти)).
   Общият файл е app-shared/club-guard; копията в програмите ги слага deploy-scripts/desktop-prebuild.cjs. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SALT = 'pupikes-club-guard-1', ROUNDS = 2000000, MAX = 5, PAUSE = 5 * 60000;
const PROGS = [['pupikes-club-client-office', 'Pupikes-Club-Client-office.exe'], ['pupikes-club-manager-admin', 'Pupikes-Club-Manager-admin.exe']];
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const keyOf = (pass) => crypto.pbkdf2Sync(String(pass), SALT, ROUNDS, 32, 'sha256').toString('hex');

function roots(env = process.env) {
  const l = [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']], users = path.join(env.SystemDrive || 'C:', '\\Users');
  try { for (const u of fs.readdirSync(users)) l.push(path.join(users, u, 'AppData/Local/Programs')); } catch {}      // -office може да е при друг потребител на Windows
  return l.filter(Boolean);
}
const found = (list = roots()) => list.some((r) => PROGS.some(([d, exe]) => { try { return fs.existsSync(path.join(r, d, exe)) || fs.existsSync(path.join(r, exe.slice(0, -4), exe)); } catch { return false; } }));

module.exports = ({ hash, club = () => false, look = found, now = Date.now } = {}) => {
  if (hash === undefined) { try { hash = require('./club-guard.json').hash; } catch { hash = ''; } }
  let seen = false, bad = 0, until = 0;
  const api = {
    hash: () => hash,
    /** Веднъж видян, остава до края на процеса: при обновяване папката на -office липсва за няколко секунди. */
    need: () => seen || (seen = !!(club() || look())),
    /** ok | ask (няма парола) | bad | wait (5 грешни → 5 минути). Без отпечатък в програмата не пуска никого. */
    check(key) {
      if (!key) return 'ask'; if (now() < until) return 'wait';
      if (hash && crypto.timingSafeEqual(Buffer.from(sha(key)), Buffer.from(sha(key).length === hash.length ? hash : '0'.repeat(64)))) { bad = 0; return 'ok'; }
      if (++bad >= MAX) { bad = 0; until = now() + PAUSE; return 'wait'; } return 'bad';
    },
    ipc(ipcMain) { ipcMain.on('guard-need', (e) => { e.returnValue = api.need(); }); ipcMain.on('guard-check', (e, key) => { e.returnValue = api.need() ? api.check(key) : 'ok'; }); return api; }
  };
  return api;
};
Object.assign(module.exports, { SALT, ROUNDS, keyOf, hashOf: (pass) => sha(keyOf(pass)), found });
