/* Пуска всички *.test.cjs в test/. Пусни: node test/run.cjs (или npm test). */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const dir = __dirname;
let fail = 0;
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.test.cjs')).sort()) {
  console.log('\n######## ' + f + ' ########');
  const r = cp.spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit' });
  if (r.status) fail++;
}
console.log(fail ? `\n>>> ${fail} тест-файл(а) с провали <<<\n` : '\n>>> Всички тест-файлове минаха <<<\n');
process.exit(fail ? 1 : 0);
