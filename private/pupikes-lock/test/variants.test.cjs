/* Трите програми на клуба: всяка носи само своята част. Пусни: node test/variants.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), { VARIANTS } = require('../build-variants.cjs'); let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } };
const src = fs.readFileSync(path.join(__dirname, '../build-variants.cjs'), 'utf8'), launch = fs.readFileSync(path.join(__dirname, '../launch.cjs'), 'utf8'), client = fs.readFileSync(path.join(__dirname, '../client/main.cjs'), 'utf8');
test('имената са точно уговорените', () => assert.deepStrictEqual(Object.values(VARIANTS).map((v) => v.name), ['Pupikes-Club-Manager-admin', 'Pupikes-Club-Client-office', 'Pupikes-Club-Client-home']));
test('само админската носи частта на администратора', () => assert.deepStrictEqual(Object.entries(VARIANTS).filter(([, v]) => v.part === 'master').map(([k]) => k), ['admin']));
test('клиентската част не иска файлове, които са само при администратора', () => {
  const seen = new Set(), walk = (f) => { if (seen.has(f)) return; seen.add(f); const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/require\('(\.[^']+)'\)/g)) { const g = path.join(path.dirname(f), m[1]); if (fs.existsSync(g) && g.endsWith('.cjs')) walk(g); } };
  walk(path.join(__dirname, '../client/main.cjs')); assert(seen.size > 5); assert(![...seen].some((f) => /[\\/]master[\\/]|access\.cjs$|club-files\.cjs$/.test(f))); });
test('админската не се публикува и не търси ъпдейт от сайта', () => { assert(/if \(v === 'admin'\)/.test(src)); assert(/club !== 'admin' &&/.test(launch)); });
test('домашната никога не заключва', () => assert(/if \(!HOME && kind === 'office'/.test(client)));
console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`); process.exit(failed ? 1 : 0);
