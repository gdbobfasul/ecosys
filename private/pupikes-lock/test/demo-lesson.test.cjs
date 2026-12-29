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
  await test('смяна на езика: отвореният примерен урок идва пак на новия език, със същия номер', async () => {
    s._demoMs = 60000; const r = s.cmd({ action: 'demo', code, payload: { course: 'programming' } }); await z(100); const titles = new Set();
    for (const [lang, id] of [['de', r.id], ['ja', r.id], ['ar'], ['ru']]) { got.length = 0; say({ type: 'lang', lang, id }); await z(400); const m = last('course-data'); assert(m, lang); const x = SEAL.openCourse(PUB, code, m); assert.strictEqual(x.enrollment.id, r.id); assert.strictEqual(x.lang, lang); titles.add(x.course.lessons[0].title); }
    assert.strictEqual(titles.size, 4); assert(!s.store.enrollments.length);
    const r2 = s.cmd({ action: 'demo', code, payload: { course: 'ai' } }); await z(100); assert.deepStrictEqual(last('courses').ids, [r2.id]);
  });
  await test('избран урок: 219-ият ден от двегодишния курс, практикум и изпит; номерът е този от списъка', async () => {
    const all = s.cmd({ action: 'demoList', payload: { course: 'programming', period: 'y2', lang: 'bg' } }); assert(all.ok && all.list.length > 312); const exam = all.list.find((x) => /^(ТЕСТ|ИЗПИТ|ЗАЩИТА)/.test(x.title)), week = all.list.find((x) => /практикум/i.test(x.title));
    for (const x of [all.list[218], week, exam, all.list[all.list.length - 1]]) { assert(x); got.length = 0; const r = s.cmd({ action: 'demo', code, payload: { course: 'programming', period: 'y2', no: x.no } }); assert(r.ok, r.error); await z(400); const L = new Lessons(); L.set(SEAL.openCourse(PUB, code, last('course-data'))); const l = L.due(Date.now()); assert.strictEqual(l.no, x.no); say({ type: 'lang', lang: 'bg', id: r.id }); await z(300); L.set(SEAL.openCourse(PUB, code, last('course-data'))); assert.strictEqual(L.open(String(r.id), Date.now()).lesson.title, x.title); }
    assert.strictEqual(all.list[218].no, 219); assert.strictEqual(all.list[0].full, true); assert.strictEqual(exam.full, false); assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'programming', no: 99999 } }).ok, false);
  });
  await test('примерен урок на самия администраторски компютър (№1): идва подписан, езикът му се сменя, нищо не се записва', async () => {
    const own = []; s.onOwnLesson = (m, demo) => own.push([m, demo]); const was = JSON.stringify([s.store.enrollments, s.store.answers, s.store.ledger]), r = s.cmd({ action: 'demo', code: 'ADMIN', payload: { course: 'programming', period: 'y2', no: 1 } }); assert(r.ok, r.error);
    const open = () => SEAL.openCourse(PUB, 'ADMIN', own.filter(([m]) => m.type === 'course-data').pop()[0]), L = new Lessons(); assert(own[0][0].type === 'courses' && own[0][1] && own[0][0].ids.includes(r.id)); L.set(open()); assert.strictEqual(L.due(Date.now()).no, 1);
    s.ownLang({ type: 'lang', lang: 'ru', id: r.id }); assert.strictEqual(open().lang, 'ru'); assert.strictEqual(open().enrollment.id, r.id); assert.strictEqual(JSON.stringify([s.store.enrollments, s.store.answers, s.store.ledger]), was);
  });
  await test('непознат курс и изключен компютър: ясен отказ', async () => { assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'няма' } }).ok, false); ws.close(); await z(150); assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'ai' } }).error, 'offline'); });
  s.stop(); console.log(`\n== Общо: ${n} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
