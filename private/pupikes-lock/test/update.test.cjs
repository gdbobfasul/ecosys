/* Тест на авто-ъпдейт проверката. node test/update.test.cjs */
'use strict';
const assert = require('assert');
const U = require('../shared/update-check.cjs');

let passed = 0, failed = 0;
const ok = (n, c) => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n); } };

(async () => {
  console.log('\n== isNewer ==');
  ok('1.0.1 > 1.0.0', U.isNewer('1.0.0', '1.0.1') === true);
  ok('1.2.0 > 1.1.9', U.isNewer('1.1.9', '1.2.0') === true);
  ok('еднакви → не', U.isNewer('1.0.0', '1.0.0') === false);
  ok('по-стара → не', U.isNewer('2.0.0', '1.9.9') === false);
  ok('различна дължина 1.0 vs 1.0.1', U.isNewer('1.0', '1.0.1') === true);

  console.log('\n== checkForUpdate (макет fetch) ==');
  const mk = (obj, okFlag = true) => async () => ({ ok: okFlag, json: async () => obj });
  const r1 = await U.checkForUpdate('1.0.0', { url: 'x', fetchImpl: mk({ version: '1.0.2', url: 'http://d/app.exe' }) });
  ok('по-нова → available + url', r1.available === true && r1.version === '1.0.2' && r1.url === 'http://d/app.exe');
  const r2 = await U.checkForUpdate('1.0.2', { url: 'x', fetchImpl: mk({ version: '1.0.2' }) });
  ok('еднаква → не available', r2.available === false);
  const r3 = await U.checkForUpdate('1.0.0', { url: 'x', fetchImpl: mk({}, false) });
  ok('http грешка → не available', r3.available === false);
  const r4 = await U.checkForUpdate('1.0.0', { url: 'x', fetchImpl: async () => { throw new Error('net'); } });
  ok('изключение → не available', r4.available === false);
  const r5 = await U.checkForUpdate('1.0.0', {});
  ok('без url/fetch → не available', r5.available === false);

  console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==\n`);
  process.exit(failed ? 1 : 0);
})();
