/* Платено време и заключване след рестарт. Пусни: node test/session.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), state = require('../client/state.cjs'), { Session } = require('../client/session.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-session-')); let passed = 0, failed = 0;
const test = (n, f) => { try { for (const x of fs.readdirSync(dir)) fs.rmSync(path.join(dir, x)); state.init(dir); f(); passed++; console.log('  ✓ ' + n); } catch (e) { failed++; console.log('  ✗ ' + n + ' — ' + e.message); } };
const again = () => { state.init(dir); const s = new Session(); s.restore(); return s.snapshot(); };
test('заключен от администратора остава заключен след рестарт и пази времето', () => { const s = new Session(); s.grant(2); s.lockNow(); assert.deepStrictEqual(again(), { remainingSec: 7200, status: 'expired' }); });
test('платеното време продължава след рестарт', () => { const s = new Session(); s.grant(1); assert.deepStrictEqual(again(), { remainingSec: 3600, status: 'active' }); });
test('изтекло време → заключен', () => { const s = new Session(); s.grant(1); s.remainingSec = 1; s.tick(); assert.strictEqual(again().status, 'expired'); });
test('отключен от администратора → пак брои', () => { const s = new Session(); s.grant(1); s.lockNow(); s.masterUnlock(); assert.strictEqual(again().status, 'active'); });
test('„Отключи“ без платено време наистина отключва; „Заключи“ пак заключва; след това платеното време тече', () => {
  const { AgentLogic } = require('../client/agent-logic.cjs'), g = new AgentLogic('PK-AAAA-0001'), s = new Session(); g.setAssign('office', 2); const locked = () => { g.setSession(s.snapshot()); return s.status !== 'unlocked' && g.shouldLock(); };      // същото условие като evalLock в client/main.cjs
  assert(locked()); s.masterUnlock(); assert.strictEqual(s.status, 'unlocked'); assert(!locked()); s.tick(); assert(!locked()); s.lockNow(); assert(locked()); s.masterUnlock(); assert(!locked()); s.grant(1); assert.strictEqual(s.remainingSec, 3600); assert(!locked());
  s.remainingSec = 1; s.tick(); assert(locked()); s.masterUnlock(); assert(!locked()); assert.strictEqual(again().status, 'waiting'); });
fs.rmSync(dir, { recursive: true, force: true }); console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
