/* Тестове за авто-стартера на Ollama. node test/ai-launcher.test.cjs */
'use strict';
const assert = require('assert');
const L = require('../shared/ai-launcher.cjs');

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }

console.log('\n== ai-launcher ==');
test('parseUrl изважда хост+порт', () => {
  assert.deepStrictEqual(L.parseUrl('http://127.0.0.1:11435'), { host: '127.0.0.1', port: 11435 });
  assert.deepStrictEqual(L.parseUrl('http://127.0.0.1:11434/'), { host: '127.0.0.1', port: 11434 });
});
test('parseUrl → по подразбиране при празно', () => {
  assert.deepStrictEqual(L.parseUrl(''), { host: '127.0.0.1', port: 11434 });
});
test('findOllamaExe връща низ (път или "ollama")', () => {
  assert.strictEqual(typeof L.findOllamaExe(), 'string');
});

(async () => {
  await new Promise(res => {
    L.ping('http://127.0.0.1:1', 500).then(up => {
      test('ping → false за затворен порт', () => { assert.strictEqual(up, false); });
      res();
    });
  });
  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`);
  process.exit(failed ? 1 : 0);
})();
