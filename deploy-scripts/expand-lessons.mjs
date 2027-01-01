#!/usr/bin/env node
// Version: 1.0253
// Допълва вече написаните пълни уроци с още текст: към всяка страница по-подробно обяснение, още примери, грешки и въпроси.
// Всяка страница става около 1,5 пъти по-дълга. Курсовете по 3 месеца и по 1 месец остават с кратките страници: programming_m3, ai и машинописът
// не се допълват, а езиците по 3 месеца ползват уроците от годишния курс без добавеното (shared/exercises.cjs, attach).
// Пише ИИ без ограничения на този компютър (точка 100, Ollama), без абонамент. Старото не се пипа: новото се добавя с белег "more":1.
//   node deploy-scripts/expand-lessons.mjs                   допълва всичко (най-късите 5 урока първи); спреш ли го, продължава оттам
//   node deploy-scripts/expand-lessons.mjs --check           докъде е стигнало и колко знака са страниците
//   node deploy-scripts/expand-lessons.mjs --only programming-001      само един урок
//   node deploy-scripts/expand-lessons.mjs --undo --only programming-001     маха добавеното
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { ai, clean, facts, hints, orphans, review, size, str } from './lesson-ai-lib.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), DIR = process.env.LESSONS_OUT || path.join(CLUB, 'shared/lessons-full');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; };
const model = opt('model', 'huihui_ai/Qwen3.8-abliterated:27b'), only = opt('only'), max = Number(opt('max', Infinity)), check = args.includes('--check'), undo = args.includes('--undo');
const PLAN = JSON.parse(fs.readFileSync(process.env.UROCI_PLAN || path.join(CLUB, 'shared/courses.json'), 'utf8')).courses;
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const save = (f, x) => { fs.writeFileSync(f + '.tmp', JSON.stringify(x, null, 1) + '\n'); for (let i = 0; ; i++) try { fs.renameSync(f + '.tmp', f); return; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } };      // -admin може точно тогава да го чете
const want = (s) => Math.max(500, Math.round(size(old(s)) / 100) * 50);      // колко знака да се добавят: половината от досегашните
const old = (s) => s.blocks.filter((b) => !b.more), added = (s) => s.blocks.some((b) => b.more), done2 = (s) => s.blocks.some((b) => b.more === 2), avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);

const jobs = [];
for (const c of PLAN) { if (c.key === 'programming_m3' || c.key === 'ai' || c.key.startsWith('typing') || ['english', 'italian', 'bulgarian'].includes(c.key)) continue;      // езиците не: местният ИИ си измисля правила за произношение и граматика
  const d = path.join(DIR, c.key); if (!fs.existsSync(d)) continue;
  for (const n of fs.readdirSync(d).filter((x) => x.endsWith('.json'))) { const id = n.slice(0, -5), part = /-(sat|sun)$/.exec(id), l = c.lessons.find((x) => x.id === id.replace(/-(sat|sun)$/, '')); if (only && id !== only) continue; if (part && l && l.n > 92) continue;      // уикендите след урок 92 са писани направо цели, не се удължават
    const f = path.join(d, n), x = load(f); const len = x.slides.reduce((s, y) => s + size(old(y)), 0); jobs.push({ c, id, f, len, part: part ? part[1] : l ? '' : 'own', title: l ? l.title : id, left: x.slides.filter((s) => !done2(s)).length, all: x.slides.length }); } }
// първо уроците под 20 000 знака, после останалите делнични подред, накрая уикендите
jobs.sort((a, b) => Number(!!a.part) - Number(!!b.part) || Number(!a.part && a.len >= 20000) - Number(!b.part && b.len >= 20000) || PLAN.indexOf(a.c) - PLAN.indexOf(b.c) || a.id.localeCompare(b.id, 'en', { numeric: true }));
if (check) {
  for (const [name, L] of [['Уроци', jobs.filter((j) => !j.part)], ['Уикенди', jobs.filter((j) => j.part)]]) { const S = L.flatMap((j) => load(j.f).slides), M = S.filter(added);
    console.log(`${name}: допълнени ${M.length} от ${S.length} страници (с проверени факти ${S.filter(done2).length}). Средно на страница: преди ${avg(S.map((s) => size(old(s))))} знака, сега ${avg(S.map((s) => size(s.blocks)))}; само допълнените: ${avg(M.map((s) => size(s.blocks)))}.`); }
  process.exit(0);
}
if (undo) { if (!only) { console.log('Кажи кой урок: --undo --only programming-001'); process.exit(1); } for (const j of jobs) { const x = load(j.f); for (const s of x.slides) s.blocks = old(s); save(j.f, x); console.log('Махнато е добавеното от ' + j.id); } process.exit(0); }

