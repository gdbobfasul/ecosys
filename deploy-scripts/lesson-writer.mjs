// Version: 1.0253
// Пише пълен урок от събрания материал (gather-lessons.mjs --write): първо план на страниците, после всяка страница поотделно,
// с проверка и с долна граница на знаците. Темите и редът им са от courses.json; скриптът не ги мести.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { ai, clean, facts, hints, orphans, review, size, str } from './lesson-ai-lib.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), PICS = process.env.LESSONS_OUT ? path.join(process.env.LESSONS_OUT, 'pics') : path.join(CLUB, 'lesson-pics');
const FULL = process.env.LESSONS_OUT || path.join(CLUB, 'shared/lessons-full'), PART = process.env.LESSONS_OUT ? path.join(process.env.LESSONS_OUT, '.pisane') : path.join(ROOT, 'private/uroci-arhiv/.rabota/pisane'), NOTES = path.join(process.env.LESSONS_OUT || path.join(ROOT, 'private/uroci-arhiv'), 'belezhki-ot-ii.txt');
const isLang = (k) => ['english', 'italian', 'bulgarian'].includes(k), small = (k) => k === 'programming_m3' || k === 'ai' || k.startsWith('typing');
export const LEN = (k) => (small(k) ? 1100 : 1600);                       // знаци на страница за часа; при дългите курсове останалото го добавя expand-lessons.mjs, под „Прочети повече“
export const fileOf = (j) => path.join(FULL, j.c.key, j.l.id + '.json'), written = (j) => fs.existsSync(fileOf(j));
const put = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(x, null, 1) + '\n'); for (let i = 0; ; i++) try { fs.renameSync(f + '.tmp', f); return; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } };
const arr = (x) => (Array.isArray(x) ? x : []), read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function head(j, notes, photos) {
  const L = j.c.lessons, i = L.indexOf(j.l), l = j.l;
  return `Ти си опитен преподавател и пишеш пълен урок за начинаещи. Курс: „${j.c.title}“. Месец ${l.month}: ${l.monthTitle || ''}. Урок ${l.n}: „${l.title}“.
${j.c.key === 'bulgarian' ? 'Курсистите говорят руски: ВСИЧКИ обяснения, заглавия и въпроси са на РУСКИ, само учебният материал е на български.' : isLang(j.c.key) ? 'Обясненията са на български, учебният материал е на изучавания език.' : 'Всичко е на български; само кодът, командите и имената на програми са както си са.'}
Вече учено: ${L.slice(Math.max(0, i - 14), i).map((x) => x.title).join('; ') || 'нищо, това е началото'}.
РЕДЪТ НА ТЕМИТЕ В КУРСА Е ТВЪРД. Това се учи ПО-КЪСНО и тук не се въвежда и не се ползва: ${L.slice(i + 1, i + 60).filter((x) => x.type !== 'exam').map((x) => x.title).join('; ') || '(няма)'}.

КРАТКИЯТ ПЛАН на урока (всичко от него влиза):
${JSON.stringify({ slides: l.slides, task: l.task }).slice(0, 5000)}

${hints(l.title + ' ' + (l.monthTitle || ''))}
ЗАПИСКИ, събрани от няколко места (фактите взимай оттук, но може да има грешки, проверявай):
${notes.slice(0, 16000)}
${photos.length ? '\nСНИМКИ: ' + photos.map((p) => p.id + ' = ' + p.caption).join(' | ') : ''}
`;
}
const askPlan = (H, N, photos, why) => `${H}
ЗАДАЧА: раздели урока на точно ${N} страници, от най-лесното към по-трудното. Първата казва какво ще се научи и защо е нужно, последната е преговор. Всяка друга е за ЕДНО нещо; поне две са решени примери от начало до край и една е за честите грешки. Без повторения между страниците.
Отговори само с JSON: {"pages":[{"title":"кратко заглавие","about":"какво точно се обяснява и с какъв пример, 1–3 изречения"${photos.length ? ',"photo":"име на снимка от списъка или празно"' : ''}}],"note":"ако тема в курса трябва да се премести или смени, напиши го тук с едно изречение; иначе празно"}${why ? '\nПРЕДИШНИЯТ ОПИТ НЕ СТАНА: ' + why : ''}`;
const askPage = (j, H, P, n, got, need, why, extra) => `${H}
СТРАНИЦИТЕ НА УРОКА:
${P.map((p, i) => `${i + 1}. ${p.title}: ${p.about}`).join('\n')}

ЗАДАЧА: напиши страница ${n + 1}: „${P[n].title}“. Не по-малко от ${need} знака текст. Обясни подробно, стъпка по стъпка, с конкретни имена и числа: какво е, защо е така, пример, какво излиза, какво се бърка. Започнатото довърши докрай, дори да излезе до 1000 знака повече. Не разказвай темите на другите страници. Първият блок е text. Редове с код НИКОГА не стоят в text: спираш текста, слагаш блок code и продължаваш в нов text.
${n === P.length - 1 ? 'Това е преговорът: най-важното накратко и check с 6–8 въпроса и задачи с пълни отговори.' : 'Накрая сложи check с 1–3 въпроса или малки задачи с пълен верен отговор.'}
ДОБРЕ: „Билетът е 200 сома, а до 12 години е 100. Мира е на 12. При age < 12 условието е False и касата иска 200. Смени знака на <= и пусни пак: сега излиза 100.“
ЗЛЕ: „Компютърът не мисли, той просто смята. Представи си ключалка. Това е силата на логиката.“ Без сравнения с врати, ключове и магия, без общи приказки, без изречения, които казват същото с други думи.
Език: ${j.c.key === 'bulgarian' ? 'руски' : 'български'}, на „ти“, къси, чисти и правилни изречения, без измислени думи, без указване на пол. Само верни неща.
${got.length ? 'Това вече е прието за страницата, продължи след него и НЕ го повтаряй: ' + JSON.stringify(got) + '\n' : ''}${extra ? 'Ако по темата няма какво повече да се каже, добави check с 2–4 нови примерни задачи с конкретни данни и пълни отговори с обяснение.\n' : ''}Отговори само с JSON: {"blocks":[…]}. Блокове:
{"type":"text","text":"абзаци, разделени с \\n"}
{"type":"bullets","items":["…"]}
${isLang(j.c.key) ? '{"type":"code","lang":"text","text":"думи, фрази и диалози, по един на ред: чуждо [произношение] — превод"}' : '{"type":"code","lang":"python|js|ts|html|css|sql|shell|text","text":"цял пример, който тръгва така, както е написан; до 20 реда"}  — какво излиза на екрана сложи в отделен code с lang text'}
{"type":"diagram","kind":"flow","items":[{"title":"…","text":"…"}]}  — стъпки (3–7); kind може да е и "layers" (пластове) или "hub" с "center" (едно нещо и частите му)
{"type":"diagram","kind":"table","head":["…"],"rows":[["…"]]}  — до 4 колони
{"type":"check","items":[{"q":"въпрос или задача","a":"отговор с обяснение"}]}${why ? '\nПРЕДИШНИЯТ ОПИТ НЕ СТАНА: ' + why + '. Поправи точно това.' : ''}`;
const askCheck = (H, title, out) => `${H}
Към страница „${title}“ колега предлага тези блокове:
${JSON.stringify(out.map((b, i) => ({ n: i + 1, ...b })))}
Ти си строг редактор. Провери всеки: верен ли е всеки факт, число и сметка; тръгва ли кодът и излиза ли точно написаното; верен ли е отговорът; не ползва ли нещо от темите за по-късно. Дребен стил не е грешка.
За сгрешена дума, пол, съгласуване или предлог НЕ отхвърляй блока, а я поправи във fix: from е точно както е написано (до 60 знака), to е правилното.
Отговори само с JSON: {"bad":[{"n":номер,"why":"каква е грешката"}],"fix":[{"n":номер,"from":"…","to":"…"}]}. Ако всичко е вярно: {"bad":[],"fix":[]}.`;

