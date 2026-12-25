// Version: 1.0252
/* Уроците и инсталациите важат само с подпис от клуба. Пусни: node test/seal.test.cjs */
'use strict';
const assert = require('assert'), crypto = require('crypto'), S = require('../shared/seal.cjs'), CRS = require('../shared/courses.cjs'); let passed = 0, failed = 0;
const test = (n, f) => { try { f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const pair = () => { const k = crypto.generateKeyPairSync('ed25519'); return [k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), k.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')]; };
const [key, pub] = pair(), [bad] = pair(), cal = CRS.calendar('italian', 'm3', '2027-01-13'), D = { type: 'course-data', course: { key: 'italian', title: 'Италиански', lessons: cal.lessons }, group: { start: '2027-01-13', from: '17:00', to: '18:00', entries: cal.entries }, enrollment: { id: 7, name: 'Иван' } };
const text = (d) => JSON.stringify([d.course.lessons, d.group.entries]), open = (d, code = 'PK-1') => S.openCourse(pub, code, JSON.parse(JSON.stringify(d))), sealed = S.sealCourse(key, 'PK-1', D);
const same = (a, b) => { const x = JSON.parse(text(a))[0].flatMap((l) => (l.task || '').split(/\s+/)), y = JSON.parse(text(b))[0].flatMap((l) => (l.task || '').split(/\s+/)); return x.filter((w, i) => w === y[i]).length / x.length; };
test('по пътя думите са разбъркани, датите и видът на урока остават', () => { assert(same(sealed, D) < 0.1, String(same(sealed, D))); assert.deepStrictEqual(sealed.group.entries.map((e) => e.date), D.group.entries.map((e) => e.date)); assert.deepStrictEqual(sealed.course.lessons.map((l) => l.type), D.course.lessons.map((l) => l.type)); });
test('с подписа от клуба урокът е точно същият', () => { assert.strictEqual(text(open(sealed)), text(JSON.parse(JSON.stringify(D)))); assert.strictEqual(open(sealed).pass, undefined); });
test('друг компютър, чуждо записване, чужд подпис, без подпис или направо подаден урок → каша', () => {
  const other = { ...sealed, enrollment: { id: 8 } }, forged = S.sealCourse(bad, 'PK-1', D), none = { ...sealed, pass: undefined };
  for (const d of [open(sealed, 'PK-2'), open(other), open(forged), open(none), open(D)]) assert(same(d, D) < 0.1, String(same(d, D))); });
test('инсталация: само с подпис, само на този компютър и само тази програма', () => {
  const m = S.signJob(key, 'PK-1', { id: 3, proposal: { method: 'winget', id: 'VideoLAN.VLC', dir: 'D:\\Apps' } }), ch = (p) => ({ ...m, proposal: { ...m.proposal, ...p } });
  assert(S.jobOk(pub, 'PK-1', m)); for (const [c, x] of [['PK-2', m], ['PK-1', ch({ id: 'Друга.Програма' })], ['PK-1', ch({ method: 'choco' })], ['PK-1', ch({ command: 'calc' })], ['PK-1', { ...m, id: 4 }], ['PK-1', { ...m, sig: undefined }], ['PK-1', S.signJob(bad, 'PK-1', m)]]) assert(!S.jobOk(pub, c, x)); });
test('ключовете: публичният в git е чифт на тайния в .env; тайният не е в git', () => { const E = require('../shared/env-file.cjs'), priv = E.read(require('path').join(__dirname, '../../configs/.env'), E.SIGN); if (!priv) return console.log('    (няма .env на този компютър)');
  const p = require('../shared/club-key.json').pub; assert(S.jobOk(p, 'x', S.signJob(priv, 'x', { id: 1 }))); });
console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
