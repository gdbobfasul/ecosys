// Version: 1.0253
// Входът: паролите стоят само в .env на този компютър. Файлът се чете при всяко влизане, нищо от него не се пази другаде.
'use strict';
const crypto = require('crypto'), { read, BOOKS } = require('./engine/env-file.cjs');
const clean = (p) => String(p || '').normalize('NFC').trim(), same = (a, b) => { const h = (x) => crypto.createHash('sha256').update(x).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
class Door {
  constructor(env, now = Date.now) { this.env = env; this.now = now; this.bad = 0; this.until = 0; }
  _pass() { const get = (k) => { try { return clean(read(this.env, k)); } catch { return ''; } }; return { admin: get(BOOKS.ADMIN), mod: get(BOOKS.MOD) }; }
  ready() { const p = this._pass(); return !!(p.admin || p.mod); }
  // 5 грешни опита → 30 секунди чакане
  login(pass) {
    const left = this.until - this.now(); if (left > 0) return { ok: false, error: 'wait', sec: Math.ceil(left / 1000) };
    const p = this._pass(), x = clean(pass); if (!p.admin && !p.mod) return { ok: false, error: 'none' };
    for (const role of ['admin', 'mod']) if (p[role] && same(p[role], x)) { this.bad = 0; return { ok: true, role }; }
    if (++this.bad >= 5) { this.bad = 0; this.until = this.now() + 30000; return { ok: false, error: 'wait', sec: 30 }; } return { ok: false, error: 'wrong' };
  }
}
module.exports = { Door };
