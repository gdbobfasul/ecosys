#!/usr/bin/env node
// Version: 1.0253
// Пише пълните уроци: от краткия план в courses.json → private/pupikes-lock/shared/lessons-full/<курс>/<урок>.json
// (час и десет минути материал: обяснения, примери, снимки и картинки, схеми, въпроси с отговори).
//   node deploy-scripts/write-lessons.mjs                          състояние: колко урока са написани
//   node deploy-scripts/write-lessons.mjs all                      всички курсове подред (или: programming english …)
//   node deploy-scripts/write-lessons.mjs programming --max 3 --par 3 --model sonnet
//   node deploy-scripts/write-lessons.mjs programming --week 92    съботните практикуми и неделните упражнения към уроците до 92-ия
// Уикендът се сглобява от уроците на седмицата, а тя зависи от началото на групата и от празниците. Затова всеки урок си има своя съботна
// и неделна част: <урок>-sat.json и <урок>-sun.json. Готовите занятия от плана (логическите задачи) са <курс>-w<месец>-<номер>.json.
// Прави го Claude Code (`claude -p`, харчи от абонамента). Записва след всеки урок: спреш ли го, следващия път продължава оттам.
// Изпитите остават както са. Поисканите снимки (type image) се избират после: node deploy-scripts/lesson-photos.mjs
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), DIR = process.env.LESSONS_OUT || path.join(CLUB, 'shared/lessons-full');
const PLAN = JSON.parse(fs.readFileSync(path.join(CLUB, 'shared/courses.json'), 'utf8')).courses, CRS = createRequire(import.meta.url)(path.join(CLUB, 'shared/courses.cjs'));
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; };
const max = Number(opt('max', Infinity)), PAR = Number(opt('par', 3)), model = opt('model', 'sonnet'), only = opt('only'), week = Number(opt('week', 0)), local = opt('local', '');   // --local <модел>: пише моделът от точка 100 на този компютър (Ollama), без абонамент
const ORDER = ['programming', 'programming_m3', 'programming_m6', 'english', 'italian', 'ai', 'typing_bg', 'typing', 'typing_en', 'bulgarian'];
const FLU = Object.keys(JSON.parse(fs.readFileSync(path.join(CLUB, 'lesson-pics/fluent.json'), 'utf8'))), HAVE = JSON.parse(fs.readFileSync(path.join(CLUB, 'lesson-pics/credits.json'), 'utf8'));
const MIN = 2300, file = (k, l) => path.join(DIR, k, l.id + '.json'), todoOf = (c) => c.lessons.filter((l) => l.type !== 'exam');

