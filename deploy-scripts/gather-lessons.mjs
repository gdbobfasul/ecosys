#!/usr/bin/env node
// Version: 1.0253
// Събира материал за уроците, които още не са написани: записки по темата и снимки. Работи с ИИ на този компютър (точка 100), без абонамент.
//   node deploy-scripts/gather-lessons.mjs X:\II-temp                  всички оставащи уроци от всички курсове, подред
//   node deploy-scripts/gather-lessons.mjs X:\II-temp english ai       само тези курсове
//   node deploy-scripts/gather-lessons.mjs X:\II-temp --write       и веднага пише от събраното целия дълъг урок (lesson-writer.mjs)
//   node deploy-scripts/gather-lessons.mjs X:\II-temp --check          само проверка: какво е готово и какво не става
// За всеки урок: <папка>\<курс>\<урок>\ zapiski.md (записките), iztochnici.txt (откъде са), snimki\*.webp, danni.json (всичко за следващата стъпка).
// Спреш ли го (Ctrl+C), същата команда продължава оттам. Текстът е само за факти: уроците се пишат с наши думи.
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { find, shrink } from './lesson-photo-lib.mjs'; import { patient } from './lesson-ai-lib.mjs'; import { writeLesson, fileOf } from './lesson-writer.mjs';
const CLUB = path.join(path.dirname(fileURLToPath(import.meta.url)), '../private/pupikes-lock'), PLAN = JSON.parse(fs.readFileSync(process.env.UROCI_PLAN || path.join(CLUB, 'shared/courses.json'), 'utf8')).courses;
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; }, max = Number(opt('max', Infinity)), only = opt('only'), WRITE = args.includes('--write'); let model = opt('model', '');
const ORDER = ['programming_m3', 'programming', 'programming_m6', 'ai', 'typing_bg', 'typing', 'typing_en', 'english', 'italian', 'bulgarian'];      // най-краткият курс пръв: той най-бързо става цял
const OUT = args.find((a) => !a.startsWith('--') && !ORDER.includes(a)); if (!OUT) { console.log('Кажи папката: node deploy-scripts/gather-lessons.mjs X:\\II-temp'); process.exit(1); }
const FULL = process.env.LESSONS_OUT || path.join(CLUB, 'shared/lessons-full');
const want = ORDER.filter((k) => args.includes(k)), written = (k, l) => fs.existsSync(path.join(FULL, k, l.id + '.json'));
const full = new Set(PLAN.filter((c) => c.key === 'programming').flatMap((c) => c.lessons.filter((l) => written(c.key, l)).map((l) => l.title)));
// Уроците, дадени на другите компютри от -admin, тук се прескачат: двама ИИ не пишат един и същи урок
const given = (id) => { try { return JSON.parse(fs.readFileSync(path.join(CLUB, '../uroci-arhiv/.rabota/razdadeni.json'), 'utf8')).ids.includes(id); } catch { return false; } };
const every = (want.length ? want : ORDER).flatMap((k) => { const c = PLAN.find((x) => x.key === k); return c.lessons.filter((l) => l.type !== 'exam' && !written(k, l) && !(/^programming_/.test(k) && full.has(l.title))).map((l) => ({ c, l, dir: path.join(OUT, k, l.id) })); }), all = every.filter((j) => (!only || j.l.id === only) && !given(j.l.id));
const LANGS = process.env.UROCI_EZICI ? [] : ['english', 'italian', 'bulgarian'];      // езиците само се събират: местният ИИ си измисля правила, уроците им се пишат отделно
const data = (j) => { try { return JSON.parse(fs.readFileSync(path.join(j.dir, 'danni.json'), 'utf8')); } catch { return null; } };
const wordsOf = (s) => (s.match(/[\p{L}\p{N}]+/gu) || []).length;

