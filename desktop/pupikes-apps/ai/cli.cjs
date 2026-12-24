// Version: 1.0252
// Точка 100 от старт-менюто: ИИ без ограничения на ТОЗИ компютър. Същата инсталация като в Pupikes-AI.
//   node cli.cjs [--yes] [--model име] [--drive D:]
'use strict';
const E = require('./engine.cjs');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
const yes = process.argv.includes('--yes'), T = { ollama: 'Свалям Ollama', verify: 'Проверявам подписа', setup: 'Инсталирам Ollama', start: 'Пускам Ollama', model: 'Свалям модела', check: 'Проверявам сваленото', test: 'Пробвам дали отговаря' };
const ERR = { net: 'Интернетът прекъсна. Пусни точката пак — продължава от същото място.', space: 'Няма достатъчно място на диска.', disk: 'Файлът не може да се запише на диска.', signature: 'Сваленият файл не е подписан от производителя — не го пуснах.', setup: 'Инсталаторът на Ollama се провали.', start: 'Ollama не тръгна. Рестартирай компютъра и пусни пак.', gone: 'Този модел вече не се предлага. Избери друг.', run: 'Моделът е свален, но не тръгна. Избери по-малък.', windows: 'Трябва Windows 10 (22H2) или по-нов.', drive: 'Няма такъв диск.', old: 'Ollama е стар и не се обнови.' };
let rl; const ask = (q) => (yes ? Promise.resolve('') : new Promise((ok) => { rl = rl || require('readline').createInterface({ input: process.stdin, output: process.stdout }); rl.once('close', () => ok('n')); rl.question(q, (a) => ok(a.trim())); }));
(async () => {
  const pc = await E.probe(), best = E.recommend(pc), have = await E.models();
  console.log(`  Компютърът: ${pc.gpu || 'без отделна видеокарта'}${pc.vram ? ` (${Math.round(pc.vram)} GB)` : ''}, ${Math.round(pc.ram)} GB памет, свободно: ${pc.disks.map((d) => d.drive + ' ' + Math.round(d.freeGB) + ' GB').join(', ')}\n`);
  E.MODELS.forEach((m, i) => console.log(`    ${i + 1}) ${m.name.padEnd(16)} ${String(m.gb).padStart(4)} GB${m === best ? '  ← най-добрият за този компютър' : ''}${have.includes(m.id) ? '  (вече е тук)' : ''}`));
  const a = arg('--model') || await ask(`\n  Кой модел [1-${E.MODELS.length}, Enter = ${E.MODELS.indexOf(best) + 1}, n = отказ]: `);
  if (/^n$/i.test(a)) return console.log('  Отказано.');
  const m = a ? E.MODELS[a - 1] || E.MODELS.find((x) => x.id === a) : best; if (!m) throw Object.assign(new Error('Няма такъв избор.'), { code: 'x' });
  const own = await E.userVar('OLLAMA_MODELS'); let drive = arg('--drive').toUpperCase() || E.pickDrive(pc, m, !(await E.findOllama()));
  if (own) console.log('  Моделите отиват в сегашната папка: ' + own);
  else if (!have.length) { if (!drive) throw Object.assign(new Error('space'), { code: 'space' }); if (!arg('--drive')) { const d = await ask(`  На кой диск [Enter = ${drive}]: `); if (d) drive = d[0].toUpperCase() + ':'; } }
  let last = '', shown = -1;
  const step = (s, p, x, y) => {
    if (s !== last) { last = s; shown = -1; console.log('  ▶ ' + T[s] + '…'); }
    if (y && Math.floor(p / 5) > shown) { shown = Math.floor(p / 5); console.log(`      ${String(Math.floor(p)).padStart(3)}%  (${(x / E.GB).toFixed(1)} от ${(y / E.GB).toFixed(1)} GB)`); }
  };
  const r = await E.installLocal({ model: m.id, drive, pc, step });
  await E.shortcut('AI без ограничения', r.exe, ['run', r.model]).catch(() => {});
  console.log(`\n  ✓ Готово: ${m.name} работи на този компютър, без интернет.\n    Пуска се от иконата „AI без ограничения“ на работния плот или от програмата Pupikes-AI.`);
  if (!yes && !/^n/i.test(await ask('  Да го отворя ли сега? [Enter = да, n = не]: '))) E.openConsole(r.exe, ['run', r.model], require('os').homedir());
})().then(() => process.exit(0), (e) => { console.error('\n  ✗ ' + (ERR[e.code] || e.message) + (e.message && e.message !== e.code && ERR[e.code] ? '\n    ' + e.message : '')); process.exit(1); });
