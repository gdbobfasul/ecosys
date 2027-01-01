// Version: 1.0253
/* Скрийншотите от компютрите: само при администратора, skriinshoti/<код на компютъра>/<час>.jpg; ADMIN е компютърът на администратора. */
'use strict';
const fs = require('fs'), path = require('path');
const CODE = /^(PK-[0-9A-F]{4}-[0-9A-F]{4}|ADMIN)$/, NAME = /^\d{13}\.jpg$/, MAX = 4 * 1024 * 1024, LIMIT = 500, WEEK = 7 * 86400000;
class Shots {
  constructor(dir) { this.dir = dir; this.n = new Map(); }
  _of(code) { if (!CODE.test(code)) throw new Error('код'); return path.join(this.dir, code); }
  list(code) { let l = []; try { l = fs.readdirSync(this._of(code)).filter((f) => NAME.test(f)).sort().reverse(); } catch {} this.n.set(code, { n: l.length, at: Date.now() }); return l; }   // новите първи
  // Броят се помни 5 секунди: изтритото направо от папката също изчезва от списъка.
  count(code) { if (!CODE.test(code)) return 0; const c = this.n.get(code); return c && Date.now() - c.at < 5000 ? c.n : this.list(code).length; }
  // Колко заемат всички снимки, в байтове.
  size() { let s = 0; try { for (const d of fs.readdirSync(this.dir)) if (CODE.test(d)) for (const f of fs.readdirSync(this._of(d))) try { s += fs.statSync(path.join(this.dir, d, f)).size; } catch {} } catch {} return s; }
  file(code, name) { if (!NAME.test(name)) throw new Error('име'); return path.join(this._of(code), name); }
  // Идва от чужд компютър: приема се само истински JPEG с разумен размер; над 500 за компютър не се пази нищо ново, докато не изтриеш.
  put(code, m, now = Date.now()) {
    if (typeof m.data !== 'string' || m.data.length > MAX * 1.4 || this.count(code) >= LIMIT) return false;
    const b = Buffer.from(m.data, 'base64'); if (b.length < 200 || b.length > MAX || b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF) return false;
    let at = Math.floor(now - Math.min(WEEK, Math.max(0, Number(m.ago) || 0))); fs.mkdirSync(this._of(code), { recursive: true });
    while (fs.existsSync(this.file(code, at + '.jpg'))) at++;
    fs.writeFileSync(this.file(code, at + '.jpg'), b); this.list(code); return true;
  }
  moved(from, to) {                                            // преинсталиран компютър с нов код: снимките му остават негови
    const a = this.list(from); if (!a.length) return; fs.mkdirSync(this._of(to), { recursive: true });
    for (const f of a) if (!fs.existsSync(this.file(to, f))) fs.renameSync(this.file(from, f), this.file(to, f)); this.list(from); this.list(to);
  }
}
module.exports = { Shots };