if (args.includes('--check')) {
  let ok = 0, pics = 0; const bad = [], byC = {};
  for (const j of all) { const d = data(j), b = (byC[j.c.key] = byC[j.c.key] || [0, 0, 0]); b[1]++; if (!d) continue; b[0]++; const lost = d.photos.filter((p) => { try { return fs.statSync(path.join(j.dir, 'snimki', p.id + '.webp')).size < 2000; } catch { return true; } }).length; pics += d.photos.length - lost; b[2] += d.photos.length - lost; const why = [d.why, lost && lost + ' снимки липсват на диска'].filter(Boolean).join('; '); if (why) bad.push(j.l.id + ' „' + j.l.title + '“: ' + why); else ok++; }
  for (const [k, b] of Object.entries(byC)) console.log(k.padEnd(16), `${b[0]}/${b[1]} събрани, ${b[2]} снимки`);
  console.log(`\nДобри ${ok}, за преглед ${bad.length}, снимки ${pics}.`); bad.slice(0, 60).forEach((b) => console.log('! ' + b)); process.exit(0);
}

const API = (process.env.OLLAMA_TEST || 'http://127.0.0.1:11434') + '/api/';
async function ai(content, num_predict) {
  const r = await patient(API + 'chat', () => ({ method: 'POST', body: JSON.stringify({ model, stream: true, think: false, format: 'json', messages: [{ role: 'user', content }], options: { num_ctx: 32768, num_predict, temperature: 0.3 } }) })).catch(() => { throw Object.assign(new Error('Ollama не отговаря. Пусни я от менюто Start и повтори командата.'), { stop: true }); });
  if (!r.ok) throw Object.assign(new Error((await r.text()).slice(0, 200)), { stop: true });
  let out = '', buf = ''; const d = new TextDecoder(); for await (const b of r.body) { buf += d.decode(b, { stream: true }); const a = buf.split('\n'); buf = a.pop(); for (const l of a) if (l) { const j = JSON.parse(l); if (j.error) throw new Error(j.error); out += (j.message && j.message.content) || ''; } }
  return JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
}
// Търси scraper-bot (task.py): подава му се какво, къде, какво да прескача и по какво да подбира. DOCS са предпочитани, не ограничение.
const DOCS = ['developer.mozilla.org', 'docs.python.org', 'nodejs.org', 'react.dev', 'www.typescriptlang.org', 'www.postgresql.org', 'fastapi.tiangolo.com', 'docs.sqlalchemy.org', 'docs.docker.com', 'www.php.net', 'expressjs.com', 'getbootstrap.com', 'tailwindcss.com', 'kotlinlang.org', 'developer.android.com', 'dev.java', 'docs.oracle.com', 'docs.github.com', 'git-scm.com', 'playwright.dev', 'pandas.pydata.org', 'matplotlib.org', 'docs.pytest.org', 'redis.io', 'nginx.org', 'owasp.org', 'www.freepascal.org', 'scrumguides.org', 'alembic.sqlalchemy.org', 'junit.org', 'vite.dev', 'reactrouter.com', 'jwt.io', 'letsencrypt.org', 'www.freecodecamp.org', 'javascript.info', 'www.w3schools.com', 'realpython.com', 'www.digitalocean.com'];
const LEARN = ['www.learnenglish.de', 'onlineitalianclub.com', 'www.typing.com'];
const MAXT = 7000, BOT = process.env.UROCI_BOTOVE ? path.join(process.env.UROCI_BOTOVE, 'search-bot') : path.join(CLUB, '../scraper-bot'), host = (u) => new URL(u).host.replace(/^www\./, '');
const search = (job) => new Promise((ok, no) => { const p = spawn('python', ['task.py', '--job', '-'], { cwd: BOT, windowsHide: true, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }); let out = '', err = ''; p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { err += b; }); p.on('error', () => no(Object.assign(new Error('няма Python на този компютър'), { stop: true }))); p.on('close', () => { try { ok(JSON.parse(out)); } catch { no(new Error('търсачът: ' + err.trim().split('\n').pop().slice(0, 200))); } }); p.stdin.end(JSON.stringify(job)); });
const TAT = { english: 'eng-bul', italian: 'ita-bul', bulgarian: 'bul-rus' }, OWN = { english: ['en', 'bg'], italian: ['it', 'en', 'bg'], bulgarian: ['bg', 'ru', 'en'] };
// Задачата към търсача за един урок
const jobOf = (c, plan) => ({
  searches: arr(plan.pages).filter((p) => p && p.q && !/^https?:/.test(p.q)).slice(0, 10).map((p) => ({ source: { 'wikipedia-bg': 'wikipedia:bg', url: 'web' }[p.site] || p.site || 'web', q: String(p.q) })), urls: arr(plan.pages).map((p) => p && p.q).filter((q) => /^https:/.test(q || '')),
  extract: ['text'], max: 6, per_search: 2, max_chars: MAXT,
  skip: { domains: ['pinterest', 'facebook', 'youtube.com', 'instagram', 'tiktok', 'quora.com', 'scribd.com', 'amazon', ...(LANG[c.key] ? ['stackoverflow.com', 'developer.mozilla.org'] : [])], topics: ['adult', 'gambling'] },
  criteria: { min_words: 120, max_per_domain: 2, min_score: 3, langs: OWN[c.key] || ['en', 'bg'], prefer_domains: LANG[c.key] ? LEARN.slice(0, 2).concat('wikibooks.org') : DOCS.concat(LEARN[2]) }
});
// Готови изречения с превод от хора: думите ги дава моделът
async function pairs(key, words) {
  const r = await search({ searches: words.slice(0, 8).map((q) => ({ source: 'tatoeba', q, langs: TAT[key] })), extract: ['sentences'], max: 20, per_search: 2, criteria: { max_per_domain: 20 } }), out = new Map(r.results.flatMap((x) => x.sentences).map((x) => [x.text, x.translation]));
  return out.size ? { title: 'Tatoeba: изречения с превод', url: 'https://tatoeba.org', text: [...out].map(([a, b]) => a + ' — ' + b).join('\n') } : null;
}
const LANG = { english: 'английски', italian: 'италиански', bulgarian: 'български за хора, които говорят руски' };
const about = ({ c, l }) => `Курс: „${c.title}“. Тема на месеца: ${l.monthTitle || ''}. Урок: „${l.title}“.\nПлан на урока: ${JSON.stringify(l.slides).slice(0, 2500)}`;
const PHOTOS = 'photos: от 2 до 4 РАЗЛИЧНИ неща, които наистина могат да се снимат: предмет, място, уред, храна, хора на работа. Темата е код или понятие? Дай предмети от живота, с които идеята се обяснява нагледно, всеки път различни и точно за този урок, и в caption кажи в едно кратко изречение какво се вижда и каква е връзката. Без лаптопи, телефони и екрани, освен ако урокът е точно за тях. search е обикновен предмет със своя статия в английската Wikipedia (напр. Padlock, Mailbox), не понятие от програмирането, не лого и не програма.';
const taken = (c) => { const n = new Map(), pages = new Set(); for (const x of every) if (x.c.key === c) for (const p of (data(x) || { photos: [] }).photos) { pages.add(p.page); n.set(p.search, (n.get(p.search) || 0) + 1); } return { pages, words: [...n.keys()].slice(-60) }; };   // вече ползваното в курса
const USED = (j) => { const w = taken(j.c.key).words; return w.length ? '\nТези предмети вече са ползвани в други уроци, дай НОВИ: ' + w.join(', ') + '.' : ''; };
const askPhotos = (j, had) => `Търсиш снимки за учебен урок за начинаещи.\n${about(j)}\n\nОтговори само с JSON: {"photos":[{"id":"kratko-ime-na-latinica","search":"точно заглавие на статия в английската Wikipedia","caption":"какво се вижда и как е свързано с урока, на български"}]}\n${PHOTOS}${USED(j)}${had.length ? '\nЗа тези не се намери снимка, дай други: ' + had.join(', ') : ''}`;
const askPlan = (j, why) => `Подготвяш материал за учебен урок за начинаещи.\n${about(j)}

Кажи кои страници да се прочетат и какви истински снимки са нужни. Отговори само с JSON:
{"pages":[{"site":"wikipedia","q":"точно заглавие на статия в английската Wikipedia"},{"site":"wikibooks","q":"думи за търсене в Wikibooks на английски"},{"site":"mdn","q":"думи за търсене в MDN"},{"site":"stackoverflow","q":"чест въпрос по темата, на английски"},{"site":"wiktionary","q":"дума"},{"site":"wikipedia-bg","q":"заглавие в българската Wikipedia"},{"site":"web","q":"заявка за обща търсачка, както би я написал в Google"},{"site":"url","q":"https://… пълен адрес на страница, която със сигурност съществува"}],"words":["думи за търсене на изречения"],"photos":[{"id":"kratko-ime-na-latinica","search":"точно заглавие на статия в английската Wikipedia за предмета","caption":"какво трябва да се вижда, на български"}]}
pages: 7–9 различни, най-близките точно до темата, от поне 4 различни места, от wikipedia най-много 2, поне 2 от вида web. ${LANG[j.c.key] ? 'Курсът е по чужд език: давай wikibooks, wiktionary, статии за граматиката и url от сайтове за учене на този език (напр. ' + LEARN.slice(0, 2).join(', ') + '). words: 6–8 думи или кратки изрази от урока, на изучавания език.' : 'words: празен списък. mdn само за HTML, CSS, JavaScript и HTTP. stackoverflow само за програмиране. Дай поне 3 url от официални документации и учебни сайтове, напр.: ' + DOCS.concat(LEARN[2]).join(', ') + '.'}
${PHOTOS}${USED(j)}${why ? '\nПредишният опит не стана: ' + why : ''}`;
const askNotes = (j, src, why) => `Подготвяш записки за учебен урок за начинаещи. По тях друг ще напише урока.\n${about(j)}

ИЗТОЧНИЦИ:\n${src.map((s, i) => `[${i + 1}] ${s.title}\n${s.text.slice(0, MAXT)}`).join('\n\n')}

Напиши записките на ${j.c.key === 'bulgarian' ? 'руски' : 'български'}, с твои думи, без да преписваш изречения. Вземай само това, което е по темата на урока. Не измисляй: каквото го няма в източниците и не си напълно сигурен в него, не го пиши. Кодът да е верен и пълен. Отговори само с JSON:
{"used":[номерата на източниците, които наистина са по темата],"parts":[{"title":"подтема","points":["факт или обяснение в 1–3 изречения"]}],"terms":["Термин — обяснение"],"examples":[{"title":"какво показва","text":"${LANG[j.c.key] ? 'думи, фрази и диалози от изучавания език, по един на ред, с превод' : 'код, команди или решен пример, с нов ред \\n'}"}],"mistakes":["честа грешка и как се оправя"],"tasks":["идея за задача с кратък отговор"]}
Искам 5–8 подтеми с по 4–7 точки, 8–15 термина, 4–6 примера, 4–6 грешки, 5 задачи. Общо поне 900 думи.${why ? '\nПредишният опит не стана: ' + why : ''}`;
const arr = (x) => (Array.isArray(x) ? x : []), str = (x) => (typeof x === 'string' ? x.trim() : '');
function notesText(j, n) {
  const list = (t, a) => (a.length ? `\n## ${t}\n${a.map((x) => '- ' + x).join('\n')}\n` : '');
  return `# ${j.l.title}\n${arr(n.parts).map((p) => list(str(p.title), arr(p.points).map(str).filter(Boolean))).join('')}${list('Термини', arr(n.terms).map(str).filter(Boolean))}\n## Примери\n${arr(n.examples).map((e) => `### ${str(e.title)}\n\`\`\`\n${str(e.text)}\n\`\`\`\n`).join('')}${list('Чести грешки', arr(n.mistakes).map(str).filter(Boolean))}${list('Задачи', arr(n.tasks).map((x) => str(x) || (x && [x.task, x.answer].filter(Boolean).join(' Отговор: '))).filter(Boolean))}`;
}
function wrong(n, text) {
  if (!arr(n.used).length) return 'нито един източник не е по темата'; if (wordsOf(text) < 550) return 'само ' + wordsOf(text) + ' думи'; if (arr(n.parts).length < 4) return 'под 4 подтеми'; if (arr(n.terms).length < 5) return 'под 5 термина'; if (arr(n.examples).length < 2) return 'под 2 примера';
  const cyr = (text.match(/[а-яё]/gi) || []).length, lat = (text.replace(/```[\s\S]*?```/g, '').match(/[a-z]/gi) || []).length; if (cyr < lat) return 'записките не са на кирилица'; if (/[\u4e00-\u9fff]/.test(text)) return 'китайски знаци в текста'; const mix = /[A-Za-z]{3,}[а-я]{2,}|[а-я]{3,}[A-Za-z]{2,}/.exec(text); if (mix) return 'дума със смесени латински и български букви: ' + mix[0]; return '';
}
// Снимките на урока: каквото е поискано, а не се ли намери нищо, още два опита с други предмети
async function pictures(j, asked) {
  fs.mkdirSync(path.join(j.dir, 'snimki'), { recursive: true }); const photos = [], had = [], skip = taken(j.c.key).pages;
  for (let i = 0; i < 3 && !photos.length; i++) {
    if (i || !asked.length) { try { asked = arr((await ai(askPhotos(j, had), 700)).photos); } catch (e) { if (e.stop) throw e; continue; } }
    for (const p of asked.slice(0, 4)) {
      const id = str(p && p.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40), cap = str(p && p.caption), q = str(p && p.search) || id.replace(/-/g, ' '); if (!id || !cap || photos.some((x) => x.id === id)) continue; had.push(q);
      try { const f = await find(q, cap, { local: model, strict: true, skip }); if (f && !photos.some((x) => x.page === f[0].page)) { await shrink(f[1], path.join(j.dir, 'snimki', id + '.webp')); skip.add(f[0].page); photos.push({ id, caption: cap, search: q, by: f[0].creator, lic: f[0].lic, page: f[0].page }); } } catch (e) { if (/ENOSPC|EIO|ENOENT|EPERM/.test(e.code || '')) throw e; }
    }
  }
  return photos;
}
const seen = new Map();   // същата тема в друг курс по програмиране: материалът се копира, не се търси пак
async function gather(j) {
  const old = data(j); if (old) { fs.rmSync(path.join(j.dir, 'snimki'), { recursive: true, force: true }); const d = { ...old, photos: await pictures(j, []), again: true }; fs.writeFileSync(path.join(j.dir, 'danni.json'), JSON.stringify(d, null, 1)); return d; }   // събран без снимки: само те
  const twin = /^programming/.test(j.c.key) && seen.get(j.l.title); if (twin && data(twin) && data(twin).photos.length) { fs.cpSync(twin.dir, j.dir, { recursive: true }); const d = data(j); fs.writeFileSync(path.join(j.dir, 'danni.json'), JSON.stringify({ ...d, id: j.l.id }, null, 1)); return { ...d, copy: true }; }
  let plan, src = [], why = ''; const hosts = () => new Set(src.map((s) => host(s.url))).size;
  for (let i = 0; i < 3 && (i < 2 ? hosts() < 3 : src.length < 2); i++) {
    try { plan = await ai(askPlan(j, why), 1200); } catch (e) { if (e.stop) throw e; why = 'не беше верен JSON'; continue; }
    const r = await search(jobOf(j.c, plan)).catch((e) => { if (e.stop) throw e; return { results: [], skipped: [] }; });
    for (const s of r.results) if (!src.some((x) => x.url === s.url) && src.filter((x) => host(x.url) === host(s.url)).length < 2) src.push(s);
    why = 'малко намерени страници, дай други места. Тези не станаха: ' + r.skipped.map((x) => x.url + ' (' + x.why + ')').join('; ').slice(0, 500);
  }
  const tat = TAT[j.c.key] && await pairs(j.c.key, arr(plan && plan.words).map(str).filter(Boolean));
  // по една страница от всяко място, после вторите; най-много 6
  src = src.map((s, i) => [src.slice(0, i).filter((x) => host(x.url) === host(s.url)).length, i, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]).slice(0, tat ? 5 : 6); if (tat) src.unshift(tat);
  if (!src.length) throw new Error('няма намерени източници');
  let n, text = ''; why = ''; for (let i = 0; i < 3; i++) { try { n = await ai(askNotes(j, src, why), 9000); text = notesText(j, n); why = wrong(n, text); } catch (e) { if (e.stop) throw e; why = 'не беше верен JSON'; } if (!why) break; }
  if (!text) throw new Error(why);
  fs.rmSync(path.join(j.dir, 'snimki'), { recursive: true, force: true }); const photos = await pictures(j, arr(plan.photos));
  const used = arr(n.used).map(Number).filter((x) => src[x - 1]);
  fs.writeFileSync(path.join(j.dir, 'zapiski.md'), text); fs.writeFileSync(path.join(j.dir, 'iztochnici.txt'), src.map((s, i) => (used.includes(i + 1) ? '+ ' : '- ') + s.title + '  ' + s.url).join('\n') + '\n');
  const d = { id: j.l.id, title: j.l.title, course: j.c.key, words: wordsOf(text), why, sources: src.map((s, i) => ({ title: s.title, url: s.url, used: used.includes(i + 1) })), photos, sentences: tat ? tat.text.split('\n') : [] }; fs.writeFileSync(path.join(j.dir, 'danni.json'), JSON.stringify(d, null, 1)); return d;   // danni.json е последен: има ли го, урокът е събран
}
if (!model) { const t = await fetch(API + 'tags').then((r) => r.json()).catch(() => null); if (!t) { console.log('× Ollama не отговаря. Пусни я от менюто Start (или точка 100) и повтори командата.'); process.exit(1); } const m = t.models.filter((x) => (x.capabilities || []).includes('vision')).sort((a, b) => b.size - a.size)[0]; if (!m) { console.log('× Няма инсталиран модел, който вижда снимки. Пусни точка 100.'); process.exit(1); } model = m.name; }
for (const j of all) if (data(j) && !seen.has(j.l.title)) seen.set(j.l.title, j);
// Урок от 3- или 6-месечния курс със същото заглавие като готов пълен: взима се той (за 3 месеца без допълнителния текст)
if (WRITE) { const big = PLAN.find((c) => c.key === 'programming'); for (const k of ['programming_m3', 'programming_m6']) for (const l of PLAN.find((c) => c.key === k).lessons) { const twin = big.lessons.find((x) => x.title === l.title && written('programming', x)), to = fileOf({ c: { key: k }, l }); if (l.type === 'exam' || !twin || fs.existsSync(to)) continue; const x = JSON.parse(fs.readFileSync(path.join(FULL, 'programming', twin.id + '.json'), 'utf8')), slides = k === 'programming_m3' ? x.slides.map((s) => ({ ...s, blocks: s.blocks.filter((b) => !b.more) })) : x.slides; fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, JSON.stringify({ id: l.id, by: 'ii', slides, task: l.task || x.task }, null, 1) + '\n'); console.log(`= ${l.id} „${l.title}“ — взет от ${twin.id}`); } }
const first = new Map(), again = new Set(); for (const j of every) for (const p of (data(j) || { photos: [] }).photos) { const k = j.c.key + p.page; if (first.has(k) && first.get(k) !== j.l.title) again.add(j); else first.set(k, j.l.title); }   // същата снимка в по-ранен урок: търсят се други
const bare = (j) => { const d = data(j); return d && (again.has(j) || (!d.photos.length && !d.again)); }, jobs = all.filter((j) => (WRITE && !LANGS.includes(j.c.key)) || !data(j) || bare(j)).slice(0, max), total = jobs.length, t0 = Date.now(); let ok = 0, bad = 0;
console.log(`Модел: ${model}\nПапка: ${path.resolve(OUT)}\n${WRITE ? 'Уроци за събиране и писане' : 'Уроци за събиране'}: ${jobs.length} (готови са ${all.length - all.filter((j) => !data(j)).length} от ${all.length}). Спиране: Ctrl+C, после същата команда продължава.\n`);
// Без дупки: написаният урок веднага се удължава, а който не стане, се опитва до 3 пъти; не стане ли и тогава, ИИ спира и не минава на следващия.
// Недовършеният урок се пази по страници, така че новият опит продължава от последната добра.
const longer = (j) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'expand-lessons.mjs'), '--only', j.l.id], { stdio: 'inherit' }); p.on('error', () => ok(1)); p.on('close', (c) => ok(c == null ? 1 : c)); });
const tries = new Map();
while (jobs.length) { const j = jobs.shift(); if (given(j.l.id)) continue;
  const t = Date.now(); try { const d = data(j) && !bare(j) ? data(j) : await gather(j); let w = null; if (WRITE && !LANGS.includes(j.c.key)) { w = await writeLesson(model, j, (a, b) => { if (process.stdout.isTTY) process.stdout.write(`\r  ${j.l.id}: пиша страница ${a} от ${b}   `); else if (process.env.UROCI_BOTOVE) console.log(`${j.l.id}: пиша страница ${a} от ${b}`); }); if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(60) + '\r'); } ok++; if (!seen.has(j.l.title)) seen.set(j.l.title, j); const left = (Date.now() - t0) / (ok + bad) * jobs.length / 60000; console.log(`${d.why ? '!' : '√'} ${Math.floor(100 * (ok + bad) / total)}% ${j.l.id} „${j.l.title}“ — ${w ? `пълен урок: ${w.pages} страници, ${w.chars} знака` : 'записки ' + d.words + ' думи'}, ${d.photos.length} снимки${d.why ? ' (' + d.why + ')' : ''}, ${Math.round((Date.now() - t) / 1000)} сек · остават ~${left > 90 ? (left / 60).toFixed(1) + ' ч' : Math.ceil(left) + ' мин'}`);
    if (w && await longer(j)) { console.log('Спирам: удължаването не мина. Пусни същата команда, продължава оттук.'); process.exit(1); } }
  catch (e) { console.log(`× ${j.l.id} „${j.l.title}“: ${e.message}`); if (e.stop || /ENOSPC|EIO|ENOENT|EPERM|EROFS/.test(e.code || '')) { console.log('Спирам. Оправи горното и пусни същата команда, продължава оттук.'); process.exit(1); }
    const n = (tries.get(j) || 0) + 1; tries.set(j, n); if (n < 3) { console.log('  Пробвам пак същия урок.'); jobs.unshift(j); continue; }
    if (WRITE && !LANGS.includes(j.c.key)) { console.log(`Спирам на ${j.l.id} след 3 опита, за да не остане дупка. Пусни същата команда за нов опит.`); process.exit(1); } bad++; }
}
console.log(`\nГотово: събрани ${ok}, не станаха ${bad}. Пусни пак същата команда за неуспешните, или с --check за отчет.`);