const lang = (c) => (c.key === 'bulgarian' ? 'руски' : 'български');
// Урокът стои в началото и е еднакъв за всички страници: Ollama го чете веднъж
const head = (j, x) => { const i = j.c.lessons.findIndex((l) => j.id.startsWith(l.id)); return `Ти си опитен преподавател. Курс за начинаещи: „${j.c.title}“. Урок: „${j.title}“${j.part ? ' (упражнения за уикенда)' : ''}.
Вече учено: ${i > 0 ? j.c.lessons.slice(Math.max(0, i - 14), i).map((l) => l.title).join('; ') : 'нищо, това е началото'}.
РЕДЪТ НА ТЕМИТЕ В КУРСА Е ТВЪРД. Това се учи ПО-КЪСНО и тук не се въвежда, не се ползва и не се споменава като познато: ${i >= 0 ? j.c.lessons.slice(i + 1, i + 60).filter((l) => l.type !== 'exam').map((l) => l.title).join('; ') : ''}.
${hints(j.title)}
ЦЕЛИЯТ УРОК:
${JSON.stringify(x.slides.map((s, n) => ({ page: n + 1, title: s.title, blocks: old(s) })))}
`; };
const used = (x, n) => x.slides.flatMap((s, m) => (m === n ? [] : s.blocks.filter((b) => b.more && b.type === 'text').map((b) => '„' + b.text.slice(0, 90).replace(/\s+/g, ' ') + '…“'))).slice(-12).join(' ');
const askMore = (j, x, n, why, got, need, extra) => `${head(j, x)}
ЗАДАЧА: направи по-подробна САМО страница ${n + 1}: „${x.slides[n].title}“. Напиши какво да се ДОБАВИ след нейния текст, не по-малко от ${need} знака общо. Започнатото довърши докрай, дори да излезе до 1000 знака повече; тема, която иска още повече, е за отделен урок и не я започвай. Старото остава, не го повтаряй и не го преразказвай.
Избери ЕДНО или ДВЕ от тези и ги направи докрай, с конкретни имена и числа, свързани с точно тази страница:
а) нов решен пример стъпка по стъпка: дадено, какво се прави, какво излиза и защо;
б) грешка, която начинаещите правят тук: как изглежда, какво се вижда на екрана, как се оправя;
в) малък опит за 2–3 минути: какво да се промени, какво трябва да излезе;
г) подробност, казана само с една дума: как точно работи, кога се ползва и кога не.
ДОБРЕ: „Билетът е 200 сома, а до 12 години е 100. Мира е на 12. При age < 12 условието е False и касата иска 200. Смени знака на <= и пусни пак: сега излиза 100. Затова провери първо точно граничното число.“
ЗЛЕ: „Компютърът не мисли, той просто смята. Представи си ключалка. Това е силата на логиката.“ Така не пиши: никакви сравнения с врати, ключове и магия, никакви изречения, които казват същото с други думи, никакви изводи колко е важно.
Правила: ${lang(j.c)} език, на „ти“, къси ясни изречения на чист и правилен език, както говори учител, без руски и измислени думи, без указване на пол. Само верни неща: не си ли сигурен в число, име, меню или команда, не го пиши. Не говори за самата страница или урока („Страницата споменава…“, „както видя на страница 5“) и не номерирай опитите: пиши направо по темата. Обръщай се само на „ти“ (не „вие“, не „ученикът“). „Сменям част“ се пише с „сменям“, не „смятам“. Без общи приказки, без увод, без „не само…, но и“. Не давай отговора на задача, чието решение е на друга страница, и не разказвай темата на друга страница: пиши само за тази. Ползвай само вече ученото и този урок.
${used(x, n) ? 'Така започват добавките на другите страници, НЕ започвай със същото и не повтаряй мисълта им: ' + used(x, n) + '\n' : ''}${got.length ? 'Това вече е прието за страницата, напиши РАЗЛИЧНО от него: ' + JSON.stringify(got) + '\n' : ''}${extra ? 'По темата на страницата вече няма много за казване. Най-добре добави блок check с 2–4 НОВИ примерни задачи по тази страница (условие с конкретни данни, което курсистът решава сам) и пълен верен отговор с обяснение към всяка; провери сметките два пъти. Само ако и задачи няма какво да се дадат, може ЕДНА нова близка подтема към урока, около 1000 знака, обяснена от начало до край; първият абзац започва с нейното име. Тя само допълва ТОЗИ урок: да се разбира с вече ученото, да я няма на другите страници и да не е от темите за по-късно. Сложи името ѝ и в полето "topic".\n' : ''}${x.slides.slice(0, n).some(added) ? 'Вече добавено на другите страници (не повтаряй примерите): ' + x.slides.slice(0, n).flatMap((s) => s.blocks.filter((b) => b.more && b.type === 'text').map((b) => b.text.slice(0, 110).replace(/\n/g, ' '))).slice(-8).join(' | ') + '\n' : ''}Мислиш ли, че някоя тема в курса трябва да се премести или смени, НЕ го прави, а го напиши с едно изречение в полето "note"; иначе го остави празно.
Отговори само с JSON: {"blocks":[…],"topic":"","note":""}, от 2 до 4 блока, поне един text с 2–4 абзаца. Блокове:
{"type":"text","text":"абзаци, разделени с \\n"}
{"type":"bullets","items":["…"]}
{"type":"code","lang":"python|js|ts|html|css|sql|shell|text","text":"цял малък пример, който тръгва така, както е написан; до 15 реда"}  — само ако урокът е за код; какво излиза на екрана сложи в отделен code с lang text
{"type":"diagram","kind":"table","head":["…"],"rows":[["…"]]}  — до 4 колони
{"type":"check","items":[{"q":"нов въпрос","a":"отговор с обяснение"}]}  — най-много 1 въпрос${extra ? ' (или 2–4 задачи, виж горе)' : ''}${why ? '\nПРЕДИШНИЯТ ОПИТ НЕ СТАНА: ' + why + '. Поправи точно това.' : ''}`;
const askCheck = (j, x, n, add) => `${head(j, x)}
Към страница ${n + 1} „${x.slides[n].title}“ колега предлага да се добавят тези блокове:
${JSON.stringify(add.map((b, i) => ({ n: i + 1, ...b })))}
Ти си строг редактор. Провери всеки: верен ли е всеки факт, число и сметка; тръгва ли кодът и излиза ли точно написаното; верен ли е отговорът; не иска ли нещо от темите за по-късно; не противоречи ли на урока; казва ли нещо ново и конкретно, или само повтаря урока с други думи и общи приказки (само това от стила е грешка). НЕ е грешка, че нещо го има и на друга страница, нито че е малко по-подробно.
За сгрешена дума, пол, съгласуване или предлог НЕ отхвърляй блока, а я поправи във fix: from е точно както е написано (до 60 знака), to е правилното.
Отговори само с JSON: {"bad":[{"n":номер,"why":"каква е грешката"}],"fix":[{"n":номер,"from":"…","to":"…"}]}. Ако всичко е вярно: {"bad":[],"fix":[]}.`;

