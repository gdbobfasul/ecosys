// Version: 1.0252
// Връзка с Pupikes-Install-n-Learn на същия компютър: обученията се водят там, а клубът само чете кой е платил,
// за да не заключва офис машината по време на неговия курс. Файлът на Pupikes-Install-n-Learn не се променя.
'use strict';
const fs = require('fs');

function mapEnrollments(learn, computers, now) {
  return (learn.enrollments || []).filter((e) => e.endTs == null || e.endTs >= now).map((e) => {
    const c = e.code && computers[e.code];
    return Object.assign({}, e, { slot: c && c.kind === 'office' ? c.slot : null });
  });
}

function link(server, file) {
  let mtime = 0, learn = null;
  return function sync() {
    try { const m = fs.statSync(file).mtimeMs; if (m !== mtime) { learn = JSON.parse(fs.readFileSync(file, 'utf8')); mtime = m; } } catch { return false; }
    if (!learn) return false;
    const S = server.store, next = mapEnrollments(learn, S.computers, Date.now());
    if (JSON.stringify(next) === JSON.stringify(S.enrollments)) return false;
    if (!S.enrollmentsBeforeLearn) S.enrollmentsBeforeLearn = S.enrollments;   // старите записи на клуба остават във файла
    const gone = S.enrollments.filter((e) => !next.some((n) => n.id === e.id && n.code === e.code));
    S.enrollments = next;
    for (const e of gone) if (e.code) server._send(e.code, { type: 'enroll-remove', id: e.id });
    for (const e of next) if (e.code) server._send(e.code, { type: 'enroll', enrollment: e });
    server.saveStore(); server.onChange('list');
    return true;
  };
}
module.exports = { link, mapEnrollments };
