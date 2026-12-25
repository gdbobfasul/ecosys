// Version: 1.0252
// Вход в програмата на администратора: две пароли. Администраторът може всичко, модераторът само записва и променя.
// Паролите се сменят в private/configs/.env (PAROLI-KLUB.cmd) и важат от следващото влизане; тук остава само ключ (scrypt) в access.json. Проверката е в главния процес, не само в скритите бутони.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { makeKey } = require('./login.cjs'), ENV = require('./env-file.cjs');
const MIN = 6, TRIES = 5, WAIT = 30000;
const MOD = new Set(['quotePay', 'pay', 'quoteRoom', 'bookRoom', 'payRest', 'endRoom', 'buyTime', 'offers', 'extendInfo', 'extend', 'ownBusy', 'reserve', 'lock', 'setUser', 'note', 'setWash', 'endWash', 'startJob', 'setJob', 'endJob',
  'enroll', 'trainOptions', 'setGroup', 'reassignEnroll', 'switchToHome', 'newPassword']);
MOD.add('gradeAnswer');                                    // оценка на свободен отговор
const allowed = (role, action) => role === 'admin' || (role === 'mod' && MOD.has(action));
const norm = (p) => String(p || '').normalize('NFC').trim(), keyOf = (p) => { const salt = crypto.randomBytes(16).toString('hex'); return { salt, key: makeKey(p, salt) }; };

class Access {
  constructor(file, envFile) { this.file = file; this.env = envFile || null; this.seen = null; this.role = null; this.bad = 0; this.until = 0; try { this.keys = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { this.keys = {}; this.broken = e.code !== 'ENOENT'; } this.sync(); }
  // Файлът с паролите е главен: каквото е в него, това важи. Липсва или е непълен → остават последните пароли.
  sync() {
    if (!this.env) return; let at; try { at = fs.statSync(this.env).mtimeMs; } catch { return; } if (at === this.seen) return;
    const admin = norm(ENV.read(this.env, ENV.ADMIN)), mod = norm(ENV.read(this.env, ENV.MOD)); if (admin.length < MIN || (mod && (mod.length < MIN || mod === admin))) return;
    if (this._is('admin', admin) && (mod ? this._is('mod', mod) : !this.keys.mod)) { this.seen = at; return; }
    const next = { admin: keyOf(admin) }; if (mod) next.mod = keyOf(mod); if (this._save(next)) { this.keys = next; this.broken = false; this.seen = at; }
  }
  _save(next) { try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(next)); fs.renameSync(this.file + '.tmp', this.file); return true; } catch { return false; } }
  state() { return { first: !this.keys.admin && !this.broken, mod: !!this.keys.mod, role: this.role, broken: !!this.broken }; }
  _is(who, pass) { const k = this.keys[who]; return !!k && crypto.timingSafeEqual(Buffer.from(k.key, 'hex'), Buffer.from(makeKey(pass, k.salt), 'hex')); }
  login(pass, now = Date.now()) {
    this.sync();
    if (now < this.until) return { ok: false, error: 'wait', sec: Math.ceil((this.until - now) / 1000) };
    this.role = this._is('admin', pass) ? 'admin' : this._is('mod', pass) ? 'mod' : null;
    if (this.role) { this.bad = 0; return { ok: true, role: this.role }; }
    if (++this.bad >= TRIES) { this.bad = 0; this.until = now + WAIT; }
    return { ok: false, error: 'bad' };
  }
  // Първо пускане или администраторът ги сменя. Празно поле = без промяна.
  set({ admin, mod } = {}) {
    const first = this.state().first; if (!first && this.role !== 'admin') return { ok: false, error: 'denied' };
    admin = norm(admin); mod = norm(mod);
    if ((first && !admin) || (!admin && !mod)) return { ok: false, error: 'weak' };
    for (const p of [admin, mod]) if (p && p.length < MIN) return { ok: false, error: 'weak' };
    if ((admin && mod && admin === mod) || (admin && !mod && this._is('mod', admin)) || (mod && !admin && this._is('admin', mod))) return { ok: false, error: 'weak' };
    const next = { ...this.keys }; for (const [who, p] of [['admin', admin], ['mod', mod]]) if (p) next[who] = keyOf(p);
    if (this.env && fs.existsSync(this.env)) try { ENV.write(this.env, { ...(admin && { [ENV.ADMIN]: admin }), ...(mod && { [ENV.MOD]: mod }) }); } catch { return { ok: false, error: 'disk' }; }
    if (!this._save(next)) return { ok: false, error: 'disk' };
    this.keys = next; if (first) this.role = 'admin'; return { ok: true, role: this.role };
  }
  out() { this.role = null; }
}
module.exports = { Access, allowed, MOD };
