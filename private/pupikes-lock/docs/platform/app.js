/* Учебна платформа — работи самостоятелно (отваряне на index.html) или през server.py
   за синхронизиране: ?role=teacher&pin=XXXX (преподавател) или ?role=student (курсист). */
(function () {
  "use strict";
  const S = window.SCHOOL;
  const MATERIAL_MIN = 45, TASK_MIN = 15, EXAM_MIN = 60;
  const params = new URLSearchParams(location.search);
  const role = params.get("role") || "solo";
  const pin = params.get("pin") || "";
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];

  const st = { course: 0, group: 0, lesson: 0, slide: 0, startedAt: null };
  let server = false, following = false, lastTaskJump = null;

  const course = () => S.courses[st.course];
  const group = () => course().groups[st.group];
  const entries = () => group().entries;
  const lessonAt = i => {
    const e = entries()[i];
    if (e.kind === "core") return Object.assign({}, course().lessons[e.i], { homework: e.homework, reviewText: e.reviewText, no: e.no });
    return Object.assign({}, e.lesson, { homework: null, reviewText: null, no: e.no, n: null });
  };
  const lesson = () => lessonAt(st.lesson);
  const dateOf = i => entries()[i];
  const LANG = { english: "en-US", italian: "it-IT", bulgarian: "bg-BG" };
  const LANG_NAME = { english: "английски", italian: "италиански", bulgarian: "български" };
  const kindName = t => ({ practice: "практикум", review: LANG[course().key] ? "преговор и консултация" : "задачи за упражнение" })[t];
  const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fmtD = s => { const d = parseD(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  /* ---------- избор на курс и група ---------- */
  function fillSelectors() {
    $("course").innerHTML = S.courses.map((c, i) => `<option value="${i}">${esc(c.title)}</option>`).join("");
    $("course").value = st.course;
    fillGroups();
  }
  function fillGroups() {
    $("group").innerHTML = course().groups.map((g, i) => `<option value="${i}">${esc(g.name)}</option>`).join("");
    $("group").value = st.group;
  }
  function currentGroupIndex(c) {
    const t = todayStr();
    const i = c.groups.findIndex(g => g.entries[g.entries.length - 1].date >= t);
    return i < 0 ? c.groups.length - 1 : i;
  }

  /* ---------- изгледи ---------- */
  function show(view) {
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + view));
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    if (view === "calendar") renderCalendar();
    if (view === "exams") renderExams();
    if (view === "homework") renderHomework();
    if (view === "lesson") renderLesson();
  }

  function renderCalendar() {
    const c = course(), g = group(), t = todayStr();
    const q = $("search").value.trim().toLowerCase(), onlyExams = $("onlyExams").checked;
    let html = "", month = null;
    g.entries.forEach((d, i) => {
      const l = lessonAt(i);
      if (onlyExams && l.type !== "exam") return;
      if (q && !l.title.toLowerCase().includes(q)) return;
      if (l.month !== month) {
        if (month !== null) html += "</table></div>";
        month = l.month;
        html += `<div class="month"><h2>Месец ${l.month}: ${esc(l.monthTitle)}</h2><table>
          <tr><th>№</th><th>Дата</th><th>Ден</th><th>Час</th><th>Тема</th></tr>`;
      }
      const cls = ["row", l.type === "exam" ? "exam" : "", d.date < t ? "past" : "", d.date === t ? "today" : ""].join(" ");
      html += `<tr class="${cls}" data-i="${i}"><td>${l.no}</td><td>${fmtD(d.date)}</td><td>${d.weekday}</td>
        <td>${c.time[0]}–${c.time[1]}</td><td>${esc(l.title)}
        ${l.type === "exam" ? '<span class="badge b-exam">изпит</span>' : ""}
        ${l.homework ? '<span class="badge b-hw">домашно</span>' : ""}
        ${l.reviewText ? '<span class="badge b-rev">проверка на домашното</span>' : ""}
        ${kindName(l.type) ? `<span class="badge b-comp">${kindName(l.type)}</span>` : ""}</td></tr>`;
    });
    html += month !== null ? "</table></div>" : '<div class="empty">Няма резултати</div>';
    $("calendar").innerHTML = `<p class="meta">Почивни дни: ${S.restDays.join(" и ")}. Занятията са по 1 час: 45 минути материал и 15 минути задача. Понеделник, сряда, четвъртък — нов материал; събота и неделя — практикум и преговор. Изпитите са до 1 час.</p><p class="meta"><strong>Задължително:</strong> инсталиране, настройка и поддръжка на платформа за изкуствен интелект на компютъра на курсиста — без нея част от материала и задачите може да не работят. Инсталиране и настройка: 3 000 сом.</p>` + html;
    $("calendar").querySelectorAll("tr.row").forEach(tr => tr.addEventListener("click", () => openLesson(+tr.dataset.i)));
  }

  function renderExams() {
    const c = course(), g = group(), t = todayStr();
    const items = g.entries.map((d, i) => ({ l: lessonAt(i), d, i })).filter(x => x.l.type === "exam");
    $("exams").innerHTML = `<h2>Изпити — ${esc(c.title)}, ${esc(g.name)}</h2>` + items.map(x => {
      const days = Math.round((parseD(x.d.date) - parseD(t)) / 864e5);
      const when = days > 0 ? `след ${days} дни` : days === 0 ? "днес" : "проведен";
      return `<div class="card"><div class="when">${fmtD(x.d.date)}, ${x.d.weekday}, ${c.time[0]}–${c.time[1]} · ${when}</div>
        <strong>${esc(x.l.title)}</strong> <button data-i="${x.i}">Отвори</button></div>`;
    }).join("");
    $("exams").querySelectorAll("button").forEach(b => b.addEventListener("click", () => openLesson(+b.dataset.i)));
  }

  function renderHomework() {
    const c = course(), g = group();
    const items = g.entries.map((e, i) => ({ e, i })).filter(x => x.e.homework);
    $("homework").innerHTML = `<h2>Домашни — дават се в четвъртък, изпълняват се до понеделник (в събота и неделя има консултация), проверяват се в понеделник</h2>` +
      items.map(x => {
        const check = g.entries.findIndex((e, j) => j > x.i && e.kind === "core");
        const checkTxt = check >= 0 ? `проверка: ${fmtD(g.entries[check].date)}` : "проверка: на следващото занятие";
        return `<div class="card"><div class="when">дадено: ${fmtD(x.e.date)} (занятие ${x.e.no}) · ${checkTxt}</div>${esc(x.e.homework)}</div>`;
      }).join("");
  }

  /* ---------- урок и слайдове ---------- */
  function buildSlides(l, i) {
    const c = course(), d = dateOf(i), slides = [];
    const isExam = l.type === "exam";
    slides.push({ cls: "cover", html: `<div class="meta">${esc(c.title)} · Месец ${l.month}: ${esc(l.monthTitle)}</div>
      <h2>${esc(l.title)}</h2><div class="big">Занятие ${l.no}${l.n ? ` · урок ${l.n}` : ` · ${kindName(l.type)}`} · ${fmtD(d.date)}, ${d.weekday}, ${c.time[0]}–${c.time[1]}</div>
      <p>${isExam ? `Изпит — ${EXAM_MIN} минути` : `${MATERIAL_MIN} минути материал · ${TASK_MIN} минути задача в час`}</p>` });
    if (l.reviewText) slides.push({ cls: "hw", html: `<h2>Проверка на домашното</h2><p>Домашното от четвъртък:</p><p class="big">${esc(l.reviewText)}</p><p>Показваме резултатите — около 5 минути.</p>` });
    l.slides.forEach(s => {
      const en = c.key === "english" || c.key === "italian" ? englishOf(s) : c.key === "bulgarian" ? bulgarianOf(s) : [];
      let h = s.title ? `<h2>${esc(s.title)}</h2>` : "";
      s.blocks.forEach(b => {
        if (b.type === "bullets") h += "<ul>" + b.items.map(x => `<li>${esc(x)}</li>`).join("") + "</ul>";
        if (b.type === "code") h += `<pre>${esc(b.text)}</pre>`;
      });
      slides.push({ cls: isExam ? "exam" : "", html: h, en });
    });
    const homeNote = LANG[c.key] ? `<p>От вкъщи: вместо партньор използвайте „🎤 Слушай и повтори“ — приложението казва репликите на ${LANG_NAME[c.key]}, слуша вашия отговор и проверява произношението.</p>` : "";
    if (l.task) slides.push({ cls: "task", task: true, html: `<h2>Задача в час — ${TASK_MIN} минути</h2><p class="big">${esc(l.task)}</p>${homeNote}` });
    if (l.homework) slides.push({ cls: "hw", html: `<h2>Домашно</h2><p class="big">${esc(l.homework)}</p><p>Срок: понеделник. В събота и неделя — практикум и консултация. Проверка в понеделник.</p>` });
    return slides;
  }

  function renderLesson() {
    const l = lesson(), d = dateOf(st.lesson), c = course();
    const slides = buildSlides(l, st.lesson);
    st.slide = Math.max(0, Math.min(st.slide, slides.length - 1));
    const s = slides[st.slide];
    $("lessonMeta").textContent = `${c.title} · занятие ${l.no} от ${entries().length} · ${fmtD(d.date)}, ${d.weekday}, ${c.time[0]}–${c.time[1]}`;
    $("lessonTitle").textContent = l.title;
    $("slide").className = "slide " + (s.cls || "");
    $("slide").innerHTML = s.html;
    $("slideNo").textContent = `${st.slide + 1} / ${slides.length}`;
    voice.current = s.en || [];
    voice.all = [...new Set(slides.flatMap(x => x.en || []))];
    $("voiceBar").hidden = voice.all.length === 0;
    $("readBtn").textContent = "🔊 Чети на " + (LANG_NAME[c.key] || "глас");
    $("readBtn").disabled = voice.current.length === 0;
    tick();
  }

  function openLesson(i, slide = 0) {
    st.lesson = i; st.slide = slide; st.startedAt = null; lastTaskJump = null;
    show("lesson"); push();
  }

  function moveSlide(delta) {
    const n = buildSlides(lesson(), st.lesson).length;
    st.slide = Math.max(0, Math.min(n - 1, st.slide + delta));
    renderLesson(); push();
  }

  /* ---------- таймер ---------- */
  function phaseInfo() {
    const exam = lesson().type === "exam";
    if (!st.startedAt) return { label: exam ? `Изпит ${EXAM_MIN} мин — не е започнал` : "Не е започнал", left: null };
    const el = (Date.now() - st.startedAt) / 60000;
    if (exam) return el < EXAM_MIN ? { label: "Изпит", left: EXAM_MIN - el, cls: EXAM_MIN - el < 5 ? "warn" : "" } : { label: "Изпитът приключи", left: 0 };
    if (el < MATERIAL_MIN) return { label: "Материал", left: MATERIAL_MIN - el, phase: "material" };
    if (el < MATERIAL_MIN + TASK_MIN) return { label: "Задача в час", left: MATERIAL_MIN + TASK_MIN - el, phase: "task", cls: "task" };
    return { label: "Часът приключи", left: 0 };
  }
  function tick() {
    if (!$("view-lesson").classList.contains("active")) return;
    const p = phaseInfo();
    $("phase").textContent = p.label;
    const t = $("timer");
    t.className = "timer " + (p.cls || "");
    if (p.left === null) t.textContent = "--:--";
    else { const sec = Math.max(0, Math.round(p.left * 60)); t.textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`; }
    if (p.phase === "task" && lastTaskJump !== st.startedAt) {
      lastTaskJump = st.startedAt;
      const idx = buildSlides(lesson(), st.lesson).findIndex(s => s.task);
      if (idx >= 0 && st.slide < idx) { st.slide = idx; renderLesson(); }
    }
  }

  /* ---------- глас: чете на английски и слуша курсиста ---------- */
  const voice = { current: [], all: [], i: 0 };
  const synth = window.speechSynthesis;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function englishOf(slide) {
    const out = [];
    const add = seg => {
      seg = seg.replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*[А-Яа-яЁё][^)]*\)/g, " ")
               .replace(/^[✗✓•\-\d\.\s]+/, "").replace(/^[A-Z][a-z]*:\s+/, "").replace(/\s+/g, " ").trim();
      const lat = (seg.match(/[A-Za-zÀ-ÿ]/g) || []).length, cyr = (seg.match(/[А-Яа-яЁё]/g) || []).length;
      if (lat >= 3 && cyr === 0 && !out.includes(seg)) out.push(seg);
    };
    slide.blocks.forEach(b => {
      const lines = b.type === "code" ? b.text.split("\n") : b.items;
      lines.forEach(line => line.split(/\s{2,}|\s[—→=]\s|\t|\s\/\s|\|/).forEach(add));
    });
    return out;
  }
  function bulgarianOf(slide) {
    const out = [];
    slide.blocks.filter(b => b.type === "code").forEach(b => b.text.split("\n").forEach(line => {
      if (line.includes("✗")) return;
      line.split(/\s{2,}|\s→\s|\t/).forEach(seg => {
        seg = seg.split(/\s[—=]\s/)[0].replace(/\([^)]*\)/g, " ").replace(/^[✓•\-\d\.\s]+/, "")
                 .replace(/^[А-Яа-я ]+:\s+/, m => /^(Име|Тема|Адрес|Телефон)/.test(m) ? m : "").replace(/\s+/g, " ").trim();
        if ((seg.match(/[А-Яа-яЍѝ]/g) || []).length >= 3 && !/[ыэё]/i.test(seg) && !/_{2,}/.test(seg) && !out.includes(seg)) out.push(seg);
      });
    }));
    return out;
  }
  const lang = () => LANG[course().key] || "en-US";
  function enVoice() {
    const vs = synth ? synth.getVoices() : [], l = lang(), p = l.slice(0, 2);
    return vs.find(v => v.lang.replace("_", "-").toLowerCase() === l.toLowerCase()) || vs.find(v => v.lang.toLowerCase().startsWith(p));
  }
  function say(text) {
    if (!synth) { alert("Този браузър не поддържа четене на глас. Използвайте Google Chrome или Microsoft Edge."); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang(); u.rate = +$("rate").value;
    const v = enVoice(); if (v) u.voice = v;
    synth.speak(u);
  }
  function sayAll(list) {
    if (!synth) return say("");
    synth.cancel();
    list.forEach(t => { const u = new SpeechSynthesisUtterance(t); u.lang = lang(); u.rate = +$("rate").value; const v = enVoice(); if (v) u.voice = v; synth.speak(u); });
  }
  const norm = t => t.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9à-ÿ'а-яѝ ]/g, " ").split(/\s+/).filter(Boolean);
  function score(said, target) {
    const s = norm(said), t = norm(target);
    if (!t.length) return 0;
    let hit = 0; const pool = [...s];
    t.forEach(w => { const k = pool.indexOf(w); if (k >= 0) { hit++; pool.splice(k, 1); } });
    return Math.round(100 * hit / t.length);
  }
  function showSay() {
    const t = voice.all[voice.i];
    $("speakCount").textContent = `Изречение ${voice.i + 1} от ${voice.all.length} · Чуйте изречението и го повторете на глас`;
    $("speakText").textContent = t;
    $("speakResult").innerHTML = "";
    say(t);
  }
  function listen() {
    if (!SR) { $("speakResult").innerHTML = '<span class="bad">Разпознаването на говор работи в Google Chrome и Microsoft Edge (нужни са микрофон и интернет).</span>'; return; }
    const target = voice.all[voice.i];
    const r = new SR();
    r.lang = lang(); r.interimResults = false; r.maxAlternatives = 3;
    $("speakResult").textContent = "Слушам… говорете сега.";
    r.onresult = e => {
      const alts = Array.from(e.results[0]).map(a => a.transcript);
      const best = alts.map(a => ({ a, p: score(a, target) })).sort((x, y) => y.p - x.p)[0];
      const ok = best.p >= 80;
      $("speakResult").innerHTML = `Чух: „${esc(best.a)}“<br><span class="${ok ? "good" : "bad"}">Съвпадение ${best.p}% — ${ok ? "Отлично!" : "Чуйте пак и опитайте отново."}</span>`;
    };
    r.onerror = e => { $("speakResult").innerHTML = `<span class="bad">Няма звук или микрофонът не е разрешен (${esc(e.error)}).</span>`; };
    r.start();
  }
  $("readBtn").addEventListener("click", () => sayAll(voice.current));
  $("practiceBtn").addEventListener("click", () => { voice.i = 0; $("speakPanel").hidden = false; showSay(); });
  $("sayBtn").addEventListener("click", () => say(voice.all[voice.i]));
  $("listenBtn").addEventListener("click", listen);
  $("nextSay").addEventListener("click", () => { voice.i = (voice.i + 1) % voice.all.length; showSay(); });
  $("prevSay").addEventListener("click", () => { voice.i = (voice.i - 1 + voice.all.length) % voice.all.length; showSay(); });
  $("closeSay").addEventListener("click", () => { $("speakPanel").hidden = true; if (synth) synth.cancel(); });
  if (synth) synth.onvoiceschanged = () => {};

  /* ---------- днешният урок ---------- */
  function findToday() {
    const t = todayStr();
    const dates = entries();
    let i = dates.findIndex(d => d.date === t);
    if (i < 0) i = dates.findIndex(d => d.date > t);
    return i < 0 ? dates.length - 1 : i;
  }

  /* ---------- синхронизация със сървъра ---------- */
  async function push() {
    if (!server || role !== "teacher") return;
    try {
      await fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, course: course().key, group: st.group, lesson: st.lesson, slide: st.slide, startedAt: st.startedAt }) });
    } catch (e) { /* сървърът не отговаря — продължаваме локално */ }
  }
  async function poll() {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) return;
      const s = await r.json();
      const fresh = s.updated && (Date.now() - s.updated) < 4 * 3600e3;
      following = !!fresh;
      document.body.classList.toggle("follow", following);
      if (!fresh) return autoSchedule();
      const ci = S.courses.findIndex(c => c.key === s.course);
      if (ci < 0) return;
      const changed = ci !== st.course || s.group !== st.group || s.lesson !== st.lesson || s.slide !== st.slide || s.startedAt !== st.startedAt;
      if (changed) {
        st.course = ci; st.group = s.group; st.lesson = s.lesson; st.slide = s.slide; st.startedAt = s.startedAt;
        fillSelectors(); show("lesson");
      }
    } catch (e) { /* няма връзка */ }
  }
  function autoSchedule() {
    // без активен преподавател: в часа на занятието курсистът вижда урока по график
    const now = new Date(), t = todayStr();
    const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    S.courses.forEach((c, ci) => {
      if (hm < c.time[0] || hm >= c.time[1]) return;
      const gi = currentGroupIndex(c);
      const li = c.groups[gi].entries.findIndex(d => d.date === t);
      if (li < 0 || (st.course === ci && st.lesson === li && $("view-lesson").classList.contains("active"))) return;
      const [h, m] = c.time[0].split(":").map(Number);
      st.course = ci; st.group = gi; st.lesson = li; st.slide = 0;
      st.startedAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
      fillSelectors(); show("lesson");
    });
  }

  /* ---------- събития ---------- */
  $("course").addEventListener("change", e => { st.course = +e.target.value; st.group = currentGroupIndex(course()); st.lesson = 0; fillGroups(); show("calendar"); });
  $("group").addEventListener("change", e => { st.group = +e.target.value; show("calendar"); });
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => show(b.dataset.view)));
  $("search").addEventListener("input", renderCalendar);
  $("onlyExams").addEventListener("change", renderCalendar);
  $("printBtn").addEventListener("click", () => window.print());
  $("todayBtn").addEventListener("click", () => openLesson(findToday()));
  $("prevSlide").addEventListener("click", () => moveSlide(-1));
  $("nextSlide").addEventListener("click", () => moveSlide(1));
  $("prevLesson").addEventListener("click", () => st.lesson > 0 && openLesson(st.lesson - 1));
  $("nextLesson").addEventListener("click", () => st.lesson < entries().length - 1 && openLesson(st.lesson + 1));
  $("startBtn").addEventListener("click", () => { st.startedAt = Date.now(); lastTaskJump = null; renderLesson(); push(); });
  $("taskBtn").addEventListener("click", () => { st.startedAt = Date.now() - MATERIAL_MIN * 60000; lastTaskJump = null; renderLesson(); push(); });
  $("resetBtn").addEventListener("click", () => { st.startedAt = null; renderLesson(); push(); });
  $("fsBtn").addEventListener("click", () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  document.addEventListener("keydown", e => {
    if (!$("view-lesson").classList.contains("active") || e.target.tagName === "INPUT" || !$("speakPanel").hidden) return;
    if (following && role === "student") return;
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); moveSlide(1); }
    if (e.key === "ArrowLeft" || e.key === "PageUp") moveSlide(-1);
    if (e.key === "f" || e.key === "F") $("fsBtn").click();
  });

  /* ---------- старт ---------- */
  async function init() {
    st.group = currentGroupIndex(course());
    fillSelectors();
    if (role === "student") document.body.classList.add("student");
    try { server = (await fetch("/api/state", { cache: "no-store" })).ok; } catch (e) { server = false; }
    const modes = { teacher: "Преподавател", student: "Курсист", solo: "Самостоятелен режим" };
    $("mode").textContent = modes[role] + (server ? " · свързан със сървъра" : " · без сървър");
    show("calendar");
    setInterval(tick, 1000);
    if (server && role === "student") { poll(); setInterval(poll, 2000); }
  }
  init();
})();
