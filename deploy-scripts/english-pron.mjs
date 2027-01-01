#!/usr/bin/env node
// Version: 1.0253
// Произношението в курса по английски е записано навсякъде по един и същ начин: [ˈти:чъ], [θиŋк], [ðъ кæт].
// Скриптът пише скобите наново дума по дума от речник (CMU, свободен лиценз), превърнат в британски изговор.
//   node deploy-scripts/english-pron.mjs english-003 english-004           показва какво ще смени и кое не разбира
//   node deploy-scripts/english-pron.mjs english-003 --write               записва
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, '../private/pupikes-lock/shared/lessons-full/english'), D = JSON.parse(fs.readFileSync(path.join(HERE, 'english-pron/cmudict.json'), 'utf8')), OWN = JSON.parse(fs.readFileSync(path.join(HERE, 'english-pron/own.json'), 'utf8'));
export const LETTER = { a: 'ей', b: 'би:', c: 'си:', d: 'ди:', e: 'и:', f: 'еф', g: 'джи:', h: 'ейч', i: 'ай', j: 'джей', k: 'кей', l: 'ел', m: 'ем', n: 'ен', o: 'оу', p: 'пи:', q: 'кю:', r: 'а:', s: 'ес', t: 'ти:', u: 'ю:', v: 'ви:', w: 'ˈдабъл ю:', x: 'екс', y: 'wай', z: 'зед' };
const V = { AW: 'ау', AY: 'ай', EH: 'е', EY: 'ей', IH: 'и', IY: 'и:', OW: 'оу', OY: 'ой', UH: 'у', UW: 'у:', AE: 'æ', AA: 'о', AO: 'о:', AH: 'а', ER: 'ъ:' };
const C = { B: 'б', CH: 'ч', D: 'д', DH: 'ð', F: 'ф', G: 'г', HH: 'х', JH: 'дж', K: 'к', L: 'л', M: 'м', N: 'н', NG: 'ŋ', P: 'п', R: 'р', S: 'с', SH: 'ʃ', T: 'т', TH: 'θ', V: 'в', W: 'w', Y: 'й', Z: 'з', ZH: 'ж' };
const BEFORE_R = { AA: 'а:', AO: 'о:', EH: 'еъ', IH: 'иъ', IY: 'иъ', UH: 'уъ', UW: 'уъ', AY: 'айъ', AW: 'ауъ', AE: 'а:' };
const ONSET = /^(?:s?(?:P|T|K)(?:R|L|W|Y)?|S (?:P|T|K|M|N|L|W)|[A-Z]+)$/, two = new Set('P R,P L,P Y,B R,B L,B Y,T R,T W,T Y,D R,D W,K R,K L,K W,K Y,G R,G L,F R,F L,F Y,V Y,M Y,N Y,TH R,SH R,HH Y,S P,S T,S K,S M,S N,S L,S W'.split(','));
export function say(word) {
  const w = word.toLowerCase().replace(/’/g, "'"); if (Object.hasOwn(OWN, w)) return OWN[w]; const p = D[w]; if (!p) return null;
  const a = p.split(' ').map((x) => ({ s: x.replace(/\d/, ''), n: /\d/.test(x) ? Number(x.at(-1)) : null })), isV = (x) => x && x.n !== null, many = a.filter(isV).length > 1, out = []; let mark = -1;
  a.forEach((x, i) => {
    const next = a[i + 1], after = a[i + 2];
    if (!isV(x)) { if (x.s === 'R' && !isV(next)) return out.push(''); out.push(C[x.s]); return; }
    if (x.n === 1 && many && mark < 0) { let k = i; if (a[k - 1] && !isV(a[k - 1])) { k--; if (a[k - 1] && !isV(a[k - 1]) && two.has(a[k - 1].s + ' ' + a[k].s)) { k--; if (a[k - 1] && a[k - 1].s === 'S' && /^(P|T|K)$/.test(a[k].s)) k--; } } mark = k; }
    let v = V[x.s]; if (x.s === 'AH' && x.n === 0) v = 'ъ'; if (x.s === 'ER' && x.n === 0) v = isV(next) ? 'ър' : 'ъ'; else if (x.s === 'ER' && isV(next)) v = /^(hurr|curr|worr|courag)/.test(w) ? 'ар' : 'ъ:р';
    if (x.s === 'IY' && x.n === 0 && !next) v = 'и'; if (x.s === 'IY' && x.n === 0 && isV(next)) v = 'и';
    if (next && next.s === 'R' && BEFORE_R[x.s]) { if (!isV(after)) v = BEFORE_R[x.s]; else v = { AA: 'о', AO: 'о', EH: 'е', IH: 'и', AE: 'æ' }[x.s] || BEFORE_R[x.s]; }
    out.push(v);
  });
  if (mark >= 0) out[mark] = 'ˈ' + out[mark];
  return out.join('').replace(/йу/g, 'ю').replace(/йа/g, 'я');
}
const EN = "[A-Za-z][A-Za-z'’]*", isBr = (t) => /[А-Яа-яæθðŋʃˈ]/.test(t) && !/[A-Zf-vyz]/.test(t);
// Думите пред скобата, колкото са и вътре в нея (най-близките до нея)
function phrase(before, inner) {
  const cut = before.replace(/ \/ /g, ' ').split(/\n|\[[^\]]*\]| — | – |[:;|=→•()„“]|\s{2,}/).pop(), words = cut.match(new RegExp(EN, 'g')) || [], sep = [...inner.matchAll(/[.,?!/–]/g)].length; return { words, sep };
}
// Колко си приличат старият и новият запис: така не се пипа „cat започва с [к]“ и нарочно грешното „[тинк]“ в таблица с грешки
const bone = (t) => t.toLowerCase().replace(/[ˈ:.,?!–/ -]/g, '').replace(/æ/g, 'е').replace(/ð/g, 'д').replace(/θ/g, 'т').replace(/ŋг?/g, 'н').replace(/w/g, 'у').replace(/ʃ/g, 'ш').replace(/ъ/g, 'а').replace(/р/g, '').replace(/й/g, 'и').replace(/ю/g, 'иу').replace(/(.)\1+/g, '$1');
function near(a, b) { a = bone(a); b = bone(b); let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let k = 1; k <= b.length; k++) q[k] = Math.min(p[k] + 1, q[k - 1] + 1, p[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)); p = q; } return p[b.length] / Math.max(1, a.length, b.length); }
const PAIR = /^(?:[bcdfghjklmnpqrstvwxyz]{2,3}|[aeiouy]{2}|[aeo]w|[aeiou]r|oy|ay|ey|ese|es|er|qu|igh|ge|ing|tion)$/i, KEEP = /^(?:tv|pc|uk|us|mr|ms|mrs|we|he|me|be|my|by|or|er|you|do|to|so|go|no|of|on|is|it|at|an|in|if|up|am|as|us|ice)$/i;
const abbr = (w) => /^[A-Z]{2,4}$/.test(w) && !/^(?:OK|IT|IS|AM|ARE|I|NOT|THE|A|AN|ON|IN|MY|YOUR|HE|SHE|WE|YOU|THEY|TO|BE|DO|DOES)$/.test(w);
const sayAll = (use) => use.map((w, i) => { if (/^the$/i.test(w) && use[i + 1]) { const x = abbr(use[i + 1]) ? LETTER[use[i + 1][0].toLowerCase()] : say(use[i + 1]); return x && /^ˈ?[аеиоуъæ]/.test(x) ? 'ði' : 'ðъ'; } if (abbr(w)) return [...w].map((x) => LETTER[x.toLowerCase()]).join(' '); if (w === 'A' && /^(?:is|for|as)$/i.test(use[i + 1] || '') || (/^[B-HJ-Z]$/.test(w))) return LETTER[w.toLowerCase()]; return w === 'A' && use.length === 1 ? 'ей' : say(w); });
export function fix(text, log = [], lead = '') {
  return text.replace(/\[([^\]\n]{1,160})\]/g, (all, inner, at) => {
    if (!isBr(inner)) return all; const tail = (lead + text.slice(0, at)).trimEnd();
    const sp = /(?:^|[\s:,(])((?:[A-Z]-)+[A-Z])$/.exec(tail); if (sp) return '[' + sp[1].split('-').map((x) => LETTER[x.toLowerCase()]).join(', ') + ']';       // изреждане на букви: E-L-E-N-A
    if (inner.includes(' → ')) { const m = new RegExp(`(${EN}) → (?:${EN} )*(${EN})$`).exec(tail), a = m && say(m[1]), b = m && say(m[2]); if (!a || !b) { log.push('стрелка: ' + tail.slice(-40) + ' ' + all); return all; } const next = `[${a} → ${b}]`; if (next !== all) log.push(`~ ${m[1]}, ${m[2]}: ${all} → ${next}`); return next; }
    const { words } = phrase(tail, inner); if (!words.length) return all;
    const n = inner.trim().split(/\s+/).filter((x) => /\p{L}/u.test(x)).length; let use = n === 1 && words.length > 1 ? words.slice(-1) : words;
    if (use.length === 1) { const w = use[0], l = LETTER[w.toLowerCase()]; if (l) return /^[ъа]$/.test(inner) && /^a$/i.test(w) ? '[ъ]' : inner.length > 1 && near(inner, l) < 0.35 ? '[' + l + ']' : /^(?:[иаеою]:?|ай|оу|ей|и:)$/.test(inner) && near(inner, l) === 0 ? '[' + l + ']' : all; if (PAIR.test(w) && !KEEP.test(w) && !abbr(w)) return all; }
    // при различен брой думи: вземат се последните думи, които най-много приличат на скобата
    let got = null, best = 9; for (let k = 0; k < use.length; k++) { const part = use.slice(k), g = sayAll(part); if (part.length !== n && k === 0 && use.length !== n) { /* пробва и по-къси */ } if (g.some((x) => !x)) { if (k === 0) best = 9; continue; } const d = near(inner, g.join(' ')); if (d < best - 0.001) { best = d; got = g; } if (part.length === n && use.length === n) break; }
    if (!got) { log.push(`няма в речника: ${use.filter((w) => !say(w)).join(', ')} ← ${use.join(' ')} [${inner}]`); return all; }
    if (best > 0.45) { if (inner.length > 3) log.push(`не прилича: ${use.join(' ')} [${inner}] ≠ [${got.join(' ')}]`); return all; }
    const next = '[' + got.join(' ') + ']'; if (next !== all) log.push(`~ ${use.join(' ')}: ${all} → ${next}`); return next;
  });
}
export function fixLesson(x, log) {
  for (const s of x.slides) for (const b of s.blocks) {
    if (b.text) b.text = fix(b.text, log);
    if (b.type === 'bullets') b.items = b.items.map((t) => fix(t, log));
    if (b.type === 'pics') for (const q of b.items) if (q.text) q.text = fix(q.text, log, q.word + ' ');
    if (b.type === 'check') for (const q of b.items) { q.q = fix(q.q, log); q.a = fix(q.a, log); }
    if (b.type === 'diagram') { for (const q of b.items || []) { if (q.text) q.text = fix(q.text, log, (q.title || '') + ' '); if (q.title) q.title = fix(q.title, log); } const wrong = (b.head || []).findIndex((h) => /греш/i.test(h)); if (b.rows) b.rows = b.rows.map((r) => r.map((t, i) => i === wrong ? t : fix(t, log, i && /^\s*\[/.test(t) ? r[i - 1] + ' ' : ''))); }
  }
  if (x.task) x.task = fix(x.task, log); return x;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) for (const id of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
  const f = path.join(DIR, id + '.json'), x = JSON.parse(fs.readFileSync(f, 'utf8')), log = []; fixLesson(x, log); console.log(`== ${id}: сменени ${log.filter((l) => l[0] === '~').length}, неясни ${log.filter((l) => l[0] !== '~').length}`); if (!process.argv.includes('--quiet')) console.log(log.join('\n'));
  if (process.argv.includes('--write')) fs.writeFileSync(f, JSON.stringify(x, null, 1) + '\n');
}
