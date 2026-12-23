/* Pupikes-Club-Manager — КЛИЕНТСКА чиста логика (без Electron). Държи локалния изглед на агента
 * (тип/слот, резервации и задачи от сървъра, своята сесия) и решава: да заключи ли СЕГА (§3)
 * и има ли предупреждение за резервация (≥4ч). Electron main.cjs ползва това; тества се headless. */
'use strict';
const M = require('../shared/model.cjs');

class AgentLogic {
  constructor(code) {
    this.code = code;
    this.store = M.ensureStore({});
    this.self = M.registerComputer(this.store, { code });
    this.session = { status: 'waiting', remainingSec: 0 };
  }
  setAssign(kind, slot) { M.assignComputer(this.store, this.code, kind, slot); this.self = this.store.computers[this.code]; }
  setSession(s) { if (s) this.session = { status: s.status, remainingSec: s.remainingSec }; }
  upsertReservation(r) { if (!r) return; this.store.reservations = this.store.reservations.filter(x => x.id !== r.id); this.store.reservations.push(r); }
  upsertTask(t) { if (!t) return; this.store.tasks = this.store.tasks.filter(x => x.id !== t.id); this.store.tasks.push(t); }
  setTaskStatus(id, status) { M.setTaskStatus(this.store, id, status); }
  upsertEnrollment(e) { if (!e) return; this.store.enrollments = this.store.enrollments.filter(x => x.id !== e.id); this.store.enrollments.push(e); }
  removeEnrollment(id) { this.store.enrollments = this.store.enrollments.filter(x => x.id !== Number(id)); }
  // Курс-данни за авто-презентацията (качени от сървъра): {course, group, active, enrollment}.
  setCourseData(m) { if (!m || !m.course || !m.group) return; this.courseData = { course: m.course, group: m.group, active: !!m.active, enrollment: m.enrollment || null }; }
  clearCourseData(enrollmentId) { if (this.courseData && this.courseData.enrollment && this.courseData.enrollment.id === Number(enrollmentId)) this.courseData = null; }

  // Контекст и решение за заключване (§3 + Р5). prepaidActive = активна платена сесия.
  ctx(now) { return M.lockContext(this.store, this.self, now || Date.now(), { prepaidActive: this.session.status === 'active' }); }
  shouldLock(now) { now = now || Date.now(); return M.shouldLock(this.self, this.ctx(now)); }

  // Предупреждение за предстояща поименна резервация (само офис).
  reservationWarning(now) {
    if (!this.self || this.self.kind !== 'office') return null;
    return M.reservationWarning(this.store, this.self.slot, now || Date.now());
  }
}

module.exports = { AgentLogic };
