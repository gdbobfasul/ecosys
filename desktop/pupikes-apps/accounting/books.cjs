// Version: 1.0253
/* Счетоводството без прозорец: чете плащанията на -admin, пази поправките, бележките и снимките. Кой какво може се проверява тук, не в бутоните:
   администраторът поправя, трие и добавя; модераторът вижда статистиките и пише бележки. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), C = require('./engine/corrections.cjs');
const KINDS = ['note', 'check', 'paid'], IMG = /\.(jpe?g|png|webp)$/i, MAXPIC = 20 << 20, ITEM = /^[\w:.-]{1,60}$/;
const two = (n) => String(n).padStart(2, '0'), dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
class Books {
  constructor(dir, now = Date.now) { this.dir = dir; this.now = now; }
  // Клетките от формата: сумата може да е и с минус (върнати пари)
  _clean(q) {
    const o = {}; if (q.amount !== undefined) { const a = Number(String(q.amount).replace(/\s/g, '').replace(',', '.')); if (String(q.amount).trim() === '' || !Number.isFinite(a) || Math.abs(a) > 1e9) return null; o.amount = Math.round(a * 100) / 100; }
    if (q.ts !== undefined) { const t = Number(q.ts); if (!(t > 1e12 && t < 4e12)) return null; o.ts = t; } if (q.item !== undefined) { if (!ITEM.test(q.item)) return null; o.item = String(q.item); }
    if (q.name !== undefined) o.name = String(q.name || '').trim().slice(0, 80) || null; if (q.slot !== undefined) { const s = q.slot === '' || q.slot == null ? null : Number(q.slot); if (s !== null && !(Number.isInteger(s) && s > 0 && s < 1000)) return null; o.slot = s; }
    return o;
  }
  _rows(c, gone) { return C.apply(C.ledgerOf(this.dir), c, gone); }
  _log(c, by, what, key, more) { c.log.push({ at: this.now(), by, what, key, ...more }); if (c.log.length > 5000) c.log.splice(0, c.log.length - 5000); }
  edit(role, key, q) {
    if (role !== 'admin') return { ok: false, error: 'denied' }; const c = C.load(this.dir), e = this._rows(c).find((x) => x.key === key), o = this._clean(q || {}); if (!e) return { ok: false, error: 'gone' }; if (!o) return { ok: false, error: 'bad' };
    const was = {}; for (const f of Object.keys(o)) if ((o[f] ?? null) === (e[f] ?? null)) delete o[f]; else was[f] = e[f] ?? null; if (!Object.keys(o).length) return { ok: true };
    c.edits[key] = { ...c.edits[key], ...o, by: role, at: this.now() }; this._log(c, role, 'edit', key, { was, now: o }); C.save(this.dir, c); return { ok: true };
  }
  remove(role, key) {
    if (role !== 'admin') return { ok: false, error: 'denied' }; const c = C.load(this.dir), e = this._rows(c).find((x) => x.key === key); if (!e) return { ok: false, error: 'gone' };
    c.edits[key] = { ...c.edits[key], deleted: true, by: role, at: this.now() }; this._log(c, role, 'delete', key, { was: { ts: e.ts, item: e.item, amount: e.amount, name: e.name, slot: e.slot } }); C.save(this.dir, c); return { ok: true };
  }
  add(role, q) {
    if (role !== 'admin') return { ok: false, error: 'denied' }; const o = this._clean({ name: '', slot: '', ...q }); if (!o || o.amount === undefined || !o.ts || !o.item) return { ok: false, error: 'bad' };
    const c = C.load(this.dir), key = 'r' + ++c.seq; c.added.push({ key, ...o, room: null, made: this.now() }); this._log(c, role, 'add', key, { now: o }); C.save(this.dir, c); return { ok: true, key };
  }
  note(role, key, { kind, text, photo } = {}) {
    if (!['admin', 'mod'].includes(role)) return { ok: false, error: 'denied' }; text = String(text || '').trim().slice(0, 1000); if (!KINDS.includes(kind)) return { ok: false, error: 'bad' }; if (kind === 'note' && !text && !photo) return { ok: false, error: 'bad' };
    const c = C.load(this.dir); if (!this._rows(c).some((x) => x.key === key)) return { ok: false, error: 'gone' }; const n = { id: ++c.seq, at: this.now(), by: role, kind, text };
    if (photo) { let b; try { if (!IMG.test(photo) || fs.statSync(photo).size > MAXPIC) return { ok: false, error: 'photo' }; b = fs.readFileSync(photo); } catch { return { ok: false, error: 'photo' }; }
      const type = b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(1, 4).toString() === 'PNG' ? 'png' : b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : ''; if (!type) return { ok: false, error: 'photo' };
      n.photo = `${n.id}-${crypto.randomBytes(4).toString('hex')}.${type}`; fs.mkdirSync(path.join(this.dir, C.PICS), { recursive: true }); fs.writeFileSync(path.join(this.dir, C.PICS, n.photo), b); }
    (c.notes[key] = c.notes[key] || []).push(n); C.save(this.dir, c); return { ok: true };
  }
  photo(name) { if (!/^[\w-]+\.(jpg|png|webp)$/.test(String(name))) return ''; try { return `data:image/${name.endsWith('jpg') ? 'jpeg' : name.split('.').pop()};base64,` + fs.readFileSync(path.join(this.dir, C.PICS, name)).toString('base64'); } catch { return ''; } }
  /** Всичко за екрана и за отчета: { from, to } в милисекунди, item, text = част от името или бележката. */
  view({ from, to, item, text } = {}) {
    const c = C.load(this.dir), q = String(text || '').trim().toLowerCase(), all = this._rows(c, true), fit = (e) => (from == null || e.ts >= from) && (to == null || e.ts <= to) && (!item || e.item === item), notes = (e) => c.notes[e.key] || [];
    const found = (e) => !q || [e.name, e.slot != null ? '№' + e.slot : '', ...notes(e).map((n) => n.text)].some((x) => String(x || '').toLowerCase().includes(q)), rows = all.filter((e) => !e.deleted && fit(e) && found(e)).map((e) => ({ ...e, notes: notes(e) })), sum = (key) => { const o = {}; for (const e of rows) { const k = key(e), x = (o[k] = o[k] || { n: 0, sum: 0 }); x.n++; x.sum = Math.round((x.sum + e.amount) * 100) / 100; } return Object.entries(o).map(([k, v]) => ({ k, ...v })); }, down = (a, b) => (a.k < b.k ? 1 : -1);
    return { rows: rows.reverse(), total: Math.round(rows.reduce((s, e) => s + e.amount, 0) * 100) / 100, byItem: sum((e) => e.item).sort((a, b) => b.sum - a.sum), byDay: sum((e) => dayOf(e.ts)).sort(down), byMonth: sum((e) => dayOf(e.ts).slice(0, 7)).sort(down), byYear: sum((e) => dayOf(e.ts).slice(0, 4)).sort(down), items: [...new Set(all.map((e) => e.item))],
      fixed: all.filter((e) => fit(e) && found(e) && (e.was || e.added || e.deleted)).reverse() };
  }
  /** Сменено ли е нещо от последното гледане */
  stamp() { return [C.LEDGER, C.FILE].map((f) => { try { return fs.statSync(path.join(this.dir, f)).mtimeMs; } catch { return 0; } }).join('-'); }
}
module.exports = { Books, KINDS, dayOf };
