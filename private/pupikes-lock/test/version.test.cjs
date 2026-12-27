// Version: 1.0253
/* Версията на всеки компютър в -admin и съобщенията при Unlock. node test/version.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), WebSocket = require('ws');
const { LockServer } = require('../master/server.cjs');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); let n = 0; const ok = (t) => { n++; console.log('  ✓ ' + t); };
(async () => {
  const s = new LockServer({ store: {}, saveStore() {} }).start(0), url = 'ws://127.0.0.1:' + s.wss.address().port;
  const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); assert(f()); };
  const hello = async (code, v) => { const w = new WebSocket(url); await new Promise((r) => w.on('open', r)); const got = new Promise((r) => w.once('message', r)); w.send(JSON.stringify({ type: 'hello', code, host: 'x', v })); await got; return w; };
  const ver = (code) => s.list().find((c) => c.code === code).ver;
  const a = await hello('PK-AAAA-0001', '1.0.52'), b = await hello('PK-AAAA-0002'), c = await hello('PK-AAAA-0003', '<b>1</b>');
  assert.deepStrictEqual([ver('PK-AAAA-0001'), ver('PK-AAAA-0002'), ver('PK-AAAA-0003')], ['1.0.52', '', '']); ok('версията идва от компютъра; стара програма → празно; боклук не минава');
  a.close(); await until(() => !s.list().find((x) => x.code === 'PK-AAAA-0001').online); assert.strictEqual(ver('PK-AAAA-0001'), '1.0.52'); ok('изключеният компютър пази последната си версия');
  assert(/type: 'hello'[^\n]*v: app\.getVersion\(\)/.test(read('client/main.cjs'))); ok('клиентът я праща');
  const app = read('master/renderer/app.js'), older = new Function(/const older = [^\n]*/.exec(app)[0] + '; return older')();
  assert(older('1.0.9', '1.0.10') && !older('1.0.10', '1.0.9') && !older('1.0.52', '1.0.52')); ok('сравняването на версиите');
  const w = {}; new Function('window', 'document', 'navigator', 'localStorage', read('master/renderer/i18n.js'))(w, {}, {}, {}); const I = w.PLI18N; assert.strictEqual(I.LANGS.length, 15);
  for (const [l] of I.LANGS) for (const k of ['ulOff', 'ulNo', 'rnOld']) { const t = I.tr(l, k, { code: 'PK-1' }); assert(t && t !== k, l + k); if (l !== 'en') assert.notStrictEqual(t, I.tr('en', k)); if (k === 'ulNo') assert(t.includes('PK-1'), l); } ok('съобщенията са на 15-те езика');
  b.close(); c.close(); s.stop(); console.log(`\n== Общо: ${n} успешни, 0 провалени ==`); process.exit(0);
})().catch((e) => { console.error('✗', e); process.exit(1); });
