// Version: 1.0253
/* Примерен урок: отваря се веднага в програмата на курсиста, без записване, плащане и отговори. node test/demo-lesson.test.cjs */
'use strict';
const assert = require('assert'), crypto = require('crypto'), WebSocket = require('ws'), { LockServer } = require('../master/server.cjs'), SEAL = require('../shared/seal.cjs'), CRS = require('../shared/courses.cjs'), { Lessons } = require('../../../desktop/pupikes-apps/install-n-learn/student/logic.cjs');
let n = 0, bad = 0; const test = async (t, f) => { try { await f(); n++; console.log('  ✓ ' + t); } catch (e) { bad++; console.log('  ✗ ' + t + ' — ' + e.stack); } };
(async () => {
  const k = crypto.generateKeyPairSync('ed25519'), KEY = k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PUB = k.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), code = 'PK-DDDD-0003';
  const s = new LockServer({ store: {}, lessons: false, places: true, signKey: () => KEY }).start(0, '127.0.0.1'); s._demoMs = 300; await new Promise((r) => s.wss.once('listening', r));
  const got = [], ws = new WebSocket('ws://127.0.0.1:' + s.wss.address().port), z = (ms) => new Promise((r) => setTimeout(r, ms)), last = (t) => got.filter((m) => m.type === t).pop(); ws.on('message', (b) => got.push(JSON.parse(b))); await new Promise((r) => ws.on('open', r));
  const say = (m) => ws.send(JSON.stringify(m)); say({ type: 'hello', code, host: 'x', want: 'office', pair: false, status: 'expired' }); await z(150); s.cmd({ action: 'assign', code, kind: 'office', slot: 3 }); say({ type: 'hello', code, host: 'x', want: 'office', pair: false, status: 'expired' }); await z(150);
  for (const course of CRS.COURSES) await test(course + ': урокът се отваря веднага, с упражнения', async () => {
    got.length = 0; const was = JSON.stringify([s.store.enrollments, s.store.groups, s.store.ledger, s.store.payments]), r = s.cmd({ action: 'demo', code, payload: { course } }); assert(r.ok, r.error); await z(100);
    const L = new Lessons(); L.set(SEAL.openCourse(PUB, code, last('course-data'))); const l = L.due(Date.now()); assert(l && l.lesson.slides.length && l.lesson.ex.length); assert(l.no <= 8); assert(CRS.courseByKey(course).lessons.some((x) => x.title === l.lesson.title)); if (course === 'programming') assert.strictEqual(l.no, 1);
    assert.strictEqual(JSON.stringify([s.store.enrollments, s.store.groups, s.store.ledger, s.store.payments]), was);
    assert(last('unlock')); const a = (s.store.answers || []).length; say({ type: 'train-answer', id: r.id, text: 'проба', course }); await z(300); assert.strictEqual((s.store.answers || []).length, a); assert(!last('courses').ids.includes(r.id));
  });
  await test('непознат курс и изключен компютър: ясен отказ', async () => { assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'няма' } }).ok, false); ws.close(); await z(150); assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'ai' } }).error, 'offline'); });
  s.stop(); console.log(`\n== Общо: ${n} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
