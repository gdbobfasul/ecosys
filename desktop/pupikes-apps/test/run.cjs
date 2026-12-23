// Version: 1.0252
// node test/run.cjs — проверява логиката на Manager, Organizer и Learn без прозорци. Работи само във временна папка.
// Преди това веднъж: node build.cjs learn --prepare
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const assert = require('assert');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pupikes-apps-'));
const put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); return f; };
const tree = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => path.relative(d, f) + ':' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex'));
let n = 0, bad = 0; const ok = async (name, fn) => { try { await fn(); n++; console.log('✓ ' + name); } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + (e.stack || e)); } };

(async () => {
  const E = require('../organizer/engine.cjs'), A = T + '/A', B = T + '/B', out = T + '/out', J = T + '/j/1.jsonl';
  const long = Array.from({ length: 60 }, (_, i) => 'дума' + i).join(' ');
  put(A + '/a.txt', 'еднакво'); put(A + '/под/много дълго име.txt', 'еднакво'); put(B + '/c.txt', 'еднакво'); put(B + '/друг.txt', 'различн'); put(A + '/празен1', ''); put(A + '/празен2', '');
  put(A + '/писмо.md', long); put(B + '/писмо-2.md', long + ' добавка'); put(B + '/чуждо.md', long.replace(/дума/g, 'нещо'));
  const before = [tree(A), tree(B)];
  await ok('organizer: еднаквите се намират, прегледът не мести нищо', async () => {
    const r = await E.scan({ dirs: [A, B, A + '/под'], out, mode: 'exact' });
    assert.equal(r.groups.length, 1); assert.equal(r.groups[0].length, 3); assert.equal(new Set(r.groups[0].map((x) => x.from)).size, 3);
    assert.deepEqual([tree(A), tree(B)], before); assert(!fs.existsSync(out));
    assert.match(r.groups[0][0].to, /A-под[\\/]много дълго име-1\.txt$/);
  });
  await ok('organizer: местене и връщане оставят всичко както е било', async () => {
    const r = await E.scan({ dirs: [A, B], out, mode: 'exact' }), m = await E.apply(r.groups.flat(), J);
    assert.equal(m.done, 3); assert.equal(m.errors.length, 0); assert.equal(tree(out).length, 3); assert(!fs.existsSync(A + '/a.txt'));
    const u = await E.undo(J); assert.equal(u.done, 3); assert.deepEqual([tree(A), tree(B)], before); assert(!fs.existsSync(J));
  });
  await ok('organizer: връщането не презаписва нов файл на старото място', async () => {
    const r = await E.scan({ dirs: [A, B], out, mode: 'exact' }); await E.apply(r.groups.flat(), J);
    put(A + '/a.txt', 'нов'); const u = await E.undo(J);
    assert.equal(u.done, 2); assert.equal(u.errors.length, 1); assert.equal(fs.readFileSync(A + '/a.txt', 'utf8'), 'нов'); assert(fs.existsSync(J));
    fs.unlinkSync(A + '/a.txt'); assert.equal((await E.undo(J)).done, 1); assert.deepEqual([tree(A), tree(B)], before);
  });
  await ok('organizer: подобните текстове се намират, чуждите не', async () => {
    const r = await E.scan({ dirs: [A, B], out, mode: 'similar' });
    assert.equal(r.groups.length, 1); assert.deepEqual(r.groups[0].map((x) => path.basename(x.from)).sort(), ['писмо-2.md', 'писмо.md']);
  });

  const M = require('../manager/apps.cjs'), club = M.APPS[0], send = M.APPS.find((a) => a.id === 'pupikes-sendto');
  await ok('manager: намира инсталирана програма от регистъра', async () => {
    const exe = put(T + '/prog/Pupikes-Club-Manager.exe', 'x'), dir = path.dirname(exe);
    const list = M.parseUninstall('HKEY_CURRENT_USER\\X\\{1}\r\n    DisplayName    REG_SZ    Pupikes-Club-Manager 1.0.2\r\n    UninstallString    REG_SZ    "' + dir + '\\Uninstall.exe" /currentuser\r\n    DisplayIcon    REG_SZ    ' + dir + '\\Pupikes-Club-Manager.exe,0\r\n\r\nHKEY_CURRENT_USER\\X\\{2}\r\n    DisplayName    REG_SZ    Друго\r\n');
    assert.equal(list.length, 2); assert.equal(path.resolve(M.installedExe(list, club)), path.resolve(exe)); assert.equal(M.installedExe(list, send), null);
  });
  await ok('manager: portable — първо собствената папка, после най-новата', async () => {
    put(T + '/d1/PupikesSendTo-1.0.2-portable.exe', 'x'); put(T + '/d1/PupikesSendTo-1.0.10-portable.exe', 'x'); put(T + '/d1/Pupikes-Desk-portable.exe', 'x');
    assert.match(M.portableExe([T + '/d1'], send), /1\.0\.10/);
    put(T + '/own/PupikesSendTo-portable.exe', 'x'); assert.match(M.portableExe([T + '/own', T + '/d1'], send), /own/);
  });
  await ok('manager: тегли, проверява отпечатъка и отказва повреден или липсващ файл', async () => {
    const data = crypto.randomBytes(300000), sha = crypto.createHash('sha256').update(data).digest('hex');
    const win = { 'pupikes-sendto': { setup: { file: 's.exe', size: data.length, sha256: sha } }, 'pupikes-lock': { setup: { file: 's.exe', size: data.length, sha256: '0'.repeat(64) } }, 'pupikes-desk': { setup: { file: '..\\x.exe', sha256: sha } } };
    const srv = http.createServer((q, r) => { if (q.url.startsWith('/updates.json')) r.end(JSON.stringify({ windows: win })); else if (q.url === '/s.exe') r.end(data); else { r.statusCode = 404; r.end(); } });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const o = { site: 'http://127.0.0.1:' + srv.address().port + '/' };
    try {
      const seen = []; const f = await M.download(send, T + '/dl', (p) => seen.push(p), o);
      assert(fs.readFileSync(f).equals(data)); assert.equal(seen.at(-1), 100);
      await assert.rejects(M.download(club, T + '/dl', () => {}, o), { code: 'damaged' });
      await assert.rejects(M.download(M.APPS.find((a) => a.id === 'pupikes-desk'), T + '/dl', () => {}, o), { code: 'missing' });
      await assert.rejects(M.download(M.APPS.find((a) => a.id === 'pupikes-chat'), T + '/dl', () => {}, o), { code: 'missing' });
      assert.deepEqual(fs.readdirSync(T + '/dl'), ['PupikesSendTo-Setup.exe']);
    } finally { srv.close(); }
    await assert.rejects(M.download(send, T + '/dl2', () => {}, o), { code: 'offline' });
  });
  await ok('manager: пуснатата програма не наследява средата на Manager', async () => {
    const e = M.cleanEnv({ PORTABLE_EXECUTABLE_FILE: 'm', PORTABLE_EXECUTABLE_DIR: 'd', ELECTRON_RUN_AS_NODE: '1', PATH: 'p' }); assert.deepEqual(e, { PATH: 'p' });
  });

  const S = require('../learn/operator/store.cjs'), { Lessons, toUrl } = require('../learn/student/logic.cjs');
  const { LockServer } = require('../learn/engine/master/server.cjs'), WebSocket = require('../learn/node_modules/ws');
  const L = require('../../../private/pupikes-lock/master/learn-link.cjs'), CRS = require('../learn/engine/shared/courses.cjs'), SCH = require('../learn/engine/shared/schedule.cjs'), MODEL = require('../learn/engine/shared/model.cjs');
  const clubF = put(T + '/club/clients.json', JSON.stringify({ computers: { 'PK-1': { code: 'PK-1', seq: 1, name: 'маса 1', kind: 'office', slot: 2 } }, enrollments: [{ id: 5, name: 'Анна', course: 'english', code: 'PK-1', slot: 2, endTs: Date.now() + 9e9 }], enrollSeq: 5, ledger: [{ item: 'training:english', amount: 8500 }, { item: 'time', amount: 150 }] })), learnF = T + '/learn/learn.json';
  await ok('learn: взема обученията от клуба, без да пипа файла му; пази копие', async () => {
    const was = fs.readFileSync(clubF, 'utf8'), st = S.load(learnF, clubF);
    assert.equal(st.enrollments[0].name, 'Анна'); assert.deepEqual(st.ledger.map((x) => x.item), ['training:english']); assert.equal(fs.readFileSync(clubF, 'utf8'), was);
    S.save(learnF, st); S.save(learnF, st); fs.writeFileSync(learnF, '{счупен'); assert.equal(S.load(learnF, clubF).enrollments.length, 1);
    assert(fs.readdirSync(path.dirname(learnF)).some((f) => f.includes('.broken-')));
  });
  await ok('learn: адресът на преподавателя', async () => { assert.equal(toUrl('192.168.1.5'), 'ws://192.168.1.5:7713/'); assert.equal(toUrl(' pc-1:9000 '), 'ws://pc-1:9000/'); assert.equal(toUrl('wss://x.bg/l/'), 'wss://x.bg/l/'); assert.equal(toUrl('два реда'), null); assert.equal(toUrl(''), null); });
  await ok('learn: шестима записани → урокът стига до курсиста в часа, отговорът се връща; два курса не се бият', async () => {
    const srv = new LockServer({ store: {}, saveStore() {}, installBridge: {}, aiLauncher: {} }).start(0); await new Promise((r) => srv.wss.once('listening', r));
    const g = CRS.nextStart(), all = [], les = new Lessons();
    const ws = new WebSocket('ws://127.0.0.1:' + srv.wss.address().port); ws.on('message', (b) => { const m = JSON.parse(b); all.push(m); if (m.type === 'course-data') les.set(m); });
    try {
      await new Promise((r) => ws.on('open', r)); ws.send(JSON.stringify({ type: 'hello', code: 'PL-1', host: 'дом', status: 'active' }));
      await wait(() => all.some((m) => m.type === 'welcome')); assert.equal(srv.list()[0].status, 'active');
      for (let i = 0; i < 6; i++) for (const c of ['english', 'programming']) assert(srv.cmd({ action: 'enroll', name: 'к' + i, payload: { course: c, period: 'm3', groupStart: g, code: i ? undefined : 'PL-1' } }).ok);
      await wait(() => Object.values(les.courses).filter((x) => x.active).length === 2);
      const seen = new Set(); let first = null;
      for (let h = 0, base = new Date(g + 'T00:30:00').getTime(); h < 24 * 21; h++) { const l = les.due(base + h * 36e5); if (l) { seen.add(l.course); first = first || l; assert(l.lesson && l.lesson.slides.length); } }
      assert.deepEqual([...seen].sort(), ['english', 'programming']);
      ws.send(JSON.stringify({ type: 'train-answer', course: first.course, dateKey: first.date, lessonNo: first.no, text: 'готово' })); await wait(() => srv.answers().length === 1); assert.equal(srv.answers()[0].text, 'готово');
    } finally { ws.close(); srv.stop(); }
  });
  await ok('клуб: познава платилия от Learn, не заключва в часа му, не праща уроци, пази старите записи', async () => {
    const sent = [], srv = new LockServer({ store: JSON.parse(fs.readFileSync(clubF, 'utf8')), saveStore() {}, installBridge: {}, aiLauncher: {}, lessons: false }); srv._send = (c, m) => sent.push([c, m.type]);
    const g = CRS.nextStart(), day = new Date(g + 'T00:30:00').getTime(); let at = null;
    for (let h = 0; h < 24 * 14 && !at; h++) { const b = SCH.blockAt(SCH.DEFAULT_SCHEDULE, day + h * 36e5, new Set()); if (b && b.course === 'programming') at = day + h * 36e5; }
    const f = put(T + '/l2/learn.json', JSON.stringify({ enrollments: [{ id: 9, name: 'Борис', course: 'programming', code: 'PK-1', slot: null, groupStart: g, endTs: at + 9e9 }, { id: 3, name: 'стар', course: 'ai', code: 'PK-1', endTs: 1 }] })), sync = L.link(srv, f);
    const pc = srv.store.computers['PK-1'], locked = () => MODEL.shouldLock(pc, MODEL.lockContext(srv.store, pc, at));
    assert.equal(locked(), true); assert.equal(sync(), true); assert.equal(locked(), false); assert.equal(sync(), false);
    assert.deepEqual(srv.store.enrollments.map((e) => [e.name, e.slot]), [['Борис', 2]]); assert.equal(srv.store.enrollmentsBeforeLearn[0].name, 'Анна');
    srv._pushCourseData('PK-1', srv.store.enrollments[0]); assert.deepEqual(sent, [['PK-1', 'enroll-remove'], ['PK-1', 'enroll']]);
    assert.equal(L.link(srv, T + '/няма.json')(), false);
  });
  fs.rmSync(T, { recursive: true, force: true });
  console.log((bad ? '✗ ' : '✓ ') + n + ' минаха, ' + bad + ' не'); process.exit(bad ? 1 : 0);
})();
async function wait(f) { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('не дочаках: ' + f); }
