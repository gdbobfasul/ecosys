// Version: 1.0253
/* Поправките по счетоводството. Плащанията ги пише само -admin (schetovodstvo-zaetost.json), поправките — само Pupikes-Accounting,
   в отделен файл до него: schetovodstvo-popravki.json. Така двете програми никога не си презаписват данните, а първоначалният запис остава.
   -admin чете поправките и показва поправените суми.
   { kind, format, seq, edits: { ключ: { нови полета, deleted, by, at } }, added: [плащания], notes: { ключ: [бележки] }, log: [кой какво е сменил] } */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const LEDGER = 'schetovodstvo-zaetost.json', FILE = 'schetovodstvo-popravki.json', PICS = 'schetovodstvo-snimki', FIELDS = ['ts', 'item', 'amount', 'name', 'slot'];
const json = (f) => { for (const x of [f, f + '.bak']) try { const j = JSON.parse(fs.readFileSync(x, 'utf8')); if (j && typeof j === 'object') return j; } catch {} return null; };
const empty = () => ({ kind: 'corrections', format: 1, seq: 0, edits: {}, added: [], notes: {}, log: [] });
const load = (dir) => Object.assign(empty(), json(path.join(dir, FILE)));
function save(dir, c) { const f = path.join(dir, FILE); fs.writeFileSync(f + '.tmp', JSON.stringify(c, null, 1)); if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); fs.renameSync(f + '.tmp', f); }
/** Плащанията с ключове: плащанията в -admin нямат номер, затова ключът е от самия запис; двата еднакви се различават по реда си. */
function keyed(ledger) {
  const n = new Map(); return (ledger || []).map((e) => { const k = e.ts + '-' + crypto.createHash('sha1').update(JSON.stringify([e.item, e.amount, e.slot, e.room, e.name, e.ref || null])).digest('hex').slice(0, 10), i = n.get(k) || 0; n.set(k, i + 1); return { ...e, key: i ? k + '-' + i : k }; });
}
/** Плащанията след поправките. was = какво е било; изтритите ги няма, освен с gone. */
function apply(ledger, c, gone = false) {
  const out = keyed(ledger).map((e) => { const x = c.edits[e.key]; if (!x) return e; const r = { ...e }; for (const f of FIELDS) if (x[f] !== undefined) r[f] = x[f]; return { ...r, was: Object.fromEntries(FIELDS.map((f) => [f, e[f]])), by: x.by, at: x.at, ...(x.deleted && { deleted: true }) }; });
  out.push(...c.added.map((e) => { const x = c.edits[e.key] || {}; const r = { ...e, added: true }; for (const f of FIELDS) if (x[f] !== undefined) r[f] = x[f]; if (x.deleted) r.deleted = true; if (x.at) Object.assign(r, { was: Object.fromEntries(FIELDS.map((f) => [f, e[f]])), by: x.by, at: x.at }); return r; }));
  return out.filter((e) => gone || !e.deleted).sort((a, b) => a.ts - b.ts);
}
const ledgerOf = (dir) => { const j = json(path.join(dir, LEDGER)); return (j && j.data && j.data.ledger) || []; };
module.exports = { LEDGER, FILE, PICS, FIELDS, load, save, apply, keyed, ledgerOf };
