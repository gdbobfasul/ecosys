// Version: 1.0252
// Логиката на курсиста без прозорци (тества се с node): кой урок е сега, от всичките му курсове.
'use strict';
const SCH = require('../engine/shared/schedule.cjs');
const CRS = require('../engine/shared/courses.cjs');

// „192.168.1.5", „192.168.1.5:7713", „ws://…" или „wss://…" → адрес за връзка; иначе null
function toUrl(text) {
  const s = String(text || '').trim();
  if (/^wss?:\/\//i.test(s)) { try { return new URL(s).href; } catch { return null; } }
  const m = /^([a-z0-9][a-z0-9.-]*)(?::(\d{1,5}))?$/i.exec(s);
  return m ? 'ws://' + m[1] + ':' + (m[2] || 7713) + '/' : null;
}

class Lessons {
  constructor(saved) { this.courses = saved || {}; this.shown = {}; }
  reset() { this.courses = {}; }
  set(m) { if (m && m.enrollment && m.course && m.group) this.courses[m.enrollment.id] = { course: m.course, group: m.group, active: !!m.active, enrollment: m.enrollment }; }
  remove(id) { delete this.courses[id]; }
  // Урокът за момента (веднъж на урок и ден) или null: групата е активна (≥6), учебен час е и периодът е платен.
  due(now) {
    const dk = CRS.dateKey(new Date(now));
    for (const cd of Object.values(this.courses)) {
      if (!cd.active) continue;
      const blk = SCH.blockAt(SCH.DEFAULT_SCHEDULE, now, new Set());
      if (!blk || blk.course !== cd.course.key || !CRS.paidThrough(cd.enrollment, dk)) continue;
      const lf = CRS.lessonForGroup(cd.course, cd.group, dk);
      const key = lf && cd.enrollment.id + '#' + dk + '#' + lf.no;
      if (!lf || this.shown[key]) continue;
      this.shown[key] = true;
      return { course: cd.course.key, courseTitle: cd.course.title, time: cd.course.time, groupStart: cd.enrollment.groupStart, date: lf.date, no: lf.no, kind: lf.kind, lesson: lf.lesson, homework: lf.homework };
    }
    return null;
  }
}
module.exports = { Lessons, toUrl };
