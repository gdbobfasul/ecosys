// Version: 1.0253
// Общото на скриптовете, с които местният ИИ пише уроци (expand-lessons.mjs, write-from-notes.mjs): питане, проверка и поправка на блоковете.
import fs from 'node:fs'; import * as mod from 'node:module'; import { spawn } from 'node:child_process';
export const str = (x) => typeof x === 'string' && x.trim().length > 0;
export const SKIP = new Set(['type', 'id', 'src', 'kind', 'search', 'unit', 'more']);
export const size = (x) => (typeof x === 'string' ? x.length : Array.isArray(x) ? x.reduce((s, v) => s + size(v), 0) : x && typeof x === 'object' ? Object.entries(x).reduce((s, [k, v]) => s + (SKIP.has(k) ? 0 : size(v)), 0) : 0);
const OLLAMA = process.env.OLLAMA_TEST || 'http://127.0.0.1:11434';
// Заета видеокарта не е спряла Ollama: ако програмата е жива, заявката се праща пак (до 12 пъти), вместо ИИ да спре посред нощ
export async function patient(url, make) {
  for (let i = 0; ; i++) try { return await fetch(url, make()); } catch (e) {
    let up = false; for (let k = 0; k < 6 && !up; k++) { up = await fetch(new URL('/api/tags', url), { signal: AbortSignal.timeout(5000) }).then((x) => x.ok, () => false); if (!up) await new Promise((ok) => setTimeout(ok, Number(process.env.OLLAMA_WAIT || 10000))); }
    if (!up || i >= 12) throw e; console.log('  Ollama е заета, изчаквам я и пробвам пак.');
  }
}
export async function ai(model, content, num_predict, temperature) {
  const r = await patient(OLLAMA + '/api/chat', () => ({ method: 'POST', signal: AbortSignal.timeout(15 * 60000), body: JSON.stringify({ model, stream: true, think: false, format: 'json', messages: [{ role: 'user', content }], options: { num_ctx: 32768, num_predict, temperature } }) })).catch(() => { throw Object.assign(new Error('Ollama не отговаря. Пусни я от менюто Start и повтори командата.'), { stop: true }); });
  if (!r.ok) throw Object.assign(new Error((await r.text()).slice(0, 200)), { stop: true });
  let out = '', buf = ''; const d = new TextDecoder(); for await (const b of r.body) { buf += d.decode(b, { stream: true }); const a = buf.split('\n'); buf = a.pop(); for (const l of a) if (l) { const j = JSON.parse(l); if (j.error) throw new Error(j.error); out += (j.message && j.message.content) || ''; } }
  return JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
}
const run = (cmd, a, text) => new Promise((ok) => { const p = spawn(cmd, a, { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }); p.on('error', () => ok(null)); p.on('close', (c) => ok(c)); p.stdin.on('error', () => {}); p.stdin.end(text); });
const jsOk = async (t) => (await run(process.execPath, ['--check', '--input-type=module', '-'], t)) !== 1;
// TypeScript и JSX не са грешен JavaScript. Типовете се махат и се проверява останалото; където Node не може (в Pupikes-AI), примерът остава за редактора.
const TS = /:\s*(?:string|number|boolean|void|any|unknown|never|[A-Z]\w*)(?:\[\])?\s*[=;,)|{}\n]|^\s*(?:export\s+)?(?:interface|type|enum)\s+\w+|\bas\s+(?:const|[A-Za-z]+)|\w<[A-Za-z]+(?:\[\])?>\s*\(/m, JSX = /<\/[A-Za-z][\w.]*>|<[A-Za-z][^<>]*\/>|<>/;
const tsOk = async (t) => { if (!mod.stripTypeScriptTypes) return true; try { return await jsOk(mod.stripTypeScriptTypes(t)); } catch (e) { return e.code === 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX'; } };
const webOk = async (b) => (b.lang === 'js' && (await jsOk(b.text))) || (JSX.test(b.text) ? true : b.lang === 'ts' || TS.test(b.text) ? tsOk(b.text) : false);
// Само чете кода за грешки в писането; не го изпълнява
const codeOk = async (b) => (b.lang === 'python' ? (await run('python', ['-I', '-c', 'import sys,ast; ast.parse(sys.stdin.buffer.read().decode("utf-8"))'], b.text)) !== 1 : ['js', 'ts', 'jsx', 'tsx'].includes(b.lang) ? webOk(b) : true);
const EMPTY = /маги[яч]|същността|силата на|представи си|мисли си за това|ловушк|универсалн|не [„"]?мисли|безпрекословно|няма трет/i;      // общи приказки
const grams = (t) => { const w = (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []), s = new Set(); for (let i = 0; i + 4 <= w.length; i++) s.add(w.slice(i, i + 4).join(' ')); return s; };
const same = (t, G) => { const a = [...grams(t)]; return a.length < 6 ? 0 : a.filter((x) => G.has(x)).length / a.length; };
// Абзаци, които почти дословно ги има другаде в урока (G = откъсите от по 4 думи)
export const repeated = (t, G) => String(t).split('\n').filter((p) => p.trim() && [...grams(p)].length > 5 && (same(p, G) > 0.45 || [...grams(p)].slice(0, 3).every((g) => G.has(g))));
export const bag = (slides) => grams(slides.flatMap((s) => s.blocks).map((b) => JSON.stringify(b.text || b.items || b.rows || '')).join(' '));
export async function clean(j, x, r) {
  const G = grams(x.slides.flatMap((s) => s.blocks).map((b) => JSON.stringify(b.text || b.items || b.rows || '')).join(' ')), out = []; let why = '';
  for (const b of Array.isArray(r && r.blocks) ? r.blocks : []) {
    let o = null; const it = Array.isArray(b.items) ? b.items : [];
    if (b.type === 'text' && str(b.text)) o = { type: 'text', text: b.text.replace(/\*\*|`/g, '').trim() };
    else if (b.type === 'bullets' && it.length && it.every(str)) o = { type: 'bullets', items: it.map((q) => q.replace(/\*\*|`/g, '')) };
    else if (b.type === 'code' && str(b.text) && b.text.split('\n').length <= 25) { if (await codeOk(b)) o = { type: 'code', text: b.text.replace(/^```\w*\n|\n```$/g, '') }; else why = 'кодът има грешка в писането: ' + b.text.slice(0, 60); }
    else if (b.type === 'check' && it.length && it.every((q) => q && str(q.q) && str(q.a))) o = { type: 'check', items: it.slice(0, 4).map((q) => ({ q: q.q.replace(/\*\*|`/g, ''), a: q.a.replace(/\*\*|`/g, '') })) };
    else if (b.type === 'diagram' && b.kind === 'table' && Array.isArray(b.head) && b.head.length > 1 && b.head.length < 6 && b.head.every(str) && Array.isArray(b.rows) && b.rows.length && b.rows.every((q) => Array.isArray(q) && q.length === b.head.length)) o = { type: 'diagram', kind: 'table', head: b.head, rows: b.rows.map((q) => q.map(String)) };
    else if (b.type === 'diagram' && ['flow', 'hub', 'layers'].includes(b.kind) && it.length > 1 && it.length < 9 && it.every((q) => q && str(q.title)) && (b.kind !== 'hub' || str(b.center))) o = { type: 'diagram', kind: b.kind, ...(b.kind === 'hub' && { center: b.center }), items: it.map((q) => ({ title: q.title, text: str(q.text) ? q.text : '' })) };
    if (o && o.type === 'text') { const R = repeated(o.text, G); if (R.length) { const left = o.text.split('\n').filter((p) => !R.includes(p)).join('\n').replace(/\n{3,}/g, '\n\n').trim(); why = 'този абзац вече го има в урока: „' + R[0].slice(0, 80) + '…“'; if (left.length < 200) continue; o.text = left; } }
    if (!o) continue; const raw = JSON.stringify(o);
    const ru = j.c.key !== 'bulgarian' && /(?<![А-Яа-яЁё])[а-яё]*[ыэё][а-яё]*/.exec(raw), mix = o.type !== 'code' && /[а-я][a-z][а-я]|[а-я]{2,}[a-z](?![a-z])|(?<![a-z])[a-z][а-я]{2,}/i.exec(raw.replace(/\\[nrt"]/g, ' ')), two = /[а-я]{2,}\((?:а|ла|на|та)\)|[а-я]{3,}\/(?:а|ла|на)(?![а-я])/i.exec(raw), vie = j.c.key !== 'bulgarian' && /(?<![а-я])(?:можете|искате|видите|виждате|знаете|имате|мислите|ползвате|заредите|трябва да \p{L}+ете|вашия|вашата|вашите|направете|отворете|опитайте|въведете|натиснете)(?![а-я])/iu.exec(raw);
    if (/[\u2E80-\u9FFF\uAC00-\uD7AF]/.test(raw)) { why = 'има китайски букви'; continue; } if (ru) { why = 'руска дума: ' + ru[0]; continue; } if (mix) { why = 'смесени латински и български букви: ' + mix[0]; continue; } if (vie) { why = 'обръщението е на „Вие“ („' + vie[0] + '“), пиши на „ти“'; continue; } if (two) { why = 'указан е пол: ' + two[0]; continue; }
    const talk = o.type !== 'code' && EMPTY.exec(raw); if (talk) { why = 'общи приказки („' + talk[0] + '“): пиши конкретен пример с числа'; continue; }
    if (o.type !== 'code' && same(raw, G) > 0.3) { why = 'повтаря текст, който вече го има'; continue; } out.push(o);
  }
  return { out, why, topic: r && str(r.topic) ? r.topic.slice(0, 120) : '', note: r && str(r.note) ? r.note.slice(0, 400) : '' };
}
// Граматика, която се оправя без съмнение: в/с пред същата или близка съгласна
const fixText = (t) => t.replace(/(?<![\p{L}\d])([Вв]) (?=[ВФвф][\p{L}])/gu, '$1ъв ').replace(/(?<![\p{L}\d])([Сс]) (?=[СЗсз][\p{L}])/gu, '$1ъс ').replace(/([Сс])канер/g, '$1кенер');
const deep = (o, f) => (typeof o === 'string' ? f(o) : Array.isArray(o) ? o.map((v) => deep(v, f)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, SKIP.has(k) ? v : deep(v, f)])) : o);
// v = отговорът на проверката { bad, fix }: връща верните блокове с поправени думи
export function review(out, v, key) {
  const bad = new Set(v.bad.map((b) => Number(b && b.n)));
  for (let k = 0; k < out.length; k++) if (bad.has(k + 1) && out[k].type === 'code' && out[k + 1] && out[k + 1].type === 'code') bad.add(k + 2);      // падне ли примерът, пада и изходът му
  return out.map((b, k) => { if (bad.has(k + 1)) return null; let o = b; if (b.type !== 'code') { for (const q of Array.isArray(v.fix) ? v.fix : []) if (q && Number(q.n) === k + 1 && str(q.from) && str(q.to) && q.from.length > 2 && q.from.length <= 80 && q.to.length <= 90) o = deep(o, (t) => t.split(q.from).join(q.to)); if (key !== 'bulgarian') o = deep(o, fixText); } return o; }).filter(Boolean);
}

// Втора проверка само на фактите: ИИ изписва всяко твърдение и го смята наново. Връща блоковете без сгрешените и какво не е вярно.
export async function facts(model, blocks) {
  if (!blocks.length) return { out: blocks, why: '' };
  const r = await ai(model, `Провери учебен текст за начинаещи. Блокове:
${JSON.stringify(blocks.map((b, i) => ({ n: i + 1, ...b })))}

Извади всяко твърдение, което може да се провери: число, сметка, мерна единица (1 KB = 1024 байта, 1 байт = 8 бита), какво показва дадено меню или програма (напр. Диспечерът на задачите на Windows НЕ показва температура на процесора), какво излиза от код, как работи нещо. Най-много 12, първо съмнителните. За всяко ПЪРВО сметни или обясни наново в check, и чак тогава реши ok.
Отговори само с JSON: {"facts":[{"n":номер на блока,"claim":"твърдението, до 100 знака","check":"сметката или как е наистина, до 120 знака","ok":true или false}]}`, 2200, 0);
  if (!Array.isArray(r.facts)) throw new Error('няма проверка');
  const bad = r.facts.filter((f) => f && f.ok === false && Number(f.n)), no = new Set(bad.map((f) => Number(f.n)));
  return { out: blocks.filter((_b, i) => !no.has(i + 1)), why: bad.map((f) => `„${f.claim}“ не е вярно: ${f.check}`).join('; ').slice(0, 400) };
}

// Текст, останал без примера си: проверката е махнала кода, а изречението „В горния пример…“ или „…следния код:“ стои. had = приетото досега за страницата.
const EX = '(?:пример|код|откъс|програма|функция|команда)\\p{L}*', UP = new RegExp('(?:горн(?:ия|ият|ата|ото|ите)|предишн(?:ия|ият|ата|ите))\\s+' + EX + '|' + EX + '\\s+(?:по-)?горе(?!\\p{L})', 'iu'), DOWN = new RegExp('(?:следн(?:ия|ият|ата|ото|ите)|долн(?:ия|ият|ата|ите)|този)\\s+' + EX + '[^.\\n]*:\\s*(?:\\n|$)|' + EX + '\\s+(?:по-)?долу(?!\\p{L})', 'iu');
const shows = (b) => !!b && ['code', 'diagram', 'image'].includes(b.type), says = (b) => (b.type === 'text' ? b.text : b.type === 'bullets' ? b.items.join('\n') : '');
export function orphans(had, out) {
  const keep = []; let why = '';
  out.forEach((b, k) => {
    const t = says(b), next = out[k + 1], up = UP.exec(t), down = DOWN.exec(t) || (b.type === 'text' && /:\s*$/.test(t) && [t.trim().split('\n').pop().slice(-60)]), miss = (up && ![...had, ...keep].some((x) => x.type === 'code') && up[0]) || (down && !shows(next) && !(next && next.type === 'bullets') && down[0]);
    if (miss) why = `текстът сочи към пример, който го няма („${miss.trim().slice(0, 60)}“): дай първо целия код в блок code, после го обяснявай`; else keep.push(b);
  }); return { out: keep, why };
}

// Проверено с TypeScript 7.1 и Node 26: местният ИИ помни по-стари версии
export const hints = (title) => (/typescript/i.test(title) ? `
ВЕРНИ ФАКТИ ЗА TYPESCRIPT (по-нови са от това, което помниш): кодът се слага в блок code с lang ts. „node hello.ts“ тръгва направо (Node 22.18 и по-нов): типовете се махат, но НЕ се проверяват; проверява ги само „tsc“. В папка с tsconfig.json се пише само „tsc“, без име на файл. При грешка в типовете tsc пак прави .js файла, освен с „noEmitOnError“: true. Строгата проверка (strict) е включена по начало. target „ES5“ вече го няма. Не измисляй текст на съобщение за грешка: не си ли сигурен, опиши грешката с думи.
` : '');
