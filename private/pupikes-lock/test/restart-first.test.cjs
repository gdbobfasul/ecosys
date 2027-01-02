// Version: 1.0253
// Рестартът не чака опашката: заседнало обновяване на Install-n-Learn спираше всички следващи команди, и самия рестарт.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert'), cp = require('child_process'), real = cp.spawn;
let fake = 0; cp.spawn = (exe, a, o) => { if (/shutdown\.exe$/i.test(exe)) throw new Error('тестът не бива да рестартира'); return exe === 'ZASEDNAL' ? (fake++, real(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' })) : real(exe, a, o); };
const RS = require('../shared/run-sign.cjs'), RUN = require('../client/run.cjs'), L = require('../client/get-learn.cjs');
const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), KEY = kp.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PUB = kp.publicKey.export({ format: 'jwk' });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rst-')), wait = (n) => new Promise((r) => setTimeout(r, n)), CODE = 'PK-AAAA-0001'; let ok = 0, bad = 0;
const test = async (n, f) => { try { await f(); ok++; console.log('  ✓ ' + n); } catch (e) { bad++; console.log('  ✗ ' + n + ': ' + e.message); } };
const job = (id, o) => ({ type: 'run', job: id, ...RS.sign(KEY, { v: 1, job: id, code: CODE, title: 'x', script: '', as: 'user', exp: Date.now() + 9e6, ...o }) });
const client = (n, o = {}) => { const got = [], done = [], tools = { update: () => new Promise((r) => { client.free = r; }) }; const c = RUN({ home: false, code: CODE, pub: PUB, send: (m) => (got.push(m), true), file: path.join(dir, n + '.json'), tools, power: async (w) => { done.push(w); return { code: 0, log: '' }; }, ...o }); return { c, got, done, of: (j) => got.filter((m) => m.job === j).map((m) => m.state) }; };
(async () => {
  await test('компютърът: обновяването е заседнало, рестартът минава веднага', async () => {
    const x = client('a'); x.c.onMsg(job('1-aaaaaaaaaaaaaaaa', { tool: 'update', apps: ['Pupikes-Install-n-Learn'] })); await wait(50); assert.deepStrictEqual(x.of('1-aaaaaaaaaaaaaaaa'), ['run']);
    const r = job('2-bbbbbbbbbbbbbbbb', { power: 'restart' }); x.c.onMsg(r); x.c.onMsg(r); await wait(50); assert.deepStrictEqual(x.done, ['restart']); assert.deepStrictEqual(x.of('2-bbbbbbbbbbbbbbbb').slice(0, 2), ['run', 'done']); assert.deepStrictEqual(x.of('1-aaaaaaaaaaaaaaaa'), ['run']);
    const st = JSON.parse(fs.readFileSync(path.join(dir, 'a.json'))); assert.deepStrictEqual(Object.keys(st.todo), ['1-aaaaaaaaaaaaaaaa']); x.c.onMsg(r); await wait(30); assert.deepStrictEqual(x.done, ['restart']);      // след рестарта обновяването продължава, рестартът не се повтаря
  });
  await test('чужд подпис не рестартира; вкъщи отказът важи', async () => {
    const x = client('b'), m = job('3-cccccccccccccccc', { power: 'shutdown' }); x.c.onMsg({ ...m, sig: m.sig.slice(0, -6) + 'AAAAAA' }); await wait(50); assert.deepStrictEqual(x.done, []);
    const h = client('c', { home: true, confirm: async () => false }); h.c.onMsg(job('4-dddddddddddddddd', { power: 'restart' })); await wait(50); assert.deepStrictEqual([h.done, h.of('4-dddddddddddddddd')], [[], ['refused']]);
  });
  await test('вкъщи с действащо разрешение: заседнало обновяване, рестартът и спирането минават веднага', async () => {
    for (const what of ['restart', 'shutdown']) { const h = client('h' + what, { home: true, confirm: async () => true, trusted: () => true }); h.c.onMsg(job('5-eeeeeeeeeeeeeeee', { tool: 'update', apps: ['Pupikes-Install-n-Learn'] })); await wait(50);
      h.c.onMsg(job('6-ffffffffffffffff', { power: what })); await wait(50); assert.deepStrictEqual([h.done, h.of('5-eeeeeeeeeeeeeeee'), h.of('6-ffffffffffffffff')], [[what], ['run'], ['run', 'done']]); }
  });
  await test('след насрочен рестарт следващата команда не тръгва, а чака; отменен ли е, продължава', async () => {
    const x = client('hold', { holdMs: 400 }); x.c.onMsg(job('7-aaaaaaaaaaaaaaaa', { power: 'restart' })); await wait(30); x.c.onMsg(job('8-bbbbbbbbbbbbbbbb', { tool: 'update', apps: ['Pupikes-AI'] })); await wait(150);
    assert.deepStrictEqual([x.done, x.of('8-bbbbbbbbbbbbbbbb')], [['restart'], []]); assert(JSON.parse(fs.readFileSync(path.join(dir, 'hold.json'))).todo['8-bbbbbbbbbbbbbbbb']); await wait(400); assert.deepStrictEqual(x.of('8-bbbbbbbbbbbbbbbb'), ['run']);
  });
  await test('две искания за една и съща програма: тегли се и се слага веднъж, и двете успяват', async () => {
    const body = Buffer.alloc(200000, 7), sha256 = crypto.createHash('sha256').update(body).digest('hex'); let down = 0, runs = 0; const seen = [];
    const fetchImpl = async (u) => (/updates\.json/.test(u) ? { ok: true, json: async () => ({ windows: { 'pupikes-install-n-learn': { setup: { file: 'a.exe', sha256, size: body.length } } } }) } : (down++, { ok: true, body: (async function* () { for (let i = 0; i < 4; i++) { await wait(30); yield body.subarray(i * 50000, (i + 1) * 50000); } })() }));
    const go = () => L({ dir, fetchImpl, run: async () => { runs++; await wait(60); }, note: (x) => seen.push(x) }); const first = go(); await wait(70); await Promise.all([first, go()]); assert.deepStrictEqual([down, runs, seen.filter((x) => x === 'INSTALL').length], [1, 1, 2]);
    await go(); assert.deepStrictEqual([down, runs], [2, 2]);      // после пак може
  });
  await test('инсталатор, който чака „ОК“, се затваря сам и командата приключва с грешка', async () => { const t = Date.now(); await assert.rejects(L.setup('ZASEDNAL', 300), /TIMEOUT/); assert(fake === 1 && Date.now() - t < 8000); });
  await test('проверката дали Install-n-Learn е цяла не държи app.asar зает (обикновеното fs на Electron го отваря)', async () => { const src = fs.readFileSync(path.join(__dirname, '../client/learn.cjs'), 'utf8'), w = src.slice(src.indexOf('function whole('), src.indexOf('module.exports = function learn')); assert(/require\('original-fs'\)/.test(src) && /plain\.statSync/.test(w) && !/[^a-z.]fs\./.test(w)); });
  await test('и обновяването ползва инсталатора със срок', async () => { const P = require('../client/programs.cjs'); assert(P.silent.real && /get-learn.*480000.*--updated/.test(P.silent.toString())); });
  console.log('\n== Общо: ' + ok + ' успешни, ' + bad + ' провалени =='); fs.rmSync(dir, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
})();
