// Version: 1.0253
// node test/run.cjs — проверява логиката на Manager, Organizer, AI и Learn без прозорци. Работи само във временна папка.
// Преди това веднъж: node build.cjs install-n-learn --prepare
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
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

  const M = require('../manager/apps.cjs'), club = M.APPS.find((a) => a.id === 'pupikes-club-client-office'), send = M.APPS.find((a) => a.id === 'pupikes-sendto');
  await ok('manager: намира инсталирана програма от регистъра', async () => {
    const exe = put(T + '/prog/Pupikes-Club-Client-office.exe', 'x'), dir = path.dirname(exe);
    const list = M.parseUninstall('HKEY_CURRENT_USER\\X\\{1}\r\n    DisplayName    REG_SZ    Pupikes-Club-Client-office 1.0.2\r\n    UninstallString    REG_SZ    "' + dir + '\\Uninstall.exe" /currentuser\r\n    DisplayIcon    REG_SZ    ' + dir + '\\Pupikes-Club-Client-office.exe,0\r\n\r\nHKEY_CURRENT_USER\\X\\{2}\r\n    DisplayName    REG_SZ    Друго\r\n');
    assert.equal(list.length, 2); assert.equal(path.resolve(M.installedExe(list, club)), path.resolve(exe)); assert.equal(M.installedExe(list, send), null);
  });
  await ok('manager: версиите на бутоните са инсталираната, на portable файла или на чантата', async () => {
    const pe = (f, a, b, c) => { const x = Buffer.alloc(400); x.set([0xBD, 0x04, 0xEF, 0xFE], 100); x.writeUInt16LE(a, 110); x.writeUInt16LE(b, 108); x.writeUInt16LE(c, 114); return put(f, x); };
    const none = () => Object.fromEntries(M.APPS.map((a) => [a.id, { installed: false, exe: null, version: '' }])), bag = T + '/bagv', f = none();
    pe(bag + '/' + send.exe + '.exe', 1, 0, 11); f[club.id] = { installed: true, exe: 'x', version: '1.0.45' }; f['pupikes-desk'] = { installed: false, exe: pe(T + '/d.exe', 1, 0, 9), version: '' };
    const v = M.versions(f, bag); assert.equal(v[send.id], '1.0.11'); assert.equal(v[club.id], '1.0.45'); assert.equal(v['pupikes-desk'], '1.0.9'); assert.equal(v['pupikes-ai'], '');
    const exe = put(T + '/pv/' + send.was + '.exe', 'x'), r = M.parseUninstall('HKEY_CURRENT_USER\\X\r\n    DisplayName    REG_SZ    PupikesSendTo 1.0.7\r\n    DisplayVersion    REG_SZ    1.0.7\r\n    InstallLocation    REG_SZ    ' + path.dirname(exe));
    assert.equal(M.installedApp(r, send).version, '1.0.7');
  });
  await ok('manager: цялата страница е на 15-те езика', async () => {
    const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8'), html = read('../manager/index.html');
    const { D, NAMES } = new Function(html.slice(html.indexOf('const D'), html.indexOf('// Избраният език')) + ';return { D, NAMES }')();
    const all = fs.readdirSync(path.join(__dirname, '../../../public/translations')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
    assert.equal(all.length, 15); assert.deepEqual(Object.keys(D).sort(), all); assert.deepEqual(Object.keys(NAMES).sort(), all);
    for (const l of all) { assert.deepEqual(Object.keys(D[l]), Object.keys(D.bg), l); for (const k in D[l]) assert(D[l][k].trim(), l + ' ' + k); if (l !== 'bg') assert.notEqual(D[l].failed, D.bg.failed); }
    for (const a of M.APPS) assert(D.bg[a.id], a.id);
    const phone = read('../manager-phone/phone.js'), TXT = new Function(phone.slice(phone.indexOf('var TXT'), phone.indexOf('var box')) + ';return TXT')();
    assert.deepEqual(Object.keys(TXT).sort(), all);
    for (const f of ['update-ui.js', 'app-get-ui.js']) for (const l of ['bg', 'ru', 'uk', 'en', 'de', 'fr', 'es', 'it', 'pt', 'ar', 'hi', 'ja', 'ky', 'zh']) assert.match(read('../../../app-shared/auto-update/' + f), new RegExp('[ {\']' + l + '(-Hant)?\'?:'), f + ' ' + l);
  });
  await ok('manager: неуспешна инсталация казва защо и опитва пак', async () => {
    const bag = path.join(T, 'bag'), none = async () => [], q = { pause: 1, reg: none }; let n = 0; fs.mkdirSync(bag, { recursive: true });
    await assert.rejects(M.install(club, bag, q), (e) => e.code === 'install' && e.why === 'missing' && e.tries === 1);
    const f = put(bag + '/' + club.exe + '.exe', 'това не е програма');
    await assert.rejects(M.install(club, bag, { ...q, onTry: () => n++ }), (e) => e.why === 'blocked' && !!e.detail && e.tries === 3); assert.equal(n, 3);
    if (process.platform !== 'win32') return;
    const sys = (x) => path.join(process.env.SystemRoot, 'System32', x);
    fs.copyFileSync(sys('where.exe'), f); await assert.rejects(M.install(club, bag, q), (e) => e.why === 'exit' && e.detail === '2');   // не разбира /S → код 2
    fs.copyFileSync(sys('whoami.exe'), f); await assert.rejects(M.install(club, bag, q), (e) => e.why === 'exit' && /^\d+$/.test(e.detail));
  });
  await ok('инсталаторът не затваря сам себе си, когато се казва като програмата', async () => {
    const s = fs.readFileSync(path.join(__dirname, '../../../app-shared/installer/setup.nsh'), 'utf8'), kills = s.split(/\r?\n/).filter((l) => /tasklist\.exe|taskkill\.exe/.test(l));
    assert(kills.length >= 3); for (const l of kills) assert.match(l, /PID ne \$R2/); assert.match(s, /GetCurrentProcessId\(\) i \.R2/);
  });
  await ok('manager: бутончето ⟳ проверява, а тегли, инсталира и пуска пак само с „Обнови“', async () => {
    const body = Buffer.from('нова програма'), sha = require('crypto').createHash('sha256').update(body).digest('hex'), dir = T + '/upd', log = []; let have = '1.0.49', hits = 0, want = sha, on = true;
    const get = async (u) => { if (u.includes('updates.json')) return new Response(JSON.stringify({ windows: { [club.id]: { version: '1.0.52', setup: { file: 'X-Setup.exe', size: body.length, sha256: want } } } })); hits++; return new Response(body); };
    const U = require('../manager/update.cjs')({ apps: { launch: async (e) => log.push('пусната ' + e) }, find: async () => ({ [club.id]: { version: have, installed: true } }), dir, get, onState: (_i, s) => log.push(s.status), isRunning: async () => on,
      newer: require('../../../app-shared/auto-update/desktop/pupikes-updater.cjs').isNewer, install: async (a, d, o) => { assert(fs.readFileSync(path.join(d, a.exe + '.exe')).equals(body)); assert.deepEqual(o.args, ['/S', '--updated']); have = '1.0.52'; return 'x.exe'; } });
    assert.equal(await U.update(club), false); await U.check(club); assert.equal(U.state(club.id).status, 'ready'); assert.equal(U.state(club.id).latest, '1.0.52'); assert.equal(hits, 0);
    assert.equal(await U.update(club), true); assert.equal(hits, 1); assert(log.includes('пусната x.exe')); assert.equal(U.state(club.id).status, 'latest'); assert.equal(U.state(club.id).version, '1.0.52'); assert(!fs.existsSync(dir));
    await U.check(club); assert.equal(U.state(club.id).status, 'latest'); have = '1.0.49'; want = 'a'.repeat(64); await U.check(club); assert.equal(await U.update(club), false); assert.equal(have, '1.0.49'); assert.equal(U.state(club.id).status, 'error');
  });
  await ok('manager: носи клиентските програми на клуба, но не и админската', async () => {
    assert(M.APPS.some((a) => a.id === 'pupikes-club-client-home')); assert(!M.APPS.some((a) => /admin|club-manager|pupikes-lock/i.test(a.id + a.name + a.exe)));
    assert(!/release\/admin/.test(fs.readFileSync(path.join(__dirname, '../manager/bundle.cjs'), 'utf8')));
  });
  await ok('manager: клубните програми са по избор, office и home не се слагат заедно', async () => {
    const home = M.APPS.find((a) => a.id === 'pupikes-club-client-home'), f = (...on) => Object.fromEntries(M.APPS.map((a) => [a.id, { exe: on.includes(a) ? 'x' : null }]));
    assert.deepEqual(M.APPS.filter((a) => a.pick), [club, home]); assert.equal(M.rival(home, f()), null); assert.equal(M.rival(home, f(club)), club); assert.equal(M.rival(club, f(home)), home);
    assert.equal(M.rival(home, f(home, club)), null); assert.equal(M.rival(send, f(club)), null);   // старите компютри, където са и двете, продължават да ги пускат
  });
  await ok('manager: portable — първо собствената папка, после най-новата', async () => {
    put(T + '/d1/PupikesSendTo-1.0.2-portable.exe', 'x'); put(T + '/d1/PupikesSendTo-1.0.10-portable.exe', 'x'); put(T + '/d1/Pupikes-Desk-portable.exe', 'x');
    assert.match(M.portableExe([T + '/d1'], send), /1\.0\.10/);
    put(T + '/own/PupikesSendTo-portable.exe', 'x'); assert.match(M.portableExe([T + '/own', T + '/d1'], send), /own/);
  });
  await ok('manager: пуснатата програма не наследява средата на Manager', async () => {
    const e = M.cleanEnv({ PORTABLE_EXECUTABLE_FILE: 'm', PORTABLE_EXECUTABLE_DIR: 'd', ELECTRON_RUN_AS_NODE: '1', PATH: 'p' }); assert.deepEqual(e, { PATH: 'p' });
  });

  const AI = require('../ai/engine.cjs'), http = require('http');
  await ok('ai: прозорецът и отговорите са на 15-те езика', async () => {
    const L = require('../ai/langs.js'), all = Object.keys(L.NAMES), html = fs.readFileSync(path.join(__dirname, '../ai/index.html'), 'utf8'), s = html.indexOf('const D = {'), D = Object.assign(new Function(html.slice(s, html.indexOf('\n};', s) + 3) + 'return D;')(), L.MORE);
    assert.equal(all.length, 15); for (const [l, x] of Object.entries(L.W)) assert.equal(x.split('\n').length, L.KEYS.length, l);
    for (const l of all) { for (const k in D.bg) for (const v of typeof D.bg[k] === 'object' ? Object.keys(D.bg[k]).map((j) => D[l][k][j]) : [D[l][k]]) assert(v && v.trim(), l + ' ' + k); assert.match(AI.system(l).content, l === 'en' ? /English/ : /^Answer in (?!English)/); }
    assert.equal(L.pickLang('zh-TW'), 'zh-Hant'); assert.equal(L.pickLang('es-MX'), 'es-MX'); assert.equal(L.pickLang('es-ES'), 'es'); assert.equal(L.pickLang('de-AT'), 'de'); assert.equal(L.pickLang('sv'), 'en');
  });
  await ok('ai: моделът и дискът се избират според компютъра', async () => {
    const r = (vram, ram, use) => AI.recommend({ vram, ram }, use).name;
    assert.deepEqual([r(24, 40), r(16, 16), r(12, 16), r(8, 16), r(4, 8), r(0, 32), r(0, 16), r(0, 8), r(0, 4)], ['Qwen 3.8 27B', 'Gemma 4 12B', 'Gemma 4 12B', 'Qwen 3.5 9B', 'Qwen 3.5 4B', 'Qwen 3.5 9B', 'Qwen 3.5 4B', 'Qwen 3.5 2B', 'Qwen 3.5 0.8B']);
    assert.deepEqual(AI.USES.map((u) => r(24, 40, u)), ['Qwen 3.8 27B', 'Qwen 3 Coder 30B', 'Qwen 3.8 27B', 'Gemma 4 26B', 'Qwen 3.8 27B']); assert.deepEqual([r(16, 32, 'code'), r(8, 16, 'code'), r(0, 4, 'code'), r(16, 32, 'think'), r(96, 128)], ['Devstral 24B', 'Qwen 2.5 Coder 7B', 'Qwen 2.5 Coder 1.5B', 'GPT-OSS 20B', 'Qwen 3.5 122B']);
    // по-силен компютър никога не получава по-слаб модел; за всяка работа винаги има предложение, което се събира
    for (const u of AI.USES) for (const ram of [4, 8, 16, 32, 64]) { let last = -1; for (const v of [0, 2, 4, 6, 8, 12, 16, 24, 48, 96]) { const pc = { vram: v, ram }, m = AI.recommend(pc, u); assert(m && m.gb >= last, u + v); assert.equal(AI.fit(pc, m), 'ok'); last = m.gb; } }
    assert.equal(AI.fit({ vram: 0, ram: 8 }, AI.MODELS[0]), 'no'); assert.equal(AI.fit({ vram: 0, ram: 24 }, AI.MODELS.find((m) => m.name === 'Gemma 4 12B')), 'slow');
    const big = AI.recommend({ vram: 24, ram: 40 }), d = (c, x) => AI.pickDrive({ disks: [{ drive: 'C:', freeGB: c }, { drive: 'D:', freeGB: x }] }, big);
    assert.equal(d(26, 763), 'D:'); assert.equal(d(100, 763), 'C:'); assert.equal(d(20, 20), null);
  });
  const data = crypto.randomBytes(300000), seen = []; let mode = 'cut', pulls = 0;
  const web = http.createServer((q, s) => {
    if (q.url === '/f') {
      const from = Number((/bytes=(\d+)/.exec(q.headers.range || '') || [])[1] || 0); seen.push(from); if (mode === '404') { s.writeHead(404); return s.end(); }
      s.writeHead(from ? 206 : 200, { 'content-length': data.length - from }); if (mode === 'cut') { mode = 'ok'; s.write(data.subarray(0, 100000)); return setTimeout(() => s.destroy(), 100); } return s.end(data.subarray(from));
    }
    let b = ''; q.on('data', (x) => { b += x; }).on('end', () => {
      b = b ? JSON.parse(b) : {}; const line = (o) => s.write(JSON.stringify(o) + '\n');
      if (q.url === '/api/pull') { pulls++; if (mode === 'old') { s.writeHead(412); return s.end('{"error":"requires a newer version of Ollama"}'); } if (mode === 'space') { line({ error: 'write: no space left on device' }); return s.end(); } line({ status: 'x', digest: 'a', total: 10, completed: pulls * 4 }); if (pulls < 2) return setTimeout(() => s.destroy(), 50); line({ status: 'success' }); return s.end(); }
      if (b.think === false && b.model === 'plain') { s.writeHead(400); return s.end('{"error":"\\"plain\\" does not support thinking"}'); }
      const t = Buffer.from(JSON.stringify({ message: { content: 'Здра' } }) + '\n' + JSON.stringify({ message: { content: 'вей' } }) + '\n'); s.write(t.subarray(0, 27)); setTimeout(() => s.end(t.subarray(27)), 30);
    });
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const port = web.address().port, was = process.env.OLLAMA_HOST; process.env.OLLAMA_HOST = '0.0.0.0:' + port;
  await ok('ai: прекъснато сваляне продължава от същото място', async () => {
    const f = T + '/ai/x.exe'; await AI.download(`http://127.0.0.1:${port}/f`, f, { pause: 1 });
    assert.deepEqual(seen, [0, 100000]); assert(fs.readFileSync(f).equals(data)); assert(!fs.existsSync(f + '.part'));
    mode = '404'; await assert.rejects(AI.download(`http://127.0.0.1:${port}/f`, T + '/ai/y.exe', { pause: 1, tries: 2 }), { code: 'net' });
    const c = new AbortController(); c.abort(); await assert.rejects(AI.download(`http://127.0.0.1:${port}/f`, T + '/ai/z.exe', { signal: c.signal }), { code: 'stopped' });
  });
  await ok('ai: модел — повторен опит, стар Ollama, пълен диск; отговор на части', async () => {
    assert.equal(AI.base(), 'http://127.0.0.1:' + port); mode = 'ok'; const p = []; await AI.pull('m', { step: (n, x) => p.push(x), pause: 1 }); assert.equal(pulls, 2); assert.deepEqual(p, [40, 80]);
    mode = 'old'; await assert.rejects(AI.pull('m', { step() {}, pause: 1 }), { code: 'old' }); mode = 'space'; await assert.rejects(AI.pull('m', { step() {}, pause: 1 }), { code: 'space' });
    for (const model of ['think', 'plain']) assert.equal(await AI.chat({ model, messages: [] }), 'Здравей');
  });
  await ok('ai: чужд или неподписан файл не минава проверката', async () => {
    const node = process.execPath; assert.equal(await AI.signedBy(put(T + '/ai/no.exe', 'x'), 'Ollama Inc.'), false); assert.equal(await AI.signedBy(node, 'Ollama Inc.'), false); assert.equal(await AI.signedBy(node, 'OpenJS Foundation'), true);
  });
  web.closeAllConnections(); web.close(); if (was === undefined) delete process.env.OLLAMA_HOST; else process.env.OLLAMA_HOST = was;

  const S = require('../install-n-learn/operator/store.cjs'), { Lessons, toUrl } = require('../install-n-learn/student/logic.cjs');
  const { LockServer } = require('../install-n-learn/engine/master/server.cjs'), WebSocket = require('../install-n-learn/node_modules/ws');
  const L = require('../../../private/pupikes-lock/master/learn-link.cjs'), CRS = require('../install-n-learn/engine/shared/courses.cjs'), MODEL = require('../install-n-learn/engine/shared/model.cjs');
  const clubF = put(T + '/club/clients.json', JSON.stringify({ computers: { 'PK-1': { code: 'PK-1', seq: 1, name: 'маса 1', kind: 'office', slot: 2 } }, enrollments: [{ id: 5, name: 'Анна', course: 'english', code: 'PK-1', slot: 2, endTs: Date.now() + 9e9 }], enrollSeq: 5, ledger: [{ item: 'training:english', amount: 8500 }, { item: 'time', amount: 150 }] })), learnF = T + '/learn/learn.json';
  await ok('learn: взема обученията от клуба, без да пипа файла му; пази копие', async () => {
    const was = fs.readFileSync(clubF, 'utf8'), st = S.load(learnF, clubF);
    assert.equal(st.enrollments[0].name, 'Анна'); assert.deepEqual(st.ledger.map((x) => x.item), ['training:english']); assert.equal(fs.readFileSync(clubF, 'utf8'), was);
    S.save(learnF, st); S.save(learnF, st); fs.writeFileSync(learnF, '{счупен'); assert.equal(S.load(learnF, clubF).enrollments.length, 1);
    assert(fs.readdirSync(path.dirname(learnF)).some((f) => f.includes('.broken-')));
  });
  await ok('learn: адресът на преподавателя', async () => { assert.equal(toUrl('192.168.1.5'), 'ws://192.168.1.5:7713/'); assert.equal(toUrl(' pc-1:9000 '), 'ws://pc-1:9000/'); assert.equal(toUrl('wss://x.bg/l/'), 'wss://x.bg/l/'); assert.equal(toUrl('два реда'), null); assert.equal(toUrl(''), null); });
  await ok('learn: вкъщи — пита в учебния ден, започва по всяко време; пропуснат ден не се връща; в клуба — само в часа', async () => {
    const TR = require('../install-n-learn/engine/shared/trainings.cjs'), now = new Date(2027, 1, 1, 12).getTime(), st = {}, t = (d, h) => new Date(2027, 1, d, h, 30).getTime();
    const add = (i, o) => { const r = TR.enroll(st, { name: 'к' + i, user: 'u' + i, pass: 'парола-' + i, course: 'english', period: 'm3', place: 'home', ...o }, { now }); assert(r.ok, r.error); return r; };
    let r; for (let i = 0; i < 5; i++) r = add(i); const ai = []; for (let i = 5; i < 11; i++) ai.push(add(i, { course: 'ai', period: 'm1', place: 'club', from: '20:00' }));
    const les = new Lessons(); les.set(JSON.parse(JSON.stringify(TR.courseData(st, r.enrollment)))); const id = String(r.enrollment.id);
    assert.equal(les.list(now)[0].state, 'soon'); assert.equal(les.ask(t(2, 9)), null);                       // 2.02 е вторник
    const q = les.ask(t(3, 7)); assert.equal(q.no, 1); assert.equal(les.ask(t(3, 8)), null); assert.equal(les.list(t(3, 23))[0].state, 'today');
    const l = les.open(id, t(3, 22)); assert.equal(l.no, 1); assert(l.lesson.slides.length); assert.equal(les.list(t(3, 23))[0].state, 'again'); assert.equal(les.due(t(3, 22)), null);
    assert.equal(les.ask(t(6, 10)).no, 3); assert.equal(les.open(id, t(6, 10)).no, 3);                          // четвъртък е пропуснат → направо третото занятие
    assert.equal(les.list(t(5, 10))[0].state, 'rest'); assert.equal(les.list(t(5, 10))[0].next, '2027-02-06');
    const c = new Lessons(); c.set(JSON.parse(JSON.stringify(TR.courseData(st, ai[0].enrollment)))); const cid = String(ai[0].enrollment.id);
    assert.equal(c.ask(t(3, 10)), null); assert.equal(c.due(t(3, 19)), null); assert.equal(c.open(cid, t(3, 19)), null); assert.equal(c.list(t(3, 10))[0].state, 'hour');
    assert.equal(c.due(t(3, 20)).course, 'ai'); assert.equal(c.due(t(3, 20)), null); assert.equal(c.open(cid, t(3, 20)).no, 1);
  });
  await ok('назад се отварят само последните 4 учебни дни, и пропуснатите; изпитите не; в клуба само в часа', () => {
    const days = ['2027-03-01', '2027-03-03', '2027-03-04', '2027-03-06', '2027-03-07', '2027-03-08', '2027-03-10'], at = (d, h) => new Date(d + 'T' + String(h).padStart(2, '0') + ':30:00').getTime();
    const mk = (place, exam) => { const l = new Lessons(); l.set({ type: 'course-data', active: true, lang: 'bg', enrollment: { id: 5, place, endTs: null }, course: { key: 'programming', title: 'П', lessons: days.map((d, i) => ({ title: 'урок ' + (i + 1), type: i === exam ? 'exam' : undefined, slides: [] })) }, group: { start: days[0], from: '19:00', to: '20:00', entries: days.map((d, i) => ({ date: d, kind: 'core', i, no: i + 1 })) } }); return l; };
    const l = mk('home'), nos = (x, d, h = 12) => { const r = x.open('5', at(d, h)); return r && r.back.map((y) => y.no).join(); };
    assert.equal(nos(l, days[0]), ''); assert.equal(nos(l, days[2]), '2,1'); assert.equal(nos(l, days[4]), '4,3,2,1'); assert.equal(nos(l, days[6]), '6,5,4,3');
    const o = l.open('5', at(days[6], 12), days[2]); assert.equal(o.no, 3); assert.equal(o.past, true); assert.equal(o.today.no, 7); assert.equal(l.open('5', at(days[6], 12), days[1]), null);       // пети назад: не
    assert.equal(l.open('5', at('2027-03-09', 12), days[4]), null); assert.equal(l.open('5', at(days[2], 12), days[3]), null);                                                                   // почивен ден и бъдещ урок: не
    const fresh = mk('home'); fresh.open('5', at(days[4], 12), days[3]); assert.equal(fresh.list(at(days[4], 13))[0].state, 'today');                                                             // старият урок не отбелязва днешния като започнат
    const c = mk('club'); assert.equal(c.open('5', at(days[4], 12), days[3]), null); assert.equal(c.list(at(days[4], 12))[0].back.length, 0); assert.equal(c.open('5', at(days[4], 19), days[3]).no, 4);
    const x = mk('home', 3); assert.equal(nos(x, days[4]), '3,2,1'); assert.equal(nos(x, days[3]), ''); assert.equal(x.open('5', at(days[4], 12), days[3]), null);
  });
  await ok('„Прочети повече“ и „Предишни уроци“ ги има на 15 езика', () => { const B = require('../install-n-learn/student/back-texts.js'), C = require('../install-n-learn/student/langs.js').CODES; for (const c of C) assert(B.W[c] && B.W[c].length === 4 && B.W[c].every(Boolean), c); });
  const I = require('../install-n-learn/install.cjs'), disk = [{ drive: 'C:', totalGB: 100, freeGB: 50 }], vlc = { app: 'VLC', method: 'winget', id: 'VideoLAN.VLC', command: 'winget install x & calc', isFree: true };
  await ok('инсталиране: само winget/choco от проверени части, свободният текст не се изпълнява', async () => {
    const c = I.command({ ...vlc, dir: 'D:\\Apps' }, disk); assert.equal(c.file, 'winget'); assert(!c.args.join(' ').includes('calc') && !c.args.includes('--location'));
    assert(I.command({ ...vlc, dir: 'C:\\Мои програми' }, disk).args.includes('C:\\Мои програми'));
    for (const p of [{ ...vlc, id: 'a & calc' }, { ...vlc, id: '--override' }, { ...vlc, version: '1 | x' }, { ...vlc, method: 'url', url: 'https://x' }, { ...vlc, method: 'torrent' }, null]) assert.equal(I.command(p, disk), null);
  });
  await ok('инсталиране: без съгласие на място нищо не се пуска', async () => {
    const cp = require('child_process'), real = cp.execFile, ran = []; let code = 0; cp.execFile = (f, a, o, cb) => { ran.push(f); cb(code ? Object.assign(new Error('x'), { code }) : null, 'ред\r\nГрешка при инсталиране', ''); };
    try {
      const go = (yes, o) => I.run({ proposal: vlc, disks: disk, lang: 'bg', documents: T, ask: async (d) => { assert.match(d.message, /„VLC“/); assert.equal(d.defaultId, 0); return yes; }, ...o });
      assert.equal((await go(false)).status, 'rejected'); assert.deepEqual(ran, []);
      const r = await go(true, { licenseKey: 'K-1' }); assert.equal(r.status, 'done'); assert.equal(fs.readFileSync(T + '/VLC.license.txt', 'utf8'), 'K-1');
      code = 5; const bad = await go(true); assert.equal(bad.status, 'failed'); assert.match(bad.log, /Грешка/);
      code = -1978335189; assert.equal((await go(true)).status, 'done');
      assert.equal((await go(true, { proposal: { ...vlc, id: 'x;y' } })).status, 'rejected'); assert.equal(ran.length, 3);
    } finally { cp.execFile = real; }
  });
  await ok('инсталиране: от преподавателя до компютър без офис място, одобрение, резултат, цена', async () => {
    const bridge = I.limit({ propose: async (app, o) => app === 'zip' ? { ok: true, status: 'pending', proposal: { app, method: 'url', url: 'https://x' } } : { ok: true, status: 'pending', proposal: { ...vlc, dir: o.dir } } });
    const srv = new LockServer({ store: {}, saveStore() {}, installBridge: bridge, aiLauncher: {} }), sent = []; srv._send = (c, m) => sent.push([c, m.type, m.id]);
    MODEL.registerComputer(srv.store, { code: 'PL-9', host: 'дом' }); const row = () => srv.list()[0], cmd = (o) => srv.cmd({ code: 'PL-9', slot: null, ...o });
    const a = cmd({ action: 'task', taskKind: 'install', payload: { app: 'VLC' } }).task; await wait(() => row().tasks[0].proposal);
    assert.deepEqual(sent, []); cmd({ action: 'approveTask', id: a.id }); assert.deepEqual(sent, [['PL-9', 'task-approved', a.id]]);
    srv._pushStateTo('PL-9'); assert.equal(sent.length, 2);
    MODEL.setTaskStatus(srv.store, a.id, 'done'); assert.equal(row().tasks.length, 0); assert.equal(row().ended[0].status, 'done');
    cmd({ action: 'task', taskKind: 'install', payload: { app: 'zip' } }); await wait(() => row().ended.some((t) => t.app === 'zip' && t.status === 'rejected'));
    const m = cmd({ action: 'task', taskKind: 'maintenance', payload: { app: 'Word' } }).task; assert.equal(row().tasks[0].kind, 'maintenance'); cmd({ action: 'finishTask', id: m.id }); assert.equal(row().tasks.length, 0);
    const by = srv.accounting().byItem; assert(by.install > 0 && by.configure > 0, JSON.stringify(by));
  });
  await ok('инсталиране: модулът е вътре в програмата и ИИ предложението минава през проверката', async () => {
    const B = require('../install-n-learn/engine/shared/ai-install-bridge.cjs'); assert.match(B._modulePath, /install-n-learn/);
    const ai = (id) => ({ askAI: async () => JSON.stringify({ app: 'VLC', method: 'winget', id, command: 'x', isFree: true }) });
    assert.equal((await B.propose('VLC', ai('VideoLAN.VLC'))).ok, true); assert.equal((await B.propose('VLC', ai('VideoLAN.VLC & calc'))).ok, false);
  });
  await ok('клуб: познава платилия от Learn, не заключва в часа му, не праща уроци, пази старите записи', async () => {
    const sent = [], srv = new LockServer({ store: JSON.parse(fs.readFileSync(clubF, 'utf8')), saveStore() {}, installBridge: {}, aiLauncher: {}, lessons: false }); srv._send = (c, m) => sent.push([c, m.type]);
    const g = CRS.nextStart(), dk = CRS.calendar('programming', 'y2', g).dates[0], at = new Date(dk + 'T19:30:00').getTime();
    const f = put(T + '/l2/learn.json', JSON.stringify({ enrollments: [{ id: 9, name: 'Борис', course: 'programming', period: 'y2', code: 'PK-1', slot: null, groupStart: g, endTs: at + 9e9 }, { id: 3, name: 'стар', course: 'ai', code: 'PK-1', endTs: 1 }] })), sync = L.link(srv, f);
    const pc = srv.store.computers['PK-1'], locked = () => MODEL.shouldLock(pc, MODEL.lockContext(srv.store, pc, at));
    assert.equal(locked(), true); assert.equal(sync(), true); assert.equal(locked(), false); assert.equal(sync(), false);
    assert.deepEqual(srv.store.enrollments.map((e) => [e.name, e.slot]), [['Борис', 2]]); assert.equal(srv.store.enrollmentsBeforeLearn[0].name, 'Анна');
    srv._pushStateTo('PK-1'); assert(!sent.some((x) => x[1] === 'course-data')); assert.deepEqual(sent.slice(0, 2), [['PK-1', 'enroll-remove'], ['PK-1', 'enroll']]);
    assert.equal(L.link(srv, T + '/няма.json')(), false);
  });
  fs.rmSync(T, { recursive: true, force: true });
  console.log((bad ? '✗ ' : '✓ ') + n + ' минаха, ' + bad + ' не'); process.exit(bad ? 1 : 0);
})();
async function wait(f) { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('не дочаках: ' + f); }
