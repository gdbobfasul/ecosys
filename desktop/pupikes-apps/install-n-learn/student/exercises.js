// Version: 1.0252
// Упражнения, тестове, диктовки, тренажор по машинопис и запис на глас в прозореца на урока. Проверката е в engine/shared/grade.cjs;
// администраторът проверява същите отговори наново. Текстовете на упражненията идват с урока, подписани от клуба.
'use strict';
(function () {
  const X = {
    bg: { ex: 'Упражнения', mat: 'Материал', check: 'Провери', next: 'Нататък ▶', right: 'Вярно!', wrong: 'Не е вярно. Правилно е: ', done: 'Резултат', sent: 'Изпратено на преподавателя.', end: 'Предай теста', endQ: 'Останаха въпроси без отговор: {n}. Да го предам ли?', of: 'Въпрос {i} от {n}', part: 'Част', free: 'Тази част я проверява преподавателят.', play: '🔊 Чуй', slow: '🐢 По-бавно', noVoice: 'Няма глас за този език в Windows: диктовката се пропуска и не се брои.', start: 'Започни да пишеш: времето тръгва с първия знак.', typed: '{cpm} знака/мин · точност {acc}%', goal: 'Цел: {cpm} знака/мин и {acc}%', again: 'Още веднъж', redo: 'Направи ги пак', pass: 'успешно (от 60%)', fail: 'под 60%', rec: '🎤 Запиши се', stop: '⏹ Спри', noMic: 'Няма микрофон.', recHint: 'Чуй, повтори, запиши се и сравни. Записът тръгва с „Изпрати“.', none: 'Към този урок няма упражнения: прочети материала и направи задачата.', order: 'Натискай думите подред', wait: 'Отговорът е записан.' },
    en: { ex: 'Exercises', mat: 'Material', check: 'Check', next: 'Next ▶', right: 'Correct!', wrong: 'Not correct. The right answer: ', done: 'Result', sent: 'Sent to the teacher.', end: 'Hand in the test', endQ: 'Questions without an answer: {n}. Hand it in?', of: 'Question {i} of {n}', part: 'Part', free: 'The teacher checks this part.', play: '🔊 Listen', slow: '🐢 Slower', noVoice: 'Windows has no voice for this language: the dictation is skipped and not counted.', start: 'Start typing: time runs from the first character.', typed: '{cpm} characters/min · accuracy {acc}%', goal: 'Goal: {cpm} characters/min and {acc}%', again: 'Once more', redo: 'Do them again', pass: 'passed (from 60%)', fail: 'below 60%', rec: '🎤 Record yourself', stop: '⏹ Stop', noMic: 'No microphone.', recHint: 'Listen, repeat, record yourself and compare. The recording goes with “Send”.', none: 'This lesson has no exercises: read the material and do the task.', order: 'Press the words in order', wait: 'Answer saved.' },
    ru: { ex: 'Упражнения', mat: 'Материал', check: 'Проверить', next: 'Дальше ▶', right: 'Верно!', wrong: 'Неверно. Правильно: ', done: 'Результат', sent: 'Отправлено преподавателю.', end: 'Сдать тест', endQ: 'Вопросов без ответа: {n}. Сдать?', of: 'Вопрос {i} из {n}', part: 'Часть', free: 'Эту часть проверяет преподаватель.', play: '🔊 Слушать', slow: '🐢 Медленнее', noVoice: 'В Windows нет голоса для этого языка: диктант пропускается и не считается.', start: 'Начните печатать: время идёт с первого знака.', typed: '{cpm} зн/мин · точность {acc}%', goal: 'Цель: {cpm} зн/мин и {acc}%', again: 'Ещё раз', redo: 'Сделать заново', pass: 'сдано (от 60%)', fail: 'ниже 60%', rec: '🎤 Записать себя', stop: '⏹ Стоп', noMic: 'Нет микрофона.', recHint: 'Послушайте, повторите, запишите себя и сравните. Запись уйдёт с кнопкой «Отправить».', none: 'К этому уроку нет упражнений: прочитайте материал и выполните задание.', order: 'Нажимайте слова по порядку', wait: 'Ответ записан.' },
    ky: { ex: 'Көнүгүүлөр', mat: 'Материал', check: 'Текшерүү', next: 'Андан ары ▶', right: 'Туура!', wrong: 'Туура эмес. Туурасы: ', done: 'Жыйынтык', sent: 'Мугалимге жөнөтүлдү.', end: 'Тестти тапшыруу', endQ: 'Жоопсуз суроолор: {n}. Тапшырайынбы?', of: '{n} суроонун {i}-си', part: 'Бөлүк', free: 'Бул бөлүктү мугалим текшерет.', play: '🔊 Угуу', slow: '🐢 Жайыраак', noVoice: 'Windowsто бул тилдин үнү жок: диктант өткөрүлүп, эсептелбейт.', start: 'Жазып баштаңыз: убакыт биринчи тамгадан башталат.', typed: '{cpm} белги/мүн · тактык {acc}%', goal: 'Максат: {cpm} белги/мүн жана {acc}%', again: 'Дагы бир жолу', redo: 'Кайра жасоо', pass: 'өттү (60%дан)', fail: '60%дан төмөн', rec: '🎤 Үнүңдү жазуу', stop: '⏹ Токтотуу', noMic: 'Микрофон жок.', recHint: 'Угуп, кайталап, үнүңүздү жазып салыштырыңыз. Жазуу «Жөнөтүү» менен кетет.', none: 'Бул сабакта көнүгүү жок: материалды окуп, тапшырманы аткарыңыз.', order: 'Сөздөрдү ирети менен басыңыз', wait: 'Жооп сакталды.' }
  };
  const ready = {}; const words = (l) => (ready[l] = ready[l] || Object.assign({}, X.en, X[l] || LANGS15.part(l, 'e')));
  const t = (k, p) => { const l = (window.CLI18N && window.CLI18N.cur && window.CLI18N.cur()) || 'en'; let s = words(l)[k]; for (const n in p) s = s.replace('{' + n + '}', p[n]); return s; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const synth = window.speechSynthesis, voiceOf = (l) => (synth ? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(l)) : null);
  const speak = (text, lang, rate) => { const v = voiceOf(lang); if (!v) return false; synth.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = rate; synth.speak(u); return true; };
  if (synth) synth.getVoices();                                  // Chromium зарежда гласовете след първото питане

  let L = null, ex = [], given = [], at = 0, finished = null, exam = false, box = null, onTab = null, memo = '';
  const save = () => { try { localStorage.setItem(memo, JSON.stringify({ given, finished, n: ex.length })); } catch {} };
  function load(d, view, tab) {
    L = d; box = view; onTab = tab; ex = (d.lesson && d.lesson.ex) || []; exam = d.kind === 'exam'; given = []; at = 0; finished = null; memo = 'ex|' + d.id + '|' + d.lang + '|' + d.date;
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('ex|') && Date.parse(k.slice(-10)) < Date.now() - 30 * 86400000) localStorage.removeItem(k); const s = JSON.parse(localStorage.getItem(memo)); if (s && s.n === ex.length) { given = s.given; finished = s.finished; at = Math.max(0, ex.findIndex((_x, i) => given[i] == null)); } } catch {}
    draw();
  }
  const label = () => (ex.length ? '✏️ ' + t('ex') + ' ' + (finished ? '✓' : given.filter((g) => g != null).length + '/' + ex.length) : '');
  function finish() {
    const r = GRADE.score(ex, given); finished = { percent: r.percent, right: r.right, total: r.total, cpm: r.cpm, acc: r.acc, ok: r.ok }; save();
    window.lesson.sendAnswer({ id: L.id, lang: L.lang, course: L.course, groupStart: L.groupStart, dateKey: L.date, lessonNo: L.no, taskId: 'ex', given: ex.map((_e, i) => (given[i] == null ? null : given[i])) }); draw();
  }
  function handIn() { const n = ex.filter((_e, i) => given[i] == null || given[i] === '').length; if (!n || confirm(t('endQ', { n }))) finish(); }
  const go = (i) => { if (synth) synth.cancel(); at = i; draw(); };
  function answer(v, view, verdict) {                            // в теста верният отговор не се показва
    given[at] = v; save(); if (onTab) onTab(label()); if (exam) return;
    const e = ex[at], ok = GRADE.check(e, v); verdict.replaceChildren(el('b', ok ? 'good' : 'bad', ok ? t('right') : e.type === 'type' ? '' : t('wrong')), ok || e.type === 'type' ? '' : el('span', '', e.a), ' ', btn(at + 1 < ex.length ? t('next') : t('done'), () => (at + 1 < ex.length ? go(at + 1) : finish())));
    view.querySelectorAll('.opt,.try').forEach((b) => { b.disabled = true; }); const n = verdict.querySelector('button'); n.focus();
  }
  const KIND = {
    choice(e, v, out) { const g = el('div', 'opts'); e.o.forEach((o) => { const b = btn(o, () => { g.querySelectorAll('.opt').forEach((x) => x.classList.toggle('on', x === b)); answer(o, v, out); if (!exam) b.classList.add(GRADE.check(e, o) ? 'yes' : 'no'); }, 'opt' + (given[at] === o ? ' on' : '')); g.append(b); }); v.append(g); },
    write(e, v, out) { field(v, out, (s) => s); },
    dict(e, v, out) {
      if (!voiceOf(e.lang)) { v.append(el('p', 'bad', t('noVoice')), btn(t('next'), () => { given[at] = { skip: true }; save(); at + 1 < ex.length ? go(at + 1) : exam ? draw() : finish(); })); return; }
      const r = el('div', 'row'); r.append(btn(t('play'), () => speak(e.a, e.lang, 0.9), 'ghost'), btn(t('slow'), () => speak(e.a, e.lang, 0.6), 'ghost')); v.append(r); field(v, out, (s) => s); speak(e.a, e.lang, 0.9);
    },
    order(e, v, out) {
      const words = e.a.split(/\s+/), bank = words.map((w, i) => [w, (i * 7919 + e.a.length * 31) % 101 + i / 100]).sort((a, b) => a[1] - b[1]).map((x) => x[0]); if (bank.join(' ') === words.join(' ')) bank.reverse();
      const line = el('div', 'line'), g = el('div', 'opts'), chosen = [], show = () => { line.textContent = chosen.map((b) => b.textContent).join(' ') || '…'; }; if (typeof given[at] === 'string') line.textContent = given[at]; else show();
      line.title = '←'; line.onclick = () => { if (!chosen.length || out.childNodes.length) return; chosen.pop().disabled = false; show(); };
      bank.forEach((w) => { const b = btn(w, () => { b.disabled = true; chosen.push(b); show(); if (chosen.length === words.length) answer(line.textContent, v, out); }, 'opt chip'); g.append(b); }); v.append(el('p', 'meta', t('order')), line, g);
    },
    type(e, v, out) {
      const a = el('textarea', 'try'), info = el('p', 'meta', t('goal', { cpm: e.cpm || 0, acc: e.acc }) + '. ' + t('start')), src = el('pre', 'copy', e.a); let from = 0; a.spellcheck = false; a.style.height = '110px';
      const paint = () => { const s = a.value; src.replaceChildren(...[...e.a].map((c, i) => el('span', i < s.length ? (s[i] === c ? 'good' : 'bad') : i === s.length ? 'cur' : '', c))); };
      a.onpaste = a.ondrop = (x) => x.preventDefault(); a.oninput = () => { if (!from) from = Date.now(); paint(); const sec = (Date.now() - from) / 1000; if (sec > 2) info.textContent = t('typed', GRADE.typing(e, { text: a.value, sec })); if (a.value.length >= e.a.length) end(); };
      const end = () => { if (!from || a.disabled) return; const r = { text: a.value, sec: Math.max(1, Math.round((Date.now() - from) / 100) / 10) }; a.disabled = true; answer(r, v, out); info.textContent = t('typed', GRADE.typing(e, r)) + ' — ' + t('goal', { cpm: e.cpm || 0, acc: e.acc }); (exam ? v : out).append(' ', btn(t('again'), () => { given[at] = null; draw(); }, 'ghost')); };
      const done = btn(t('check'), end, 'ghost try'); paint(); v.append(src, a, info, done); setTimeout(() => a.focus(), 50);
    },
    free(e, v) { const a = el('textarea'); a.style.height = '200px'; a.value = given[at] || ''; a.oninput = () => { given[at] = a.value; save(); }; v.append(el('p', 'meta', t('free')), a); }
  };
  function field(v, out) {
    const f = el('form', 'row'), i = el('input'), b = el('button', 'try', t('check')); i.type = 'text'; i.autocomplete = 'off'; i.spellcheck = false; i.className = 'try'; if (typeof given[at] === 'string') i.value = given[at];
    if (exam) i.oninput = () => { given[at] = i.value; save(); }; f.onsubmit = (x) => { x.preventDefault(); if (i.value.trim() && !i.disabled) { answer(i.value, v, out); if (exam && at + 1 < ex.length) go(at + 1); } }; f.append(i); if (!exam) f.append(b); v.append(f); setTimeout(() => i.focus(), 50);
  }
  function draw() {
    if (onTab) onTab(label()); if (!box) return; if (!ex.length) { box.replaceChildren(el('p', 'meta', t('none'))); return; }
    if (finished) {
      const f = finished, h = el('h2', '', t('done') + (f.percent == null ? '' : ': ' + f.percent + '%')), ok = f.percent >= 60;
      box.replaceChildren(h, el('p', ok ? 'good' : 'bad', f.percent == null ? '' : f.right + ' / ' + f.total + ' — ' + t(ok ? 'pass' : 'fail')), f.cpm != null ? el('p', '', t('typed', f)) : '', el('p', 'ok', t('sent')),
        ...(exam ? [ex.some((e) => e.type === 'free') ? el('p', 'meta', t('free')) : ''] : [btn(t('redo'), () => { given = []; finished = null; at = 0; save(); draw(); }, 'ghost')])); return;
    }
    const e = ex[at], v = el('div', 'exq'), out = el('div', 'verdict'), nav = el('div', 'nav');
    v.append(el('div', 'meta', t('of', { i: at + 1, n: ex.length })), el('h2', '', e.q)); if (e.code) v.append(el('pre', '', e.code)); KIND[e.type](e, v, out); v.append(out);
    if (exam) { const dots = el('div', 'dots'); ex.forEach((_x, i) => dots.append(btn(i + 1, () => go(i), 'dot' + (i === at ? ' cur' : given[i] != null && given[i] !== '' ? ' on' : '')))); nav.append(btn('◀', () => go(Math.max(0, at - 1)), 'ghost'), btn('▶', () => go(Math.min(ex.length - 1, at + 1)), 'ghost'), el('span', 'spacer'), btn(t('end'), handIn)); v.append(dots); }
    else if (at) nav.append(btn('◀', () => go(at - 1), 'ghost')); else nav.append('');
    v.append(nav); box.replaceChildren(v);
  }

  // ── запис на глас: човекът се чува и сравнява, записът отива при преподавателя ──
  let rec = null, audio = null, stopAt = null;
  function recorder(host) {
    const b = btn(t('rec'), toggle, 'ghost'), p = el('audio'), note = el('div', 'meta', t('recHint')); p.controls = true; p.hidden = true; host.replaceChildren(b, p, note);
    async function toggle() {
      if (rec) { rec.stop(); return; } let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { note.textContent = t('noMic'); return; }
      const parts = []; rec = new MediaRecorder(s, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 24000 }); b.textContent = t('stop'); rec.ondataavailable = (x) => parts.push(x.data);
      rec.onstop = () => { clearTimeout(stopAt); s.getTracks().forEach((x) => x.stop()); rec = null; b.textContent = t('rec'); const r = new FileReader(); r.onload = () => { audio = String(r.result).replace(/^data:audio\/webm[^,]*,/, 'data:audio/webm;base64,'); p.src = audio; p.hidden = false; }; r.readAsDataURL(new Blob(parts, { type: 'audio/webm' })); };
      rec.start(); stopAt = setTimeout(() => rec && rec.stop(), 180000);
    }
  }
  window.EX = { load, recorder, t, label, redraw: draw, timeUp: () => { if (exam && ex.length && !finished) finish(); }, audio: () => audio, clear: () => { audio = null; }, hasVoice: (l) => !!voiceOf(l) };
})();
