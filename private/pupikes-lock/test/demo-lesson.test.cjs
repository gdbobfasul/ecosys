// Version: 1.0253
/* Примерен урок: отваря се веднага в програмата на курсиста, без записване, плащане и отговори. node test/demo-lesson.test.cjs */
'use strict';
const assert = require('assert'), crypto = require('crypto'), WebSocket = require('ws'), { LockServer } = require('../master/server.cjs'), SEAL = require('../shared/seal.cjs'), CRS = require('../shared/courses.cjs'), { Lessons } = require('../../../desktop/pupikes-apps/install-n-learn/student/logic.cjs');
let n = 0, bad = 0; const test = async (t, f) => { try { await f(); n++; console.log('  ✓ ' + t); } catch (e) { bad++; console.log('  ✗ ' + t + ' — ' + e.stack); } };
(async () => {
  const k = crypto.generateKeyPairSync('ed25519'), KEY = k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PUB = k.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), code = 'PK-DDDD-0003';
  const s = new LockServer({ store: {}, lessons: false, places: true, signKey: () => KEY }).start(0, '127.0.0.1'); s._demoMs = 300; s.sitePics = { all: () => true }; await new Promise((r) => s.wss.once('listening', r));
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
    for (const x of [all.list[218], week, exam, all.list[all.list.length - 1]]) { assert(x); got.length = 0; const r = s.cmd({ action: 'demo', code, payload: { course: 'programming', period: 'y2', no: x.no } }); assert(r.ok, r.error); await z(400); const L = new Lessons(); L.set(SEAL.openCourse(PUB, code, last('course-data'))); const l = L.due(Date.now()); assert.strictEqual(l.no, x.no); say({ type: 'lang', lang: 'bg', id: r.id }); const title = () => { L.set(SEAL.openCourse(PUB, code, last('course-data'))); return L.open(String(r.id), Date.now()).lesson.title; }; for (let i = 0; i < 50 && title() !== x.title; i++) await z(100); assert.strictEqual(title(), x.title); }
    assert.strictEqual(all.list[218].no, 219); assert.strictEqual(all.list[0].full, true); assert.strictEqual(exam.full, false); assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'programming', no: 99999 } }).ok, false);
  });
  await test('примерен урок на самия администраторски компютър (№1): идва подписан, езикът му се сменя, нищо не се записва', async () => {
    const own = []; s.onOwnLesson = (m, demo) => own.push([m, demo]); const was = JSON.stringify([s.store.enrollments, s.store.answers, s.store.ledger]), r = s.cmd({ action: 'demo', code: 'ADMIN', payload: { course: 'programming', period: 'y2', no: 1 } }); assert(r.ok, r.error);
    const open = () => SEAL.openCourse(PUB, 'ADMIN', own.filter(([m]) => m.type === 'course-data').pop()[0]), L = new Lessons(); assert(own[0][0].type === 'courses' && own[0][1] && own[0][0].ids.includes(r.id)); L.set(open()); assert.strictEqual(L.due(Date.now()).no, 1);
    s.ownLang({ type: 'lang', lang: 'ru', id: r.id }); assert.strictEqual(open().lang, 'ru'); assert.strictEqual(open().enrollment.id, r.id); assert.strictEqual(JSON.stringify([s.store.enrollments, s.store.answers, s.store.ledger]), was);
  });
  await test('ненаписан урок: показва събраното от ИИ, само в примерния урок', async () => {
    const fs = require('fs'), os = require('os'), path = require('path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zap-')), key = CRS.contentKey('programming', 'y2'), l = CRS.courseByKey(key).lessons.find((x) => !x.full && x.type !== 'exam'), before = JSON.stringify(l), d = path.join(dir, key, l.id); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'zapiski.md'), '# Т\n## Първа\n- **едно** `две`\n- три\n### Код\n```\nconst a = 1;\n```\n## Втора\nтекст'); fs.writeFileSync(path.join(d, 'danni.json'), JSON.stringify({ photos: [{ id: 'kotka', caption: 'Котка', lic: 'CC0' }] }));
    process.env.PL_NOTES = dir; try {
      const a = s.cmd({ action: 'demoList', payload: { course: 'programming', period: 'y2', lang: 'bg' } }), x = a.list.filter((y) => y.title.startsWith('📝 ')); assert.strictEqual(x.length, 1);
      got.length = 0; assert(s.cmd({ action: 'demo', code, payload: { course: 'programming', period: 'y2', no: x[0].no } }).ok); await z(150);
      const sl = s._demoCourse('programming', 'y2', 'bg', 1, 1).course.lessons.find((y) => y.id === l.id).slides; assert.deepStrictEqual(sl.map((y) => y.title), ['Първа', 'Втора']); assert.deepStrictEqual(sl[0].blocks.map((b) => b.type), ['bullets', 'text', 'code', 'image']); assert.deepStrictEqual(sl[0].blocks[0].items, ['едно две', 'три']); assert.strictEqual(sl[0].blocks[3].id, 'n-' + l.id + '-kotka');
      assert.strictEqual(JSON.stringify(l), before);
    } finally { delete process.env.PL_NOTES; fs.rmSync(dir, { recursive: true, force: true }); }
  });
  await test('отметка само ако и снимките са на сайта: чете началото на пакета, без интернет помни последното', async () => {
    const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { SitePics } = require('../master/site-pics.cjs'), file = path.join(os.tmpdir(), 'site-pics-' + process.pid + '.json'); let ids = ['kotka'], asked = 0;
    const pack = () => { const h = Buffer.from(JSON.stringify(Object.fromEntries(ids.map((x) => [x, [0, 3, 'ж', 'CC0']])))), n = Buffer.alloc(4); n.writeUInt32LE(h.length); return Buffer.concat([Buffer.from('PUPICS1\n'), n, h, Buffer.alloc(500000)]); };
    const web = http.createServer((q, r) => { const b = pack(); if (q.url.startsWith('/lesson-pics.json')) return r.end(JSON.stringify({ programming: { file: 'p.pack', sha256: crypto.createHash('sha256').update(b).digest('hex'), size: b.length } })); const [a, z] = /bytes=(\d+)-(\d+)/.exec(q.headers.range).slice(1).map(Number); asked += z - a + 1; r.writeHead(206); r.end(b.subarray(a, z + 1)); }); await new Promise((r) => web.listen(0, '127.0.0.1', r));
    const o = { file, site: 'http://127.0.0.1:' + web.address().port + '/', every: 0 }, p = new SitePics(o), sl = [{ blocks: [{ type: 'image', id: 'kotka' }, { type: 'pics', items: [{ id: 'kuche' }] }] }];
    try { assert(!p.all('programming', sl) && p.all('programming', [{ blocks: [{ type: 'text', text: 'а' }] }])); await p.fresh(); assert(!p.all('programming', sl)); ids.push('kuche'); await p.fresh(); assert(p.all('programming', sl)); assert(!p.all('english', sl)); assert(asked < 1000); web.closeAllConnections(); web.close(); await p.fresh(); assert(p.all('programming', sl)); assert(new SitePics(o).all('programming', sl)); }
    finally { web.close(); fs.rmSync(file, { force: true }); }
    const f = path.join(os.tmpdir(), 'gotovi-p-' + process.pid + '.json'), L = CRS.courseByKey('programming').lessons.find((l) => l.full && JSON.stringify(l.slides).includes('"type":"image"')); fs.writeFileSync(f, JSON.stringify([L.id])); process.env.PL_FINAL = f; const n = () => s.cmd({ action: 'demoList', payload: { course: 'programming', period: 'y2', lang: 'bg' } }).list.filter((x) => x.mark === 2).length;
    try { s.sitePics = { all: () => false }; assert.strictEqual(n(), 0); s.sitePics = { all: () => true }; assert.strictEqual(n(), 1); } finally { delete process.env.PL_FINAL; fs.rmSync(f, { force: true }); }
  });
  await test('отметка в списъка: само окончателно готовите уроци; събота и неделя само с готови части за цялата седмица', async () => {
    const fs = require('fs'), os = require('os'), path = require('path'), f = path.join(os.tmpdir(), 'gotovi-' + process.pid + '.json'), list = () => s.cmd({ action: 'demoList', payload: { course: 'programming', period: 'y2', lang: 'bg' } }).list;
    try {
      delete process.env.PL_FINAL; assert(!list().some((x) => x.mark === 2)); process.env.PL_FINAL = f; const L = CRS.courseByKey(CRS.contentKey('programming', 'y2')).lessons;
      fs.writeFileSync(f, JSON.stringify([L[0].id])); assert.deepStrictEqual(list().filter((x) => x.mark === 2).map((x) => x.title), [L[0].title]);
      const all = L.filter((x) => x.full).map((x) => x.id); fs.writeFileSync(f, JSON.stringify(all.map((i) => i + '-sat'))); const sat = list().filter((x) => x.mark === 2); assert(sat.length > 5 && sat.every((x) => x.full));
      fs.writeFileSync(f, JSON.stringify(all.slice(1).map((i) => i + '-sat'))); assert.strictEqual(list().filter((x) => x.mark === 2).length, sat.length - 1);
    } finally { delete process.env.PL_FINAL; fs.rmSync(f, { force: true }); }
  });
  await test('отметка на целия курс: само когато всеки ден в него е окончателно готов', async () => {
    const fs = require('fs'), os = require('os'), path = require('path'), f = path.join(os.tmpdir(), 'gotovi-c-' + process.pid + '.json'), done = () => s.cmd({ action: 'demoDone' }).marks['programming|m3'] || 0, c = CRS.courseByKey(CRS.contentKey('programming', 'm3'));
    try {
      process.env.PL_FINAL = f; const LL = require('../shared/lesson-langs.cjs'), d = LL.data('bg').courses.find((x) => x.key === c.key), sl = [{ title: 'а', blocks: [{ type: 'text', text: 'б' }] }], L = d.lessons, keep = [d.parts, L.map((l) => l.full)]; d.parts = Object.fromEntries(L.map((l) => [l.n, { sat: { slides: sl, task: 'т', full: true }, sun: { slides: sl, task: 'т', full: true } }])); L.forEach((l) => { if (l.type !== 'exam') l.full = true; });
      try { const all = L.flatMap((l) => [l.id, l.id + '-sat', l.id + '-sun']); fs.writeFileSync(f, JSON.stringify(all)); assert.strictEqual(done(), 2); fs.writeFileSync(f, JSON.stringify(all.filter((x) => x !== L[4].id + '-sun'))); assert.strictEqual(done(), 1); fs.writeFileSync(f, JSON.stringify(all.filter((x) => x !== L.at(-1).id))); assert.strictEqual(done(), 1); L[4].full = false; assert.strictEqual(done(), 0); L[4].full = true; s.sitePics = { all: () => false }; assert.strictEqual(done(), 0); s.sitePics = { all: () => true }; } finally { d.parts = keep[0]; L.forEach((l, i) => { l.full = keep[1][i]; }); }
    } finally { delete process.env.PL_FINAL; fs.rmSync(f, { force: true }); }
  });
  await test('непознат курс и изключен компютър: ясен отказ', async () => { assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'няма' } }).ok, false); ws.close(); await z(150); assert.strictEqual(s.cmd({ action: 'demo', code, payload: { course: 'ai' } }).error, 'offline'); });
  s.stop(); console.log(`\n== Общо: ${n} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
