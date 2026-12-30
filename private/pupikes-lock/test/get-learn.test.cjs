// Version: 1.0252
/* Липсва ли Pupikes-Install-n-Learn, клиентът си го слага сам: само проверен файл се пуска. Пусни: node test/get-learn.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), get = require('../client/get-learn.cjs');
let passed = 0, failed = 0; const test = async (n, f) => { try { await f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-get-')), body = crypto.randomBytes(200000), sha = crypto.createHash('sha256').update(body).digest('hex'); let seen = null;
  const site = (o = {}) => async (u, q) => (u.includes('updates.json') ? new Response(JSON.stringify({ windows: { 'pupikes-install-n-learn': { setup: { file: 'L-Setup.exe', size: body.length, sha256: sha, ...o } } } })) : (seen = q.headers, new Response(body)));
  const go = async (o) => { const ran = []; let err = null; try { await get({ dir, auth: 'abc', fetchImpl: site(o), run: async (f) => ran.push(fs.readFileSync(f).equals(body)) }); } catch (e) { err = e.message; } return { ran, err, left: fs.readdirSync(dir).length }; };
  await test('верен файл → инсталира се, нищо не остава', async () => { assert.deepStrictEqual(await go(), { ran: [true], err: null, left: 0 }); assert.strictEqual(seen.Authorization, 'Basic abc'); });
  await test('сменен файл → не се пуска', async () => assert.deepStrictEqual(await go({ sha256: 'a'.repeat(64) }), { ran: [], err: 'sha256', left: 0 }));
  await test('по-голям от обявеното → спира', async () => assert.deepStrictEqual(await go({ size: 10 }), { ran: [], err: 'размер', left: 0 }));
  await test('чуждо име на файл → отказ', async () => assert.strictEqual((await go({ file: '../x.exe' })).err, 'няма я на сайта'));
  await test('зает файл → опитва пак; друга грешка → веднага; безкрайно зает → казва го', async () => { const e = (c) => Object.assign(new Error('spawn ' + c), { code: c }); let k = 0; assert.strictEqual(await get.patient(async () => { if (++k < 4) throw e('EBUSY'); return 'ok'; }, 1), 'ok'); assert.strictEqual(k, 4); k = 0; await assert.rejects(get.patient(async () => { k++; throw e('ENOENT'); }, 1)); assert.strictEqual(k, 1); k = 0; await assert.rejects(get.patient(async () => { k++; throw e('EBUSY'); }, 1), /EBUSY/); assert.strictEqual(k, 10); });
  await test('наистина зает файл: пускането на Install-n-Learn не събаря програмата, а после тръгва', async () => {
    const { launch } = require('../client/learn.cjs'), cp = require('child_process'), exe = path.join(dir, 'busy.exe'); fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'hostname.exe'), exe);
    const lock = cp.spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${exe}','Open','Read','None'); 'ok'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { windowsHide: true }); await new Promise((r) => lock.stdout.once('data', r));
    assert.throws(() => cp.spawn(exe), /EBUSY/); const bad = []; launch(exe, [], process.env, (e) => bad.push(e.code)); assert.deepStrictEqual(bad, ['EBUSY']);
    lock.stdin.end('\n'); await new Promise((r) => lock.once('exit', r)); launch(exe, [], process.env, (e) => bad.push(e.code)); await new Promise((r) => setTimeout(r, 1500)); assert.strictEqual(bad.length, 1); });
  fs.rmSync(dir, { recursive: true }); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
})();