// Какво е решил или предлага ИИ: чете се и се решава отделно, редът на темите не се пипа от скрипта
const NOTES = path.join(process.env.LESSONS_OUT || path.join(ROOT, 'private/uroci-arhiv'), 'belezhki-ot-ii.txt'), tell = (j, n, what) => fs.appendFileSync(NOTES, `${j.id} стр. ${n + 1}: ${what.replace(/\s+/g, ' ')}\n`);
// Приетите блокове се трупат от опит на опит; иска се само това, което не достига до обема.
async function page(j, x, n) {
  const need = want(x.slides[n]), was = x.slides[n].blocks.filter((b) => b.more).map(({ more, ...b }) => b); let why = '', got = [];
  // more: 1 = добавено преди да има проверка на фактите, more: 2 = проверено. Старото не се хвърля: маха се повтореното и сгрешеното и се дописва само липсващото.
  if (was.length) { x = { ...x, slides: x.slides.map((s, m) => (m === n ? { ...s, blocks: old(s) } : s)) };
    const c = await clean(j, { ...x, slides: x.slides.map((s, m) => (m > n ? { ...s, blocks: old(s) } : s)) }, { blocks: was }); try { const F = await facts(model, c.out); got = F.out; why = F.why || c.why; } catch (e) { if (e.stop) throw e; } }
  for (let i = 0; i < 5 && size(got) < need * 0.95; i++) {
    if (why && args.includes('--why')) console.log(`  ${j.id} стр. ${n + 1}, ${size(got)} от ${need} знака, пак: ${why}`);
    const left = Math.max(350, need - size(got)); let r;
    const y = { ...x, slides: x.slides.map((s, m) => (m === n ? { ...s, blocks: [...s.blocks, ...got] } : s)) };
    try { r = await clean(j, y, await ai(model, askMore(j, x, n, why, got, left, i >= 2), 2200, 0.3 + i * 0.1)); } catch (e) { if (e.stop) throw e; why = 'това не е верен JSON'; continue; }
    if (r.note) tell(j, n, 'предложение: ' + r.note);
    if (!r.out.length) { why = r.why || 'няма нито един верен блок'; continue; }
    let v; try { v = await ai(model, askCheck(j, x, n, r.out), 900, 0); } catch (e) { if (e.stop) throw e; continue; } if (!Array.isArray(v.bad)) continue;
    let F; try { F = await facts(model, review(r.out, v, j.c.key)); } catch (e) { if (e.stop) throw e; continue; }
    const O = orphans([...old(x.slides[n]), ...got], F.out), good = O.out;
    const room = need + 1000 - size(got); let sum = 0; got.push(...good.filter((b) => (sum += size(b)) <= Math.max(room, 1000)));
    if (i >= 2 && r.topic && good.length) tell(j, n, 'добавена подтема: ' + r.topic);
    why = [O.why, F.why, r.why, ...v.bad.map((b) => b && b.why)].filter(str).join('; ').slice(0, 300) || 'текстът още е къс';
  }
  return size(got) >= need * 0.8 && got.some((b) => b.type === 'text' || b.type === 'check') ? got : null;
}

