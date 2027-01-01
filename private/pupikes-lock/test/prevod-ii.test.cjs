// Version: 1.0253
// Преводът на уроците от местния ИИ: какво се отхвърля и чете ли го програмата на администратора (без ИИ и без мрежа)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'prevod-'));
let ok = 0, no = 0; const t = (n, c) => { c ? ok++ : no++; console.log((c ? '✓ ' : '✗ ') + n); };
(async () => {
  process.env.PREVOD_TO = T; const say = console.log; process.argv = [process.argv[0], 'x', T, 'ru', '--check']; console.log = () => {};
  const { wrong, inRow, gap, may } = await import(pathToFileURL(path.join(__dirname, '../../../deploy-scripts/prevod-ii.mjs')).href); console.log = say;
  const s = 'Раздели една опашка на две и провери резултата с 5 елемента.';
  t('верен руски', !wrong('ru', s, 'Раздели одну очередь на две и проверь результат с 5 элементами.'));
  t('сгрешено число', wrong('ru', s, 'Раздели одну очередь на две и проверь результат с 6 элементами.') === 'числата са други');
  t('японски „2つ“ е позволено', !wrong('ja', s, '1つのキューを2つに分割し、5個の要素で結果を確認しなさい。'));
  t('японски без числото от урока', !!wrong('ja', s, '1つのキューを2つに分割し、要素で結果を確認しなさい。'));
  t('българска дума в киргизкия', /опашка/.test(wrong('ky', s, 'Бир опашканы экиге бөл жана 5 элемент менен текшер.', '', 'Раздели одну очередь на две и проверь результат с 5 элементами.')));
  t('казахски вместо киргизки', /казахска/.test(wrong('ky', s, 'Бос кезекти экиге бөл жана 5 элемент менен текшер.')));
  t('верен киргизки', !wrong('ky', s, 'Бир кезекти экиге бөл жана натыйжаны 5 элемент менен текшер.', '', 'Раздели одну очередь на две и проверь результат с 5 элементами.'));
  t('кирилица в английския', wrong('en', s, 'Split one опашка into two and check with 5 elements.') === 'останала кирилица');
  const L = (n, more = 1, extra = {}) => ({ n, type: 'lesson', full: true, slides: [1, 2, 3].map(() => ({ blocks: [{ type: 'text', text: 'а' }, ...(more ? [{ type: 'text', text: 'б', more: 2 }] : [])] })), ...extra }), C = (...lessons) => ({ key: 'programming', lessons, parts: {} });
  t('спира пред първия неудължен', inRow(C(L(1), L(2), L(3, 0), L(4))).length === 2 && gap(C(L(1), L(2), L(3, 0), L(4))).n === 3);
  t('изпитът не е дупка', inRow(C(L(1), { n: 2, type: 'exam' }, L(3))).length === 3 && gap(C(L(1))) === null);
  t('превежда се само цял и проверен курс', may(C(L(1), L(2)), ['programming']) && !may(C(L(1), L(2)), []) && !may(C(L(1), L(2, 0)), ['programming']));
  t('ненаписан урок спира', inRow(C(L(1), { n: 2, type: 'lesson', slides: [] }, L(3))).length === 1);
  { const c = C(L(1), L(2), L(3)); c.parts[2] = { sat: { slides: [] } }; t('ненаписан уикенд спира', inRow(c).length === 1); c.parts[2] = { sat: L(2, 0) }; t('уикендът не се удължава', inRow(c).length === 3); }
  fs.mkdirSync(path.join(T, 'uk/ai'), { recursive: true }); process.env.PL_TEXTS = T; const f = require.resolve('../shared/lesson-langs.cjs'); delete require.cache[f];
  fs.writeFileSync(path.join(T, 'uk/ai/a.json'), JSON.stringify({ [s]: 'ПРЕВОД' })); const LL = require(f);
  t('програмата чете новия превод', LL.tr('uk', s) === 'ПРЕВОД'); t('без превод остава българският', LL.tr('uk', 'няма го') === 'няма го');
  fs.rmSync(T, { recursive: true, force: true }); console.log(`\n== Общо: ${ok} успешни, ${no} провалени ==`); process.exit(no ? 1 : 0);
})();