async function page(model, j, H, P, n, slides) {
  const CODE = /(?:^|\n) *(?:const |let |var |def |import |<\/?[a-z]+[ >]|\}\)?;|console\.log\(|print\()/i;
  const min = LEN(j.c.key); let got = [], why = '';
  for (let i = 0; i < 6 && size(got) < min * 0.95; i++) {
    let r; try { r = await clean(j, { slides: [...slides, { title: '', blocks: got }] }, await ai(model, askPage(j, H, P, n, got, Math.max(400, min - size(got)), why, i >= 2), 3600, 0.3 + i * 0.08)); } catch (e) { if (e.stop) throw e; why = 'това не е верен JSON'; continue; }
    if (i < 4 && !isLang(j.c.key)) { const n0 = r.out.length; r.out = r.out.filter((b) => b.type !== 'text' || !CODE.test(b.text)); if (r.out.length < n0) r.why = 'в text има редове с код: сложи ги в отделен блок code'; }
    if (!r.out.length) { why = r.why || 'няма нито един верен блок'; continue; }
    let v; try { v = await ai(model, askCheck(H, P[n].title, r.out), 1100, 0); } catch (e) { if (e.stop) throw e; continue; } if (!Array.isArray(v.bad)) continue;
    let F; try { F = await facts(model, review(r.out, v, j.c.key)); } catch (e) { if (e.stop) throw e; continue; }
    const O = orphans(got, F.out); F.out = O.out;      // примерът е паднал → пада и текстът за него
    let sum = size(got); const first = !got.length; got.push(...F.out.filter((b, k) => { const z = size(b); if (sum + z > min + 1400 && !(first && !k)) return false; sum += z; return true; }));
    why = [O.why, F.why, r.why, ...v.bad.map((b) => b && b.why)].filter(str).join('; ').slice(0, 300) || 'текстът още е къс';
  }
  if (size(got) < min * 0.8) throw new Error(`страница ${n + 1} „${P[n].title}“ остана къса (${size(got)} знака): ${why}`);
  const t = got.findIndex((b) => b.type === 'text'); if (t > 0) got.unshift(...got.splice(t, 1));      // страницата започва с обяснение, не с гол код
  return [...got.filter((b) => b.type !== 'check'), ...got.filter((b) => b.type === 'check')];      // въпросите са в края на страницата
}
// j = { c: курс, l: урок, dir: папката със събраното }. Недовършеният урок се пази по страници и продължава оттам.
export async function writeLesson(model, j, log = () => {}) {
  const d = read(path.join(j.dir, 'danni.json')), notes = fs.readFileSync(path.join(j.dir, 'zapiski.md'), 'utf8'), photos = arr(d && d.photos), H = head(j, notes, photos), N = 14, tmp = path.join(PART, j.l.id + '.json');
  const st = read(tmp) || { pages: null, slides: [] };
  for (let i = 0, why = ''; !st.pages; i++) {
    if (i > 3) throw new Error('няма план на страниците: ' + why);
    let r; try { r = await ai(model, askPlan(H, N, photos, why), 2600, 0.3); } catch (e) { if (e.stop) throw e; why = 'това не е верен JSON'; continue; }
    const p = arr(r.pages).filter((x) => x && str(x.title) && str(x.about)); if (p.length < N - 2 || p.length > N + 2) { why = 'страниците са ' + p.length + ', трябват ' + N; continue; }
    if (str(r.note)) fs.appendFileSync(NOTES, `${j.l.id}: предложение: ${r.note.slice(0, 400).replace(/\s+/g, ' ')}\n`); st.pages = p; put(tmp, st);
  }
  const P = st.pages;
  for (let n = st.slides.length; n < P.length; n++) {
    log(n + 1, P.length); const blocks = await page(model, j, H, P, n, st.slides), ph = photos.find((p) => p.id === P[n].photo && !st.slides.some((s) => s.photo === p.id));
    if (ph) blocks.splice(1, 0, { type: 'image', id: photoId(j, ph), search: ph.search, caption: ph.caption }); st.slides.push({ title: P[n].title, ...(ph && { photo: ph.id }), blocks }); put(tmp, st);
  }
  // снимка, останала без страница, отива на първата без снимка
  for (const p of photos) if (!st.slides.some((s) => s.photo === p.id)) { const s = st.slides.find((x) => !x.photo); if (s) { s.photo = p.id; s.blocks.splice(1, 0, { type: 'image', id: photoId(j, p), search: p.search, caption: p.caption }); } }
  const cred = path.join(PICS, 'credits.json'), all = read(cred) || {};
  for (const p of photos) { const f = path.join(j.dir, 'snimki', p.id + '.webp'), id = photoId(j, p); if (!fs.existsSync(f)) { for (const s of st.slides) s.blocks = s.blocks.filter((b) => b.id !== id); continue; } fs.mkdirSync(path.join(PICS, 'src'), { recursive: true }); fs.copyFileSync(f, path.join(PICS, 'src', id + '.webp')); all[id] = { by: p.by, lic: p.lic, page: p.page }; }
  if (photos.length) { const now = { ...(read(cred) || {}), ...all }; put(cred, now); }
  // краткият план остава буквално: от точките и кода му се правят упражненията
  const plan = { title: j.c.key === 'bulgarian' ? 'Главное кратко' : 'Най-важното накратко', blocks: arr(j.l.slides).flatMap((s) => arr(s.blocks)) }, slides = st.slides.map(({ title, blocks }) => ({ title, blocks })); if (plan.blocks.length) slides.splice(-1, 0, plan);
  put(fileOf(j), { id: j.l.id, by: 'ii', slides, task: j.l.task || '' }); fs.rmSync(tmp, { force: true });
  return { pages: slides.length, chars: size(slides.map((s) => s.blocks)) };
}
const photoId = (j, p) => (j.l.id + '-' + p.id).slice(0, 40).replace(/-+$/, '');
