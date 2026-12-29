// Version: 1.0252
// Логиката на курсиста без прозорци (тества се с node): кой урок е днес във всеки негов курс.
// В клуба урокът се отваря сам в часа на курса. Вкъщи програмата пита и човекът започва, когато му е удобно същия ден;
// пропуснат ден не се връща: на следващия учебен ден е следващият урок.
'use strict';
const CRS = require('../engine/shared/courses.cjs');

// „192.168.1.5", „192.168.1.5:7713", „ws://…" или „wss://…" → адрес за връзка; иначе null
function toUrl(text) {
  const s = String(text || '').trim();
  if (/^wss?:\/\//i.test(s)) { try { return new URL(s).href; } catch { return null; } }
  const m = /^([a-z0-9][a-z0-9.-]*)(?::(\d{1,5}))?$/i.exec(s);
  return m ? 'ws://' + m[1] + ':' + (m[2] || 7713) + '/' : null;
}

const BACK = 4;      // толкова учебни дни назад се отварят старите уроци, за четене; по-старите не: материалът се учи, не се прелиства
class Lessons {
  constructor(saved, started) { this.courses = saved || {}; this.started = started || {}; this.asked = {}; }   // started: {id: ден} — запазва се
  reset() { this.courses = {}; }
  set(m) { if (m && m.enrollment && m.course && m.group) this.courses[m.enrollment.id] = { course: m.course, group: m.group, active: !!m.active, lang: m.lang || 'bg', waiting: m.waiting || null, unpaid: !!m.unpaid, enrollment: m.enrollment }; }
  remove(id) { delete this.courses[id]; }

  _today(cd, now) {
    const dk = CRS.dateKey(new Date(now));
    const l = cd.active && CRS.paidThrough(cd.enrollment, dk) ? CRS.lessonOn({ entries: cd.group.entries, lessons: cd.course.lessons }, dk) : null;
    if (!l) return null;
    const club = cd.enrollment.place === 'club', at = (h) => new Date(dk + 'T' + h + ':00').getTime();
    return { ...l, club, open: !club || (now >= at(cd.group.from) && now < at(cd.group.to)) };
  }
  _payload(cd, l) {
    return { lang: cd.lang, course: cd.course.key, courseTitle: cd.course.title, groupStart: cd.group.start, date: l.date, no: l.no, kind: l.lesson.type === 'exam' ? 'exam' : l.kind, lesson: l.lesson, homework: l.homework };
  }
  // Последните 4 учебни дни, най-новият пръв; и пропуснатите. Отварят се само докато е отворен и днешният урок. В деня на изпит няма, а самите изпити не се отварят пак.
  _back(cd, l) {
    if (!l || !l.open || l.lesson.type === 'exam') return [];
    return cd.group.entries.filter((e) => e.date < l.date).slice(-BACK).reverse().map((e) => CRS.lessonOn({ entries: [e], lessons: cd.course.lessons }, e.date)).filter((x) => x.lesson && x.lesson.type !== 'exam');
  }
  // Отваря днешния урок (или null, ако днес няма или в клуба още не е часът). date: един от предишните 4 дни, само за четене.
  open(id, now, date) {
    const cd = this.courses[id], l = cd && this._today(cd, now); if (!l || !l.open) return null;
    const back = this._back(cd, l), old = date && date !== l.date ? back.find((x) => x.date === date) : null; if (date && date !== l.date && !old) return null;
    if (!old) this.started[id] = l.date;
    return { id: Number(id), ...this._payload(cd, old || l), past: !!old, today: { date: l.date, no: l.no }, back: back.map((x) => ({ date: x.date, no: x.no, title: x.lesson.title })) };
  }
  // Клуб: урокът, чийто час е сега (веднъж).
  due(now) {
    for (const id in this.courses) { const l = this._today(this.courses[id], now); if (l && l.club && l.open && this.started[id] !== l.date) return this.open(id, now); }
    return null;
  }
  // Вкъщи: днешен урок, за който още не сме питали → {id, title, no}
  ask(now) {
    for (const id in this.courses) {
      const cd = this.courses[id], l = this._today(cd, now); if (!l || l.club || this.started[id] === l.date || this.asked[id] === l.date) continue;
      this.asked[id] = l.date; return { id, title: cd.course.title, no: l.no, lesson: l.lesson.title };
    }
    return null;
  }
  // Списъкът за прозореца: какво е състоянието на всеки курс днес.
  list(now) {
    const dk = CRS.dateKey(new Date(now));
    return Object.entries(this.courses).map(([id, cd]) => {
      const l = this._today(cd, now), e = cd.group.entries, next = (e.find((x) => x.date > dk) || {}).date || null, last = e.length ? e[e.length - 1].date : null;
      const state = cd.unpaid ? 'unpaid' : !cd.active ? 'waiting' : l ? (l.open ? (this.started[id] === dk ? 'again' : 'today') : 'hour') : cd.group.start > dk ? 'soon' : last && last < dk ? 'done' : 'rest';
      return { id, key: cd.course.key, title: cd.course.title, club: cd.enrollment.place === 'club', seat: cd.enrollment.slot, from: cd.group.from, to: cd.group.to, start: cd.group.start, state, next, waiting: cd.waiting, no: l ? l.no : null, total: e.length, lesson: l ? l.lesson.title : null, back: this._back(cd, l).map((x) => ({ date: x.date, no: x.no, title: x.lesson.title })) };
    });
  }
}
module.exports = { Lessons, toUrl };