const todo = jobs.filter((j) => j.left), pages = todo.reduce((s, j) => s + j.left, 0), t0 = Date.now(); let done = 0, bad = 0, seen = 0;
const re = todo.reduce((s, j) => s + load(j.f).slides.filter((y) => added(y) && !done2(y)).length, 0);
console.log(`Страници за допълване: ${pages - re} в ${todo.length} урока` + (re ? `, и ${re} вече допълнени за проверка на фактите` : ''));
try {
  for (const j of todo) {
    const x = load(j.f), before = x.slides.reduce((s, y) => s + size(y.blocks), 0); let k = 0;
    for (let n = 0; n < x.slides.length && seen < max; n++) {
      if (done2(x.slides[n])) continue; const b = await page(j, x, n); seen++; if (process.stdout.isTTY) process.stdout.write(`\r  ${j.id}: страница ${n + 1} от ${x.slides.length}   `); if (!b) { bad++; if (added(x.slides[n])) { x.slides[n].blocks = old(x.slides[n]); save(j.f, x); } continue; }
      // новото отива преди въпросите в края на страницата, а новите въпроси при тях
      const s = x.slides[n]; s.blocks = old(s); const q = b.filter((o) => o.type === 'check'), t = b.filter((o) => o.type !== 'check'), at = s.blocks.at(-1).type === 'check' ? s.blocks.length - 1 : s.blocks.length;
      s.blocks = [...s.blocks.slice(0, at), ...t.map((o) => ({ ...o, more: 2 })), ...s.blocks.slice(at), ...q.map((o) => ({ ...o, more: 2 }))]; save(j.f, x); k++; done++;
    }
    const left = (Date.now() - t0) / Math.max(1, seen) * (pages - seen) / 3600000;
    if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(50) + '\r');
    console.log(`√ ${Math.floor(100 * seen / pages)}% ${j.id} „${j.title}“ — ${k} страници, ${before} → ${x.slides.reduce((s, y) => s + size(y.blocks), 0)} знака · остават ~${left > 1 ? left.toFixed(1) + ' ч' : Math.ceil(left * 60) + ' мин'}`); if (seen >= max) break;
  }
  console.log(`\nДопълнени ${done} страници, не станаха ${bad} (остават както са били; следващото пускане ги опитва пак). ${Math.round((Date.now() - t0) / 60000)} мин.`);
} catch (e) { console.log('× спря: ' + e.message + '\n  Пусни същото пак, продължава оттук.'); process.exit(1); }
