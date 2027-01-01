// Version: 1.0253
// Счетоводството: поправките не пипат данните на -admin, модераторът не може да променя пари, отчетите събират вярно.
'use strict';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const A = path.join(__dirname, '../accounting'), SH = path.join(__dirname, '../../../private/pupikes-lock/shared');
fs.mkdirSync(path.join(A, 'engine'), { recursive: true }); for (const f of ['corrections.cjs', 'env-file.cjs']) fs.copyFileSync(path.join(SH, f), path.join(A, 'engine', f));
const { Books } = require('../accounting/books.cjs'), C = require('../accounting/engine/corrections.cjs'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-'));
const at = (s) => new Date(s).getTime(), ledger = [{ ts: at('2026-11-05T10:00'), item: 'time', amount: 80, slot: 2, room: null, name: 'Иван' }, { ts: at('2026-12-31T23:24'), item: 'configure', amount: 100, slot: 2, room: null, name: null }, { ts: at('2026-12-31T23:24'), item: 'configure', amount: 100, slot: 2, room: null, name: null }, { ts: at('2027-01-01T09:00'), item: 'printer', amount: 15.5, slot: null, room: null, name: 'Анна' }];
fs.writeFileSync(path.join(dir, C.LEDGER), JSON.stringify({ data: { ledger } })); const raw = fs.readFileSync(path.join(dir, C.LEDGER), 'utf8'), b = new Books(dir);
let n = 0; const ok = (t, f) => { f(); n++; console.log('✓ ' + t); };
try {
  ok('общо, по дни, месеци и години', () => { const v = b.view(); assert.equal(v.total, 295.5); assert.deepEqual(v.byYear.map((x) => [x.k, x.sum]), [['2027', 15.5], ['2026', 280]]); assert.deepEqual(v.byMonth.map((x) => x.k), ['2027-01', '2026-12', '2026-11']); assert.equal(v.byDay[1].n, 2); assert.equal(new Set(v.rows.map((r) => r.key)).size, 4); });
  ok('администраторът поправя, трие само едното от две еднакви и добавя', () => {
    const k = b.view({ text: 'иван' }).rows[0].key; assert(b.edit('admin', k, { amount: '50,5' }).ok); const twin = b.view({ item: 'configure' }).rows; assert(b.remove('admin', twin[0].key).ok); assert.equal(b.view({ item: 'configure' }).rows.length, 1); assert.equal(b.remove('admin', twin[0].key).error, 'gone');
    const r = b.add('admin', { amount: 200, name: 'Петър', item: 'training:programming', ts: at('2026-12-01T12:00'), slot: '' }); assert(r.ok); assert(b.edit('admin', r.key, { amount: 250 }).ok); const v = b.view(); assert.equal(v.total, 416); assert.equal(v.rows.find((e) => e.key === k).was.amount, 80); assert.equal(v.fixed.length, 3);
  });
  ok('лоши стойности не се записват', () => { const k = b.view().rows[0].key; for (const q of [{ amount: '' }, { amount: 'сто' }, { ts: NaN }, { slot: -1 }, { item: '<b>' }]) assert.equal(b.edit('admin', k, q).error, 'bad'); });
  ok('модераторът пише бележки със снимка, но не променя пари', () => {
    const k = b.view().rows[0].key, f = path.join(dir, 'x.png'), bad = path.join(dir, 'y.png'); for (const r of [b.edit('mod', k, { amount: 1 }), b.remove('mod', k), b.add('mod', { amount: 1, ts: Date.now(), item: 'other' }), b.note(null, k, { kind: 'paid' })]) assert.equal(r.error, 'denied');
    fs.copyFileSync(path.join(A, 'icon.png'), f); fs.writeFileSync(bad, 'не е снимка'); assert(b.note('mod', k, { kind: 'check', text: 'виж дали е платено' }).ok); assert(b.note('mod', k, { kind: 'paid', photo: f }).ok); assert.equal(b.note('mod', k, { kind: 'paid', photo: bad }).error, 'photo');
    const notes = b.view({ text: 'ДАЛИ Е ПЛАТЕНО' }).rows[0].notes; assert.equal(notes.length, 2); assert.match(b.photo(notes[1].photo), /^data:image\/png;base64,/); assert.equal(b.photo('../' + C.FILE), '');
  });
  ok('данните на -admin не са пипани и -admin вижда поправените суми', () => { assert.equal(fs.readFileSync(path.join(dir, C.LEDGER), 'utf8'), raw); assert.equal(C.apply(ledger, C.load(dir)).reduce((s, e) => s + e.amount, 0), 416); });
  ok('пароли: сверяват се направо с .env при всяко влизане, смяната важи веднага, нищо не се записва', () => {
    const { Door } = require('../accounting/door.cjs'), { BOOKS } = require('../accounting/engine/env-file.cjs'), env = path.join(dir, '.env'), put = (a, m) => fs.writeFileSync(env, `${BOOKS.ADMIN}=${a}\n${BOOKS.MOD}=${m}\n`); let t = 0; const d = new Door(env, () => t);
    assert.equal(d.ready(), false); assert.equal(d.login('').error, 'none'); put('proba-admin', 'proba-mod'); const files = fs.readdirSync(dir).length; assert.equal(d.login('proba-admin').role, 'admin'); assert.equal(d.login('proba-mod').role, 'mod'); put('nova-parola', ''); assert.equal(d.login('nova-parola').role, 'admin');
    for (const p of ['proba-admin', 'proba-mod', '', 'x']) assert.equal(d.login(p).error, 'wrong'); assert.equal(d.login('x').error, 'wait'); assert.equal(d.login('nova-parola').error, 'wait'); t = 31000; assert(d.login('nova-parola').ok); assert.equal(fs.readdirSync(dir).length, files);
  });
  ok('15 езика с еднакви надписи', () => { const { D, ITEMS, LANGS } = new Function(fs.readFileSync(path.join(A, 'lang.js'), 'utf8') + fs.readFileSync(path.join(A, 'items.js'), 'utf8') + ';return { D, ITEMS, LANGS }')(); assert.equal(LANGS.length, 15); for (const [l] of LANGS) { assert.deepEqual(Object.keys(D[l]), Object.keys(D.bg)); assert.deepEqual(Object.keys(ITEMS[l]), Object.keys(ITEMS.bg)); for (const k in D.bg) assert.deepEqual(D[l][k].match(/\{\w+\}/g), D.bg[k].match(/\{\w+\}/g), l + ' ' + k); } });
  ok('Manager я показва само на компютъра на администратора', () => { const M = require('../manager/apps.cjs'), has = () => M.here(dir).some((a) => a.id === 'pupikes-accounting'); assert(!has()); fs.mkdirSync(path.join(dir, 'Pupikes-Lock')); fs.writeFileSync(path.join(dir, 'Pupikes-Lock/access.json'), '{}'); assert(has()); });
  console.log(n + ' минаха');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
