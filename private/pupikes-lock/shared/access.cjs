// Version: 1.0252
// Вход в програмата на администратора: две пароли. Администраторът може всичко, модераторът само записва и променя.
// Паролите стоят само в private/configs/.env (сменят се там или с PAROLI-KLUB.cmd). Файлът се чете при всяко влизане; нищо от него не се пази другаде. Проверката е в главния процес, не само в скритите бутони.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), ENV = require('./env-file.cjs');
const MIN = 6, TRIES = 5, WAIT = 30000;
const MOD = new Set(['quotePay', 'pay', 'quoteRoom', 'bookRoom', 'payRest', 'endRoom', 'buyTime', 'offers', 'extendInfo', 'extend', 'ownBusy', 'reserve', 'lock', 'setUser', 'note', 'setWash', 'endWash', 'startJob', 'setJob', 'endJob',
  'enroll', 'trainOptions', 'setGroup', 'reassignEnroll', 'switchToHome', 'newPassword']);
MOD.add('gradeAnswer');                                    // оценка на свободен отговор
const allowed = (role, action) => role === 'admin' || (role === 'mod' && MOD.has(action));
const norm = (p) => String(p || '').normalize('NFC').trim(), hash = (p) => crypto.createHash('sha256').update(p).digest();
// access.json вече е само знак „това е компютърът на администратора“ (launch.cjs): празен, старите ключове се махат
function mark(f) { try { if (fs.readFileSync(f, 'utf8') === '{}') return; } catch {} try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', '{}'); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('access.json:', e.message); } }

class Access {
  constructor(envFile, markFile) { this.env = envFile; this.role = null; this.bad = 0; this.until = 0; if (markFile) mark(markFile); }
  _pass() { return { admin: norm(ENV.read(this.env, ENV.ADMIN)), mod: norm(ENV.read(this.env, ENV.MOD)) }; }
  state() { const p = this._pass(), there = fs.existsSync(this.env); return { first: there && !p.admin, mod: !!p.mod, role: this.role, broken: !there }; }
  _is(who, pass) { const p = this._pass()[who]; return !!p && crypto.timingSafeEqual(hash(p), hash(norm(pass))); }
  login(pass, now = Date.now()) {
    if (now < this.until) return { ok: false, error: 'wait', sec: Math.ceil((this.until - now) / 1000) };
    this.role = this._is('admin', pass) ? 'admin' : this._is('mod', pass) ? 'mod' : null;
    if (this.role) { this.bad = 0; return { ok: true, role: this.role }; }
    if (++this.bad >= TRIES) { this.bad = 0; this.until = now + WAIT; }
    return { ok: false, error: 'bad' };
  }
  // Първо пускане или администраторът ги сменя: записват се в .env. Празно поле = без промяна.
  set({ admin, mod } = {}) {
    const st = this.state(), first = st.first && !this.role; if (st.broken) return { ok: false, error: 'disk' }; if (!first && this.role !== 'admin') return { ok: false, error: 'denied' };
    admin = norm(admin); mod = norm(mod);
    if ((first && !admin) || (!admin && !mod)) return { ok: false, error: 'weak' };
    for (const p of [admin, mod]) if (p && p.length < MIN) return { ok: false, error: 'weak' };
    if ((admin && mod && admin === mod) || (admin && !mod && this._is('mod', admin)) || (mod && !admin && this._is('admin', mod))) return { ok: false, error: 'weak' };
    try { ENV.write(this.env, { ...(admin && { [ENV.ADMIN]: admin }), ...(mod && { [ENV.MOD]: mod }) }); } catch { return { ok: false, error: 'disk' }; }
    if (first) this.role = 'admin'; return { ok: true, role: this.role };
  }
  out() { this.role = null; }
}
module.exports = { Access, allowed, MOD };
