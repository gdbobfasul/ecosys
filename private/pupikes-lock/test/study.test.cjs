// Version: 1.0253
/* Пакети за програмиране в ⚙ Команди. Пусни: node test/study.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const { LockServer } = require('../master/server.cjs'), ST = require('../master/study.cjs');
let passed = 0, failed = 0; const test = (n, f) => { try { f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + (e.stack || e)); } };
const KEY = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const pc = (code, kind, x) => ({ code, kind, seq: 1, ...x }), store = { computers: { A: pc('A', 'office'), B: pc('B', 'office'), H: pc('H', 'home'), M: pc('M', 'office', { admin: true }) } };
const s = new LockServer({ store, lessons: false, places: true, runKey: () => KEY, siteAuth: () => 'x', installBridge: {}, aiLauncher: {} }), send = (p, by) => s.cmd({ action: 'run', payload: { preset: 'study', ...p } }, by), S = s.store, all = ST.LIST.map((p) => p.key);
s.live.set('M', { online: true, run: { v: 1, admin: true } });       // №1 приема команди само когато -admin работи

test('без избор и с непознат пакет не тръгва нищо', () => { for (const keys of [undefined, [], ['nqma']]) assert.strictEqual(send({ keys, codes: ['A'] }).error, 'empty'); assert(!(S.runs || []).length); });
test('всеки пакет е отделна команда до избрания компютър', () => { assert(send({ keys: ['ruby', 'php', 'nqma'], codes: ['A'] }).ok); assert.deepStrictEqual(S.runs.map((r) => [r.title, r.as, Object.keys(r.to).join()]), [['PHP', 'admin', 'A'], ['Ruby on Rails', 'admin', 'A']]); });
test('до всички, и компютъра на администратора; „всички офис“ не го засяга', () => {
  S.runs = []; assert.strictEqual(send({ keys: all, group: 'all' }).n, 4); assert.strictEqual(S.runs.length, all.length); assert(S.runs.every((r) => Object.keys(r.to).sort().join() === 'A,B,H,M'));
  S.runs = []; assert.strictEqual(send({ keys: ['php'], group: 'office' }).n, 2); assert(!S.runs[0].to.M); });
test('само администраторът; готова команда не се подава отвън', () => { assert.strictEqual(send({ keys: ['php'], codes: ['A'] }, 'mod').error, 'denied'); assert.strictEqual(s.cmd({ action: 'run', payload: { ready: { title: 'x', script: 'x' }, codes: ['A'] } }).error, 'empty'); });
test('екранът получава имената и размерите', () => assert.deepStrictEqual(s.runs.view().study, ST.LIST.map(({ key, title, size }) => ({ key, title, size }))));
test('всички скриптове са верен PowerShell и искат повече място, отколкото заемат', () => {
  assert(ST.LIST.every((p) => p.size > 0 && p.gb >= p.size)); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'study-')); try {
    for (const p of ST.LIST) fs.writeFileSync(path.join(d, p.key + '.ps1'), '\ufeff' + ST.pick([p.key])[0].script);
    const out = cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-ChildItem '${d}' | ForEach-Object { $e = $null; $null = [Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$null, [ref]$e); $_.BaseName + ' ' + $e.Count }`], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
    assert.deepStrictEqual(out, all.map((k) => k + ' 0').sort()); } finally { fs.rmSync(d, { recursive: true, force: true }); } });
test('без права не тръгва инсталатор, който би показал прозорец; инсталаторите са тихи', () => { for (const p of ST.LIST) { const x = ST.pick([p.key])[0].script; if (p.id) assert(x.includes("'--silent'") && x.includes("'--disable-interactivity'")); assert.strictEqual(x.includes('Administrator rights are missing'), !p.own, p.key); } });
test('вкъщи пакетите минават без въпрос, докато важи разрешението (1 седмица)', () => { const free = require('../client/watch.cjs').free; for (const p of ST.pick(all)) assert.deepStrictEqual([free(p, 1), free(p, 0)], [true, false]); });
console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
