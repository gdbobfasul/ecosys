// Version: 1.0253
/* Режим „Инсталация и наблюдение“ вкъщи: срок, спиране, кое не пита. node test/watch.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), RS = require('../shared/run-sign.cjs'), RUN = require('../client/run.cjs'), W = require('../client/watch.cjs');
let n = 0, bad = 0; const test = async (t, f) => { try { await f(); n++; console.log('  ✓ ' + t); } catch (e) { bad++; console.log('  ✗ ' + t + ' — ' + e.stack); } };
(async () => {
  await test('трае 1 седмица, спира сам и с бутона; рестартът не го удължава', () => {
    let now = 1e12, v = 0; const seen = [], w = W({ get: () => v, set: (x) => { v = x; }, changed: (u) => seen.push(u), now: () => now }); assert.strictEqual(w.until(), 0); w.start(); const end = 1e12 + 168 * 3600000; assert.strictEqual(w.until(), end);
    now += 3600000; w.resume(); assert.strictEqual(w.until(), end); w.stop(); assert.strictEqual(w.until(), 0); w.start(); now += 169 * 3600000; assert.strictEqual(w.until(), 0); w.resume(); assert.strictEqual(v, 0); now -= 169 * 3600000; v = now + 200 * 3600000; assert.strictEqual(w.until(), 0); assert.deepStrictEqual([seen[0], seen.at(-1)], [end, 0]); });
  await test('без разрешение за седмицата не минава нищо, и обновяване и пускане на наши програми', () => { for (const [tool, a, b] of [['update', false, true], ['open', false, true], ['shot', false, true], ['desk', false, true], [undefined, false, true]]) assert.deepStrictEqual([W.free({ tool }, 0), W.free({ tool }, 5)], [a, b], tool); });
  await test('администраторска команда вкъщи: без режим пита Windows; в режима минава по разрешението, докато срокът му не изтече', async () => {
    const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), KEY = pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), PUB = pair.publicKey.export({ format: 'jwk' }), std = (s) => Buffer.from(s, 'base64url').toString('base64');
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'plw-')), code = 'PK-AAAA-0001'; for (const d of ['in', 'out']) fs.mkdirSync(path.join(base, d)); const allow = (until) => fs.writeFileSync(path.join(base, 'runner.json'), JSON.stringify({ ver: 1, code, mod: std(PUB.n), exp: std(PUB.e), until }));
    let on = false, k = 0; const log = [], out = [], r = RUN({ home: true, code, pub: PUB, file: path.join(base, 'run.json'), base, poll: 20, send: (m) => out.push(m), confirm: async () => true, trusted: () => on, lift: async () => { log.push('Windows пита'); return { code: 0, log: '' }; },
      start: async () => { for (const f of fs.readdirSync(path.join(base, 'in'))) { log.push('разрешението'); fs.unlinkSync(path.join(base, 'in', f)); fs.writeFileSync(path.join(base, 'out', f), '{"code":0,"log":""}'); } return 0; } });
    const go = async () => { const job = 'w-' + (++k) + 'xx'; r.onMsg({ type: 'run', job, ...RS.sign(KEY, { v: 1, job, code, title: 't', script: 'x', as: 'admin', exp: Date.now() + RS.DAY }) }); for (let i = 0; i < 200 && !out.find((m) => m.job === job && m.state === 'done'); i++) await new Promise((x) => setTimeout(x, 20)); return log.at(-1); };
    allow(Date.now() + 60000); assert.strictEqual(await go(), 'Windows пита'); on = true; assert.strictEqual(await go(), 'разрешението'); allow(Date.now() - 1); assert.strictEqual(await go(), 'Windows пита'); assert.strictEqual(log.length, 3); fs.rmSync(base, { recursive: true, force: true });
    assert(/\$cfg\.until -and \$now -ge \$cfg\.until/.test(fs.readFileSync(path.join(__dirname, '../client/run/runner.ps1'), 'utf8'))); });
  console.log(`\n== Общо: ${n} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
