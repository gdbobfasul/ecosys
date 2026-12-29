// Version: 1.0253
// Рисува материала на урока: текст, списъци, код, снимки, картинки с думи, схеми и въпроси със скрит отговор.
(function () {
  'use strict';
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const PT = {
    bg: 'Провери се|Покажи отговора|Снимката още не е изтеглена.|Изтегли снимки|Тегля снимките…', ru: 'Проверь себя|Показать ответ|Снимок ещё не скачан.|Скачать снимки|Скачиваю снимки…', ky: 'Өзүңдү текшер|Жоопту көрсөтүү|Сүрөт али жүктөлө элек.|Сүрөттөрдү жүктөө|Сүрөттөр жүктөлүүдө…', en: 'Check yourself|Show the answer|This picture is not downloaded yet.|Download pictures|Downloading pictures…',
    uk: 'Перевір себе|Показати відповідь|Знімок ще не завантажено.|Завантажити знімки|Завантажую знімки…', de: 'Prüfe dich|Antwort zeigen|Dieses Bild ist noch nicht heruntergeladen.|Bilder herunterladen|Bilder werden heruntergeladen…', fr: 'Teste-toi|Afficher la réponse|Cette image n’est pas encore téléchargée.|Télécharger les images|Téléchargement des images…', es: 'Compruébalo|Mostrar la respuesta|Esta imagen aún no está descargada.|Descargar imágenes|Descargando imágenes…',
    it: 'Verifica|Mostra la risposta|Questa immagine non è ancora stata scaricata.|Scarica le immagini|Scarico le immagini…', pt: 'Verifica|Mostrar a resposta|Esta imagem ainda não foi transferida.|Transferir imagens|A transferir imagens…', ar: 'اختبر نفسك|أظهر الإجابة|لم يتم تنزيل هذه الصورة بعد.|تنزيل الصور|جارٍ تنزيل الصور…', hi: 'खुद को जाँचो|उत्तर दिखाओ|यह तस्वीर अभी डाउनलोड नहीं हुई है।|तस्वीरें डाउनलोड करें|तस्वीरें डाउनलोड हो रही हैं…',
    ja: '確認しよう|答えを見る|この画像はまだダウンロードされていません。|画像をダウンロード|画像をダウンロードしています…', 'zh-Hant': '自我檢查|顯示答案|這張圖片還沒下載。|下載圖片|正在下載圖片…'
  };
  const PW = {"bg": "Напиши своя отговор тук. После ще можеш да видиш верния.", "ru": "Напиши свой ответ здесь. Потом можно будет увидеть правильный.", "ky": "Жообуңду ушул жерге жаз. Андан кийин туура жоопту көрө аласың.", "en": "Write your answer here. Then you can see the correct one.", "uk": "Напиши свою відповідь тут. Потім можна буде побачити правильну.", "de": "Schreibe deine Antwort hier. Danach kannst du die richtige sehen.", "fr": "Écris ta réponse ici. Tu pourras ensuite voir la bonne.", "es": "Escribe aquí tu respuesta. Después podrás ver la correcta.", "it": "Scrivi qui la tua risposta. Poi potrai vedere quella giusta.", "pt": "Escreve aqui a tua resposta. Depois podes ver a correta.", "ar": "اكتب إجابتك هنا. بعد ذلك يمكنك رؤية الإجابة الصحيحة.", "hi": "अपना उत्तर यहाँ लिखो। उसके बाद सही उत्तर देख सकते हो।", "ja": "ここに自分の答えを書こう。そのあと正しい答えを見られます。", "zh-Hant": "先在這裡寫下你的答案，之後就能看正確答案。"}, MINE = new Map();      // написаното от курсиста стои, докато урокът е отворен
  const say = () => { const l = String(window.CLI18N ? CLI18N.cur() : 'bg'); return PW[l] || PW[l.slice(0, 2)] || PW.en; };
  const T = (i) => (PT[window.CLI18N ? CLI18N.cur() : 'bg'] || PT[String(window.CLI18N && CLI18N.cur()).slice(0, 2)] || PT.en).split('|')[i];
  async function picture(box, course, id, small) {
    const p = window.lesson && window.lesson.pic ? await window.lesson.pic(course, id) : null; box.replaceChildren();
    if (p) { const i = new Image(); i.src = p.src; i.alt = ''; box.append(i); if (!small && p.lic) box.append(el('small', 'credit', (p.by ? p.by + ' · ' : '') + p.lic)); if (!small) i.onclick = () => { const o = el('div', 'zoom'), z = new Image(); z.src = p.src; o.append(z); o.onclick = () => o.remove(); document.body.append(o); }; return; }
    const m = el('div', 'nopic'); m.append(el('span', '', '🖼')); if (!small) { const b = el('button', 'ghost', T(3)); b.onclick = () => { b.disabled = true; b.textContent = T(4); window.lesson.getPics(course); }; m.append(el('p', '', T(2)), b); } box.append(m);
  }
  // Клавиатурите на трите курса по машинопис; цветът показва пръста (по колони, отляво надясно)
  const KEYS = { bds: [',уеишщксдзц', 'ьяаожгтнвмч', 'юйъэфхпрлб'], ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю.'], en: ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'] }, FINGER = [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7];
  const DG = {
    keys(b) { const w = el('div', 'dg keys'), m = new Set((b.mark || []).map((x) => String(x).toLowerCase())); w.dir = 'ltr'; (KEYS[b.layout] || KEYS.en).forEach((r, n) => { const d = el('div', 'kr'); d.style.paddingLeft = n * 16 + 'px'; [...r].forEach((k, i) => d.append(el('kbd', 'f' + FINGER[i] + (m.size && !m.has(k) ? ' off' : ''), k))); w.append(d); }); return w; },
    flow(b) { const w = el('ol', 'dg flow'); b.items.forEach((x, i) => { const c = el('li'); c.append(el('i', '', String(i + 1)), el('b', '', x.title), el('span', '', x.text || '')); w.append(c); }); return w; },
    hub(b) { const w = el('div', 'dg hub'); w.append(el('div', 'mid', b.center)); const g = el('div', 'ring'); for (const x of b.items) { const c = el('div', 'node'); c.append(el('b', '', x.title), el('span', '', x.text || '')); g.append(c); } w.append(g); return w; },
    bars(b) { const w = el('div', 'dg bars'), max = Math.max(...b.items.map((x) => x.value)); for (const x of b.items) { const r = el('div', 'bar'), t = el('div', 'track'), f = el('div', 'fill'); f.style.width = Math.max(4, 100 * x.value / max) + '%'; t.append(f); r.append(el('span', '', x.title), t, el('b', '', x.value + (b.unit ? ' ' + b.unit : ''))); w.append(r); } return w; },
    table(b) { const w = el('table', 'dg tbl'), h = el('tr'); for (const x of b.head) h.append(el('th', '', x)); w.append(h); for (const r of b.rows) { const t = el('tr'); for (const x of r) t.append(el('td', '', x)); w.append(t); } return w; },
    layers(b) { const w = el('div', 'dg layers'); for (const x of b.items) { const c = el('div', 'node'); c.append(el('b', '', x.title), el('span', '', x.text || '')); w.append(c); } return w; }
  };
  // Редове с код, попаднали в обикновен текст, се показват като код, с отстъпите си. Изречение на кирилица извън кавички не е код.
  const codeLine = (l) => { const s = l.replace(/"[^"]*"|'[^']*'|#.*$/g, '""').trim(); return !/[а-яёієґң]/i.test(s) && /^(def \w+\(.*:$|class \w+.*:$|return\b.+|import \w+|from \w+ import|(for|while|if|elif) .+:$|else:$|try:$|except\b.*:$|(const|let|var) \w+ ?=|[a-z_][\w.]* ?[-+*\/]?= ?\S|[a-z_][\w.]*\(.*\);?$)/.test(s); };
  const KIND = {
    text: (b) => { const d = el('div', 'txt'); let pre = null; for (const p of String(b.text).split('\n')) { if (codeLine(p)) { if (pre) pre.textContent += '\n' + p; else d.append(pre = el('pre', '', p)); } else if (p.trim()) { pre = null; d.append(el('p', '', p)); } } return d; },
    bullets: (b) => { const u = el('ul'); for (const x of b.items || []) u.append(el('li', '', x)); return u; },
    code: (b) => el('pre', '', b.text || ''),
    image: (b, course) => { const f = el('figure'), p = el('div', 'pic'); picture(p, course, b.id); f.append(p, el('figcaption', '', b.caption || '')); return f; },
    pics: (b, course) => { const g = el('div', 'pics'); for (const x of b.items) { const c = el('div', 'card'), p = el('div', 'pic'); picture(p, course, x.id, true); c.append(p, el('b', '', x.word), el('span', '', x.text || '')); g.append(c); } return g; },
    diagram: (b) => { const f = el('figure'); if (DG[b.kind]) f.append(DG[b.kind](b)); if (b.text) f.append(el('figcaption', '', b.text)); return f; },
    check: (b) => { const d = el('div', 'check'); d.append(el('h4', '', '✍ ' + T(0))); for (const x of b.items) { const q = el('details'), t = el('textarea'), b = el('button', 'ghost', T(1)), a = el('p', '', x.a); t.placeholder = say(); t.value = MINE.get(x.q) || ''; t.rows = 2; a.hidden = true;      // верният отговор се отваря чак след като курсистът напише своя
      const can = () => { b.disabled = t.value.trim().length < 1; }; t.oninput = () => { MINE.set(x.q, t.value); can(); }; b.onclick = () => { a.hidden = false; b.hidden = true; }; can(); q.append(el('summary', '', x.q), t, b, a); d.append(q); } return d; }
  };
  // Добавеното към урока (more), заедно с въпросите към него, стои под стрелка „Прочети повече“; рисува се чак при отваряне.
  const OPEN = new WeakSet(), make = (l, course) => l.filter((b) => KIND[b.type]).map((b) => KIND[b.type](b, course));
  window.BLOCKS = { draw(box, blocks, course) {
    const all = blocks || [], more = all.filter((b) => b.more); box.replaceChildren(...make(all.filter((b) => !b.more), course)); if (!more.length) return;
    const d = el('details', 'more'), fill = () => { if (d.childNodes.length < 2) d.append(...make(more, course)); }; d.append(el('summary', '', BACK.t(window.CLI18N ? CLI18N.cur() : 'bg', 'more')));
    if (OPEN.has(all)) { fill(); d.open = true; } d.ontoggle = () => { if (d.open) { OPEN.add(all); fill(); } else OPEN.delete(all); }; box.append(d);
  } };
})();