const NOTE = {
  programming: 'Курс по програмиране за начинаещи. Кодът трябва да е верен и да тръгва така, както е написан: пълен пример, после обяснение ред по ред, после какво излиза на екрана. Показвай и типична грешка, съобщението ѝ и как се оправя. Давай малки опити, които курсистът прави на компютъра, докато чете.',
  ai: 'Курс по използване на изкуствен интелект. Давай истински примерни заявки и отговори, сравнявай слаба и добра заявка, казвай къде ИИ греши и как се проверява. Не измисляй функции на програми.',
  english: 'Курс по АНГЛИЙСКИ за хора, които говорят български. Обясненията са на български, учебният материал е на английски. Всеки урок: думи с картинки, произношение в [скоби] след всяка нова дума и фраза, ЕДНАКВО във всички уроци: британски изговор, двоеточие за дълга гласна, ˈ пред ударената сричка, знаците æ θ ð ʃ ŋ w, без главни букви: teacher [ˈти:чъ], think [θиŋк], computer [къмˈпю:тъ], we [wи:]; граматика с таблица, диалог с превод, текст за четене с въпроси, чести грешки, фрази за всеки ден.',
  italian: 'Курс по ИТАЛИАНСКИ за хора, които говорят български. Обясненията са на български, учебният материал е на италиански. Всеки урок: думи с картинки, произношение в [скоби], граматика с таблица, диалог с превод, текст за четене с въпроси, чести грешки, фрази за всеки ден.',
  bulgarian: 'Курс по БЪЛГАРСКИ за хора, които говорят руски. ВСИЧКИ обяснения, заглавия и въпроси са на РУСКИ, учебният материал е на български. Всеки урок: думи с картинки, прочитане, граматика с таблица, диалог с превод на руски, текст за четене с въпроси, разлики с руския, чести грешки.',
  typing: 'Курс по бързо писане на клавиатура. Обяснявай кой пръст кой клавиш натиска, стойка, ритъм, чести грешки, и давай много редове за упражнение (в блок code) на подредбата, за която е курсът: typing_bg = българска БДС, typing = руска ЙЦУКЕН, typing_en = английска QWERTY. Редовете за упражнение да са само с букви, които вече са учени.'
};
const KB = { typing_bg: ['bds', ',уеишщксдзц', 'ьяаожгтнвмч', 'юйъэфхпрлб'], typing: ['ru', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'], typing_en: ['en', 'qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'] };
const keysOf = (k) => (KB[k] ? `\nПОДРЕДБАТА Е ТОЧНО ТАЗИ (горен, основен, долен ред, отляво надясно; първите 5 клавиша са за лявата ръка, следващите за дясната; кутрета, безименен, среден, показалец + съседният му към средата): ${KB[k].slice(1).join(' / ')}. Не споменавай клавиш на друго място.\n{"type":"diagram","kind":"keys","layout":"${KB[k][0]}","mark":["букви"],"text":"надпис"} рисува клавиатурата с цвят за всеки пръст, светят само буквите от mark (празен mark = всички). Ползвай я поне 2 пъти в урока.` : '');
const noteOf = (k) => NOTE[/^programming/.test(k) ? 'programming' : /^typing/.test(k) ? 'typing' : k];
const isLang = (k) => ['english', 'italian', 'bulgarian'].includes(k);
const outline = (l) => JSON.stringify({ title: l.title, slides: l.slides, task: l.task });
const blocksOf = (c) => `{"type":"text","text":"абзаци, разделени с \\n"}
{"type":"bullets","items":["…"]}  — за списъци и определения; ${isLang(c.key) ? '' : 'в целия урок поне 6 точки във вида „Термин — обяснение“ (обяснението между 20 и 140 знака)'}
{"type":"code","text":"…"}  — ${isLang(c.key) ? 'думи, фрази и диалози, по един на ред: „чуждо [произношение] — превод“. Поне 30 такива реда в урока, от тях поне 10 цели изречения' : 'код, команди, редове за писане, какво излиза на екрана; до 25 реда'}
{"type":"check","items":[{"q":"въпрос","a":"отговор с обяснение"}]}  — на всеки 1–2 екрана, общо поне 14 въпроса
{"type":"diagram","kind":"flow","items":[{"title":"…","text":"…"}]}  — стъпки една след друга (3–7)
{"type":"diagram","kind":"hub","center":"…","items":[{"title":"…","text":"…"}]}  — едно нещо и частите му (3–8)
{"type":"diagram","kind":"layers","items":[{"title":"…","text":"…"}]}  — пластове отгоре надолу
{"type":"diagram","kind":"bars","unit":"…","text":"надпис","items":[{"title":"…","value":число}]}  — сравнение на числа
{"type":"diagram","kind":"table","head":["…"],"rows":[["…"]]}  — таблица, до 5 колони
{"type":"pics","items":[{"id":"f-…","word":"дума","text":"превод или пояснение"}]}  — картинки с думи (4–12); id САМО от списъка долу и картинката да показва точно това
{"type":"image","id":"кратко-име-на-латиница","search":"точното заглавие на статия в английската Wikipedia за този предмет, напр. DIMM, Patch panel, Computer keyboard","caption":"какво се вижда и защо е важно"}  — истинска снимка на предмет, място или уред
`;
const PICLIST = `КАРТИНКИ: ${FLU.filter((x) => !local || x.split('-').length < 4).map((x) => x.slice(2)).join(' ')}
(id = "f-" + името)`;
const styleOf = (c) => `СТИЛ: ${c.key === 'bulgarian' ? 'руски' : 'български'} език, на „ти“, без указване на пол (не „готов ли си“, а „готово ли е“; никога „видял(а)“ или „видял/а“), къси ясни изречения, конкретно. Не пиши „не само…, но и“, не прави реклама. Фактите, числата и кодът да са верни; ако не си сигурен в нещо, не го пиши.`;
function prompt(c, l, why) {
  const i = c.lessons.indexOf(l), near = (a, b) => c.lessons.slice(Math.max(0, a), b).map((x) => x.n + '. ' + x.title).join('\n');
  return `Ти си опитен преподавател и пишеш пълен урок за компютърен клуб. Курс: „${c.title}“ (ключ ${c.key}). Месец ${l.month}: ${l.monthTitle || ''}. Урок ${l.n}: „${l.title}“.
${noteOf(c.key)}

ОБЕМ: материалът е за 70 минути четене, разбиране и правене. Трябват 12–16 екрана и общо поне 2600 думи истински учебен текст. Обясни темата от нулата, стъпка по стъпка, с примери от живота, решени примери и опити. Без общи приказки, без повторения, без „в този урок ще разгледаме“ по два пъти.
${styleOf(c)}
ПОСЛЕДОВАТЕЛНОСТ: ползвай само това, което вече е учено, или го обясни. Не преразказвай следващите уроци.
Предишни уроци:\n${near(i - 12, i) || '(няма)'}\nСледващи уроци:\n${near(i + 1, i + 4) || '(няма)'}

КРАТКИЯТ ПЛАН на урока (всичко от него трябва да влезе; блоковете code и точките „Термин — обяснение“ остави буквално, упражненията се правят от тях):
${outline(l)}

ФОРМАТ: само един JSON обект, без текст около него: {"slides":[{"title":"…","blocks":[…]}],"task":"…"}. Блокове:
${blocksOf(c)}${keysOf(c.key)}
ЗАДЪЛЖИТЕЛНО: поне 3 схеми${isLang(c.key) ? ', поне 2 блока pics с общо поне 12 картинки' : ' и поне 1 блок pics или image; ако темата е чисто понятие и картинката няма да помогне да се разбере, може и без. Image само за нещо, което наистина може да се снима (уред, помещение, предмет), до 3 на урок; за понятие ползвай pics'}. Готови снимки (ползвай ги с тези имена, ако подхождат): ${Object.keys(HAVE).join(', ')}.
Последният екран е обобщение и преговор с въпроси. "task" е задача за около 20 минути, която се решава с наученото.
${why ? '\nПРЕДИШНИЯТ ОПИТ НЕ СТАНА: ' + why + '. Поправи точно това.\n' : ''}
${PICLIST}`;
}
// Уикендът към един урок: съботен практикум и неделни упражнения, по около 25 минути (в седмицата има 2–3 урока, заедно става час и десет)
const FAIL = (why) => (why ? '\nПРЕДИШНИЯТ ОПИТ НЕ СТАНА: ' + why + '. Поправи точно това.\n' : '');
function weekPrompt(c, l, why) {
  const full = fs.existsSync(file(c.key, l)) ? JSON.parse(fs.readFileSync(file(c.key, l), 'utf8')) : l, i = c.lessons.indexOf(l);
  return `Ти си опитен преподавател в компютърен клуб. Курс: „${c.title}“. Курсистът вече е минал урок ${l.n}: „${l.title}“. Напиши към него две части за уикенда: СЪБОТА = практикум, НЕДЕЛЯ = упражнения с решения.
${noteOf(c.key)}

СЪБОТА (sat): 25 минути правене на компютъра. 5–6 екрана, поне 900 думи: кратко припомняне на най-важното (не преписвай урока), после едно ново практическо нещо, направено докрай стъпка по стъпка (какво пишеш, какво излиза, защо), после същото с промяна, която курсистът прави сам, с решение, и накрая какво се обърква най-често и как се оправя. Поне 1 схема и поне 4 въпроса с отговори (check).
НЕДЕЛЯ (sun): 25 минути упражнения. 4–6 екрана, поне 800 думи: 6–8 НОВИ задачи от лесна към трудна, различни от тези в урока и в съботата; за всяка: условие, подсказка и на следващ екран пълно решение с обяснение; накрая преговор с поне 6 въпроса с отговори (check).
Двете части да са с различни примери. Заглавията на екраните да казват за какво са, без думите „събота“, „неделя“ и „урок“.
${styleOf(c)}
ПОЛЗВАЙ САМО наученото до урок ${l.n} включително. Предишни уроци:\n${c.lessons.slice(Math.max(0, i - 12), i).map((x) => x.n + '. ' + x.title).join('\n') || '(няма)'}

УРОКЪТ, към който пишеш:
${JSON.stringify({ title: l.title, slides: full.slides, task: full.task })}

ФОРМАТ: само един JSON обект, без текст около него: {"sat":{"slides":[{"title":"…","blocks":[…]}],"task":"…"},"sun":{"slides":[…],"task":"…"}}. "task" е една задача за около 10 минути за самостоятелна работа. Блокове:
${blocksOf(c).replace(/ — на всеки 1–2 екрана, общо поне 14 въпроса/, '').replace(/; в целия урок поне 6 точки[^\n]*/, '')}${keysOf(c.key)}
Картинка или снимка слагай само ако помага. Готови снимки: ${Object.keys(HAVE).filter((x) => !x.startsWith('f-')).join(', ')}.
${FAIL(why)}
${PICLIST}`;
}
// Готово занятие от плана (логически задачи и тестове): става пълно, със същите задачи
function ownPrompt(c, o, why) {
  const last = c.lessons.filter((l) => l.month < o.m || (l.month === o.m && l.type !== 'exam')), upto = last.slice(0, last.filter((l) => l.month < o.m).length + Math.min(12, 3 * (Math.floor(o.i / 2) + 1)));
  return `Ти си опитен преподавател в компютърен клуб. Курс: „${c.title}“. Напиши пълно занятие за упражнение: „${o.l.title}“. ${noteOf(c.key)}

ОБЕМ: 70 минути решаване. 11–14 екрана, поне 2200 думи: кратко припомняне как се решават такива задачи, всяка задача от плана с условие, подсказка и на следващ екран пълно решение стъпка по стъпка (защо, а не само отговорът), после поне 6 нови подобни задачи с решения, чести грешки и преговор. Провери всяко решение два пъти. Поне 3 схеми или таблици и поне 12 въпроса с отговори (check).
${styleOf(c)}
ПОЛЗВАЙ САМО наученото: ${upto.slice(-16).map((x) => x.title).join('; ')}.

ПЛАНЪТ (всички задачи от него трябва да влязат; ако отговор в плана е грешен, дай верния):
${outline(o.l)}

ФОРМАТ: само един JSON обект, без текст около него: {"slides":[{"title":"…","blocks":[…]}],"task":"…"}. Блокове:
${blocksOf(c)}Картинка слагай само ако помага. "task" е задача за около 20 минути.
${FAIL(why)}
${PICLIST}`;
}
let spent = { in: 0, out: 0 };
// Местният модел: без такси, по един урок наведнъж (--par 1)
async function askLocal(text) {
  const r = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: local, stream: true, think: false, format: 'json', messages: [{ role: 'user', content: text }], options: { num_ctx: 32768, num_predict: 22000, temperature: 0.4 } }) }).catch(() => { throw new Error('ENOENT: Ollama не работи, пусни точка 100'); });
  if (!r.ok) throw new Error('ENOENT: ' + (await r.text()).slice(0, 200)); let out = '', buf = ''; const d = new TextDecoder();
  for await (const b of r.body) { buf += d.decode(b, { stream: true }); const a = buf.split('\n'); buf = a.pop(); for (const l of a) if (l) { const j = JSON.parse(l); if (j.error) throw new Error(j.error); out += (j.message && j.message.content) || ''; if (j.done) { spent.out += j.eval_count || 0; spent.in += j.prompt_eval_count || 0; } } }
  return out;
}
function ask(text) {
  if (local) return askLocal(text);
  return new Promise((ok, no) => {
    const p = spawn('claude -p --output-format json --model ' + model + ' --tools ""', [], { shell: true, windowsHide: true, cwd: process.env.TEMP || ROOT, env: { ...process.env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: '40000' } }); let out = '', err = '';
    p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { err += b; }); p.on('error', no);
    p.on('close', () => { try { const j = JSON.parse(out); if (j.usage) { spent.out += j.usage.output_tokens || 0; spent.in += (j.usage.input_tokens || 0) + (j.usage.cache_creation_input_tokens || 0) + (j.usage.cache_read_input_tokens || 0); } if (j.is_error) throw new Error(j.result); ok(j.result); } catch (e) { no(new Error((e.message + ' ' + err).slice(0, 300))); } });
    p.stdin.end(text);
  });
}
const words = (o, k) => (typeof o === 'string' ? (['type', 'kind', 'id', 'search'].includes(k) ? 0 : (o.match(/[\p{L}\p{N}]+/gu) || []).length) : Array.isArray(o) ? o.reduce((s, x) => s + words(x, k), 0) : o && typeof o === 'object' ? Object.entries(o).reduce((s, [n, x]) => s + words(x, n), 0) : 0);
const FL = new Set(FLU), str = (x) => typeof x === 'string' && x.trim().length > 0;
// Какво не е наред с урока ('' = добър е)
const FULL = { slides: 10, words: MIN, say: 2600, dia: 3, q: 12 };
function wrong(c, l, x, need = FULL) {
  if (!x || !Array.isArray(x.slides) || x.slides.length < need.slides) return `има под ${need.slides} екрана`; if (!str(x.task)) return 'няма task';
  const bs = []; for (const s of x.slides) { if (!str(s.title) || !Array.isArray(s.blocks) || !s.blocks.length) return 'екран без заглавие или без съдържание'; bs.push(...s.blocks); }
  for (const b of bs) {
    const it = Array.isArray(b.items) ? b.items : null;
    if (b.type === 'text' || b.type === 'code') { if (!str(b.text)) return 'празен блок ' + b.type; }
    else if (b.type === 'bullets') { if (!it || !it.length || !it.every(str)) return 'сгрешен списък'; }
    else if (b.type === 'check') { if (!it || !it.length || !it.every((q) => str(q.q) && str(q.a))) return 'въпрос без отговор'; }
    else if (b.type === 'image') { if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(b.id || '') || !str(b.caption) || (!HAVE[b.id] && !str(b.search))) return 'сгрешен блок image'; }
    else if (b.type === 'pics') { const no = it && it.find((q) => !FL.has(q.id) || !str(q.word)); if (!it || !it.length || no) return 'картинка, която я няма в списъка: ' + (no && no.id); }
    else if (b.type === 'diagram') { if (b.kind === 'keys') { if (!KB[c.key] || b.layout !== KB[c.key][0] || !Array.isArray(b.mark) || !b.mark.every((q) => typeof q === 'string' && KB[c.key].slice(1).join('').includes(q.toLowerCase()))) return 'сгрешена клавиатура (kind keys)'; } else if (b.kind === 'table') { if (!Array.isArray(b.head) || !Array.isArray(b.rows) || !b.rows.every((r) => Array.isArray(r) && r.length === b.head.length && r.every((q) => typeof q === 'string'))) return 'таблица с различен брой колони'; } else if (!['flow', 'hub', 'layers', 'bars'].includes(b.kind) || !it || !it.length || !it.every((q) => str(q.title)) || (b.kind === 'hub' && !str(b.center)) || (b.kind === 'bars' && !it.every((q) => Number.isFinite(q.value) && q.value >= 0))) return 'сгрешена схема ' + b.kind; }
    else return 'непознат блок ' + b.type;
  }
  const raw = JSON.stringify(x), two = /[а-я]{2,}\((?:а|ла|на|та)\)|[а-я]{3,}\/(?:а|ла|на)(?![а-я])/i.exec(raw); if (two) return 'указан е пол („' + two[0] + '“), пиши изречението без него'; const ru = !['bulgarian', 'typing'].includes(c.key) && /(?<![А-Яа-яЁё])[а-яё]*[ыэё][а-яё]*/.exec(raw); if (ru) return 'руска буква в български текст: ' + ru[0]; if (/[А-Яа-я][\u0300-\u0304\u0306\u0307]|[а-я]ѝ/.test(raw)) return 'ударения или знаци върху буквите';
  const n = words(x.slides), of = (t) => bs.filter((b) => b.type === t); if (n < need.words) return `текстът е ${n} думи, трябват поне ${need.say}`;
  if (of('diagram').length < need.dia) return `под ${need.dia} схеми`; if (of('check').flatMap((b) => b.items).length < need.q) return `под ${need.q + (need === FULL ? 2 : 0)} въпроса`;
  if (need !== FULL) return '';
  if (isLang(c.key) && of('pics').flatMap((b) => b.items).length < 10) return 'под 12 картинки с думи';
  const kept = JSON.stringify(x.slides), lost = l.slides.flatMap((s) => s.blocks).filter((b) => b.type === 'bullets').flatMap((b) => b.items).filter((t) => / — /.test(t) && !kept.includes(JSON.stringify(t).slice(1, -1))); if (lost.length > 1) return 'липсват буквално тези точки от плана: ' + lost.slice(0, 4).join(' | ');
  return '';
}
const save = (k, id, x) => { const f = path.join(DIR, k, id + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify({ id, slides: x.slides, task: x.task }, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); };
const SAT = { slides: 4, words: 700, say: 900, dia: 1, q: 4 }, SUN = { slides: 4, words: 600, say: 800, dia: 0, q: 6 }, OWN = { slides: 9, words: 1850, say: 2200, dia: 2, q: 10 };
async function write(c, l) {
  let why = '';
  for (let i = 0; i < 3; i++) {
    const r = await ask(l.own ? ownPrompt(c, l.own, why) : week ? weekPrompt(c, l, why) : prompt(c, l, why)); let x = null; try { x = JSON.parse(r.slice(r.indexOf('{'), r.lastIndexOf('}') + 1)); } catch (e) { why = 'това не е верен JSON (' + e.message.slice(0, 80) + ')'; continue; }
    if (local) for (const p of [x, x.sat, x.sun]) for (const s of (p && Array.isArray(p.slides) && p.slides) || []) if (Array.isArray(s.blocks)) s.blocks = s.blocks.filter((b) => b.type !== 'pics' || (b.items = (b.items || []).filter((q) => FL.has(q.id) && str(q.word))).length);
    if (week && !l.own) {
      why = [['sat', SAT], ['sun', SUN]].map(([p, need]) => { const w = wrong(c, l, x && x[p], need); return w && p + ': ' + w; }).filter(Boolean).join('; '); if (why) continue;
      for (const p of ['sat', 'sun']) save(c.key, l.id + '-' + p, x[p]); return { words: words(x.sat.slides) + words(x.sun.slides), tries: i + 1 };
    }
    why = wrong(c, l, x, l.own ? OWN : FULL); if (why) continue;
    save(c.key, l.id, x); return { words: words(x.slides), tries: i + 1 };
  }
  throw new Error(why);
}
const done = (c) => todoOf(c).filter((l) => fs.existsSync(file(c.key, l))).length, byKey = (k) => PLAN.find((c) => c.key === k);
const want = args.includes('all') ? ORDER : args.filter((a) => ORDER.includes(a));
if (!want.length) { for (const k of ORDER) { const c = byKey(k); console.log(k.padEnd(16), done(c) + '/' + todoOf(c).length); } process.exit(0); }
// Кои уроци влизат в уикенди: гледат се началата за следващите две години (останалите ги покриват готовите занятия от плана)
function weekJobs(k) {
  const c = byKey(k), [base, period] = k.match(/^programming_(m\d+)$/) ? k.split('_') : [k, CRS.PERIODS[k].at(-1)], used = new Set(), y = new Date().getFullYear();
  for (const yy of [y, y + 1, y + 2]) for (const s of CRS.quarterlyStarts(yy)) for (const e of CRS.calendar(base, period, s, []).entries) if (e.kind === 'weekend') for (const n of e.lesson.sources || []) used.add(n);
  const own = Object.entries(c.weekendLessons || {}).flatMap(([m, a]) => a.map((l, i) => ({ id: `${k}-w${m}-${i + 1}`, title: l.title, own: { l, m: Number(m), i } }))).filter((l) => c.lessons.some((x) => x.n <= week && x.month === l.own.m));
  return own.filter((l) => !fs.existsSync(path.join(DIR, k, l.id + '.json'))).concat(todoOf(c).filter((l) => l.n <= week && used.has(l.n) && !fs.existsSync(path.join(DIR, k, l.id + '-sun.json')))).filter((l) => !only || l.id === only).map((l) => [c, l]);
}
const all = (week ? want.flatMap(weekJobs) : want.flatMap((k) => { const c = byKey(k); return todoOf(c).filter((l) => (only ? l.id === only : !fs.existsSync(file(k, l)))).map((l) => [c, l]); })), jobs = all.slice(0, max), total = jobs.length, t0 = Date.now(); let n = 0, bad = 0, stop = '';
console.log(`Уроци за писане: ${total}${total < all.length ? " от " + all.length : ""}`);
await Promise.all(Array.from({ length: PAR }, async () => {
  while (jobs.length && !stop) { const [c, l] = jobs.shift(); try { const r = await write(c, l); n++; const left = (Date.now() - t0) / (n + bad) * (total - n - bad) / 60000; console.log(`✓ ${Math.round(100 * (n + bad) / total)}% ${l.id} „${l.title}“ — ${r.words} думи${r.tries > 1 ? ', опит ' + r.tries : ''} · остават ~${left > 90 ? (left / 60).toFixed(1) + ' ч' : Math.ceil(left) + ' мин'}`); }
    catch (e) { if (/limit|credit|auth|login|ENOENT|overloaded/i.test(e.message)) stop = e.message; else { bad++; console.log(`✗ ${l.id}: ${e.message}`); } } }
}));
console.log(`\nНаписани ${n}, остават за следващото пускане ${total - n}. Токени: ${spent.out} писане, ${spent.in} четене; ${Math.round((Date.now() - t0) / 60000)} мин.`);
if (stop) { console.log('✗ спря: ' + stop + '\n  Пусни същото пак, продължава оттук.'); process.exit(1); }
