// Version: 1.0252
/* Курсове: дати от всяко начало, записване, места в залата, вход с парола. Пусни: node test/courses-training.test.cjs */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const M = require('../shared/model.cjs');
const C = require('../shared/courses.cjs');
const T = require('../shared/trainings.cjs');
const LOGIN = require('../shared/login.cjs');
const { mapEnrollments } = require('../master/learn-link.cjs');
LOGIN.makeKey = ((real) => { const seen = {}; return (p, s) => (seen[p + s] = seen[p + s] || real(p, s)); })(LOGIN.makeKey);   // scrypt е нарочно бавен

let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + e.message); } }
const NOW = new Date(2027, 1, 1, 12).getTime(), at = (dk, h = 12, m = 0) => new Date(dk + 'T' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00').getTime();
let n = 0;
const enroll = (s, o, env) => { n++; return T.enroll(s, { name: 'К' + n, user: 'u' + n, pass: 'тайна-' + n, course: 'english', period: 'm3', place: 'home', ...o }, { now: NOW, ...env }); };
const many = (s, k, o, env) => { let r; for (let i = 0; i < k; i++) { r = enroll(s, i && o && o.pass ? { ...o, pass: '' } : o, env); if (!r.ok) throw new Error(r.error); } return r; };

console.log('\n== Дати ==');
test('календарът съвпада с този на учебната платформа (build.py) за всички курсове и начала', () => {
  const f = path.join(__dirname, '../docs/platform/data/courses.json'); if (!fs.existsSync(f)) { console.log('    (няма data/ — пусни build.py)'); return; }
  const P = { typing_bg: ['typing_bg', 'm1'], typing_en: ['typing_en', 'm1'], programming: ['programming', 'y2'], programming_m3: ['programming', 'm3'], programming_m6: ['programming', 'm6'], typing: ['typing', 'm1'], ai: ['ai', 'm1'] };
  let days = 0;
  for (const c of JSON.parse(fs.readFileSync(f, 'utf8')).courses) for (const g of c.groups) {
    const cal = C.calendar(...(P[c.key] || [c.key, 'y1']), g.start); assert.strictEqual(cal.entries.length, g.entries.length, c.key + ' ' + g.start);
    g.entries.forEach((e, i) => {
      const x = cal.entries[i]; days++;
      assert.deepStrictEqual([x.date, x.kind, x.no, x.homework, x.reviewText], [e.date, e.kind, e.no, e.homework, e.reviewText], c.key + ' ' + e.date);
      // екраните на уикенда идват от уроците, а пълните уроци (lessons-full) ги няма в build.py: сравнява се всичко друго
      if (e.kind === 'weekend') { const { full, ...w } = x.lesson; assert.deepStrictEqual({ ...w, slides: 0, ...(full && { task: 0 }) }, { ...e.lesson, slides: 0, ...(full && { task: 0 }) }, c.key + ' ' + e.date); }
    });
  }
  assert(days > 5000);
});
test('примерът: курс от 18-о и курс от 20-о → в един и същи ден различни уроци', () => {
  const a = C.calendar('english', 'm3', '2027-01-18'), b = C.calendar('english', 'm3', '2027-01-20'), no = (c, d) => C.lessonOn(c, d).no;
  assert.deepStrictEqual([no(a, '2027-01-18'), no(a, '2027-01-24'), no(b, '2027-01-20'), no(b, '2027-01-24')], [1, 5, 1, 4]);
  assert.notStrictEqual(C.lessonOn(a, '2027-01-25').lesson.title, C.lessonOn(b, '2027-01-25').lesson.title);
});
test('почивен ден и празник нямат урок; празникът отлага, не прескача', () => {
  const c = C.calendar('english', 'm3', '2027-03-01'); assert.strictEqual(C.lessonOn(c, '2027-03-02'), null); assert.strictEqual(C.lessonOn(c, '2027-03-08'), null);
  const core = c.entries.filter(e => e.kind === 'core').map(e => e.i); assert.deepStrictEqual(core, core.map((_, i) => i));
});
test('всяко начало през годината дава пълен курс с нарастващи дати', () => {
  for (let i = 0; i < 366; i++) { const s = C.addDays('2027-01-01', i), c = C.calendar('italian', 'm3', s); assert.strictEqual(c.entries.filter(e => e.kind === 'core').length, 39, s); assert(c.dates.every((d, k) => d >= s && (!k || d > c.dates[k - 1])), s); }
});
test('съдържание: 3 и 6 месеца завършват с изпит; програмирането има отделни програми', () => {
  for (const [c, p, len] of [['english', 'm3', 39], ['english', 'm6', 78], ['italian', 'm3', 39], ['italian', 'm6', 78], ['italian', 'y1', 156], ['bulgarian', 'm3', 39], ['bulgarian', 'm6', 78], ['programming', 'm3', 39], ['programming', 'm6', 78], ['programming', 'y2', 312], ['typing', 'm1', 20], ['typing_bg', 'm1', 20], ['typing_en', 'm1', 20], ['ai', 'm1', 21]]) {
    const k = C.calendar(c, p, '2027-01-13').lessons; assert.strictEqual(k.length, len, c + p); assert(k.every(l => l.slides.length && (l.task || l.type === 'exam')), c + p); if (!/^typing/.test(c) && c !== 'ai') assert.strictEqual(k[len - 1].type, 'exam', c + p);
  }
  const t = (p) => C.calendar('programming', p, '2027-01-13').lessons.map(l => l.title).join('|');
  assert(/Паскал/.test(t('m3')) && /PHP/.test(t('m3')) && /логика/i.test(t('m3')) && /Node\.js/.test(t('m6')) && /JavaScript/.test(t('m6')) && /PHP/.test(t('m6')));
  for (const w of [/PHP/, /JavaScript/, /Java:/, /Node\.js/, /Kotlin/, /Езиков модел/, /Класове и обекти/]) assert(w.test(t('y2')), String(w));
});

console.log('\n== Правила ==');
test('3 и 6 месеца — само вкъщи; машинопис — само в клуба; други срокове няма', () => {
  const s = {}; assert.strictEqual(enroll(s, { place: 'club' }).error, 'no-place'); assert.strictEqual(enroll(s, { course: 'typing', period: 'm1' }).error, 'no-place');
  for (const [course, period] of [['english', 'm1'], ['english', 'y2'], ['programming', 'y1'], ['ai', 'm3'], ['x', 'm3']]) assert.strictEqual(enroll(s, { course, period }).error, 'bad-enrollment', course + period);
  assert.strictEqual(s.enrollments.length, 0); assert.strictEqual(s.ledger.length, 0);
});
test('кратък курс тръгва на другия ден след петия човек; шестият е в нов курс', () => {
  const s = {}; let r = many(s, 4); assert.strictEqual(r.group.go, false); assert.strictEqual(r.enrollment.groupStart, null);
  r = many(s, 1); assert.strictEqual(r.group.go, true); assert.strictEqual(r.group.start, '2027-02-02'); assert(s.enrollments.every(e => e.go && e.endTs > NOW));
  assert.notStrictEqual(many(s, 1).group.id, r.group.id); assert.strictEqual(T.groups(s, at('2027-02-07')).find(g => g.id === r.group.id).lesson, 4);
});
test('годишен курс: само на 13-о, 6 души; ако не се съберат — следващото 13-о', () => {
  const s = {}, y = { period: 'y1' }; assert.strictEqual(enroll(s, { ...y, start: '2027-04-14' }).error, 'only-13'); assert.strictEqual(enroll(s, { ...y, start: '2027-01-13' }).error, 'only-13');
  const r = many(s, 5, y); assert.strictEqual(r.group.start, '2027-04-13'); assert.strictEqual(r.group.go, false);
  T.tick(s, at('2027-04-14')); assert.strictEqual(r.group.start, '2027-07-13'); many(s, 1, { ...y, start: '2027-07-13' }); assert.strictEqual(r.group.go, true);
  assert.strictEqual(T.setGroup(s, { id: r.group.id, start: '2027-08-01' }, { now: NOW }).error, 'only-13');
});
test('операторът може да започне с по-малко хора; отказал се човек не спира тръгнал курс', () => {
  const s = {}, r = many(s, 2); assert(T.setGroup(s, { id: r.group.id, go: true, start: '2027-02-10' }, { now: NOW }).ok); assert.strictEqual(r.enrollment.groupStart, '2027-02-10');
  T.remove(s, r.enrollment.id); assert.strictEqual(T.groups(s, at('2027-02-15')).length, 1); assert(T.groups(s, at('2027-02-15'))[0].lesson > 1);
  assert.strictEqual(T.setGroup(s, { id: r.group.id, start: '2027-03-01' }, { now: at('2027-02-15') }).error, 'started');
});
test('цени от ценоразписа; 3000 само за ИИ вкъщи', () => {
  const s = {}; const sum = (o) => { const b = M.report(s).total; const r = enroll(s, o); assert(r.ok, r.error); return M.report(s).total - b; };
  assert.deepStrictEqual([sum({}), sum({ period: 'm6' }), sum({ period: 'y1' }), sum({ period: 'y1', place: 'club' }), sum({ course: 'italian' }), sum({ course: 'bulgarian', period: 'y1' }), sum({ course: 'programming', period: 'y2', place: 'club', from: '19:00' })], [12400, 20000, 40100, 70000, 25500, 170000, 182350]);
  assert.deepStrictEqual([sum({ course: 'ai', period: 'm1', aiSetup: true }), sum({ course: 'ai', period: 'm1' }), sum({ aiSetup: true }), sum({ course: 'typing', period: 'm1', place: 'club' })], [11400, 8400, 12400, 10000]);
});

console.log('\n== Залата ==');
const Y = { period: 'y1', place: 'club' };
test('шестима заемат шестте компютъра; в друг час местата са свободни', () => {
  const s = {}; many(s, 6, Y); assert.deepStrictEqual(s.enrollments.map(e => e.slot).sort(), [2, 3, 4, 5, 6, 7]);
  assert.strictEqual(enroll(s, Y).error, 'no-computer'); assert.strictEqual(enroll(s, { ...Y, course: 'italian', from: '18:00' }).error, 'hour-taken');
  assert(enroll(s, { ...Y, course: 'italian' }).ok); assert(enroll(s, { period: 'y1' }).ok, 'вкъщи винаги може');
});
test('часовете на курсовете в клуба не се припокриват', () => {
  const s = {}; many(s, 3, Y); const it = { ...Y, course: 'italian' }; assert.strictEqual(enroll(s, { ...it, from: '18:00' }).error, 'hour-taken'); assert(enroll(s, { ...it, from: '17:00' }).ok);
  for (const g of s.groups) assert(T.setGroup(s, { id: g.id, go: true }, { now: NOW }).ok);
  const ai = { course: 'ai', period: 'm1', place: 'club' }, spring = { now: at('2027-04-20') };
  assert.strictEqual(enroll(s, { ...ai, from: '18:00' }, spring).error, 'hour-taken'); assert(enroll(s, { ...ai, from: '20:00' }, spring).ok);
  assert.strictEqual(T.setGroup(s, { id: s.groups.find(g => g.course === 'ai').id, from: '18:00' }, spring).error, 'hour-taken');
});
test('курс не взема компютър, който клиент вече е платил за същия час', () => {
  const s = {}, booked = [{ slot: 2, fromTs: at('2027-04-14', 17), hours: 2 }]; assert.strictEqual(enroll(s, Y, { booked }).enrollment.slot, 3);
  assert.strictEqual(enroll({}, Y, { booked: [{ slot: 2, fromTs: at('2027-04-13', 18), hours: 1 }] }).enrollment.slot, 2, 'вторник не е учебен ден');
});
test('клубът: не продава и не заключва компютъра в часа на курса', () => {
  const s = {}; many(s, 6, Y); const club = M.ensureStore({}); M.registerComputer(club, { code: 'K3' }); M.assignComputer(club, 'K3', 'office', 3);
  club.enrollments = JSON.parse(JSON.stringify(mapEnrollments(s, club.computers, NOW))); assert.strictEqual(club.enrollments.filter(e => e.slot === 3).length, 1);
  const lock = (t) => M.shouldLock(club.computers.K3, M.lockContext(club, club.computers.K3, t)), q = (h) => M.quoteRoom(club, { room: 'hall', slot: 3, name: 'Б', fromTs: at('2027-04-15', h), hours: 2 }, at('2027-04-12'));
  assert.strictEqual(lock(at('2027-04-15', 18, 30)), false); assert.strictEqual(lock(at('2027-04-15', 19, 0)), true); assert.strictEqual(lock(at('2027-04-16', 18, 30)), true);
  assert.strictEqual(q(17).error, 'busy'); assert(q(19).ok);
});
test('машинопис вкъщи няма: нито при записване, нито с преместване', () => {
  const s = {}; assert.strictEqual(enroll(s, { course: 'typing', period: 'm1' }).error, 'no-place'); assert(enroll(s, { course: 'typing', period: 'm1', place: 'club' }).ok);
  const e = s.enrollments[0]; assert.strictEqual(T.toHome(s, e.id).error, 'no-place'); assert.strictEqual(e.place, 'club');
});
test('смяна на мястото: заетото не се дава; към вкъщи освобождава', () => {
  const s = {}; many(s, 2, Y); const [a, b] = s.enrollments; assert.strictEqual(T.setSeat(s, a.id, 3, { now: NOW }).error, 'no-computer'); assert(T.setSeat(s, a.id, 6, { now: NOW }).ok);
  const was = M.report(s).total; assert(T.toHome(s, b.id).ok); assert.strictEqual(M.report(s).total, was); assert(T.setSeat(s, a.id, 3, { now: NOW }).ok);
  assert.strictEqual(T.setSeat(s, a.id, 1, { now: NOW, seats: [2, 3, 4] }).error, 'no-computer', '№1 е на администратора');
});

console.log('\n== Вход ==');
test('кирилица и знаци; грешна парола; паролата не се пази', () => {
  const s = {}; assert(enroll(s, { user: ' Пешо564 ', pass: 'яа54о34$–/' }).ok); const st = s.students, salt = LOGIN.saltOf(st, 'пешо564', 'x');
  assert(LOGIN.check(st, 'ПЕШО564', 'n1', LOGIN.proof(LOGIN.makeKey('яа54о34$–/', salt), 'n1'))); assert(!LOGIN.check(st, 'пешо564', 'n1', LOGIN.proof(LOGIN.makeKey('друга', salt), 'n1'))); assert(!LOGIN.check(st, 'пешо564', 'n2', LOGIN.proof(LOGIN.makeKey('яа54о34$–/', salt), 'n1')));
  assert(!JSON.stringify(s).includes('яа54')); assert.strictEqual(LOGIN.find(st, 'constructor'), null); assert.strictEqual(LOGIN.saltOf(st, 'няма', 'x'), LOGIN.saltOf(st, 'няма', 'x'));
  assert.strictEqual(enroll(s, { user: 'пешо564', pass: 'друга-парола' }).error, 'user-taken'); assert(enroll(s, { user: 'пешо564', pass: '', course: 'italian' }).ok); assert.strictEqual(enroll(s, { user: 'нов', pass: '123' }).error, 'bad-login');
});

console.log('\n== 100 курса наведнъж ==');
test('100 курса с различни начала: всеки показва своя урок по своята дата', () => {
  const s = {}, kinds = [['english', 'm3'], ['italian', 'm6'], ['bulgarian', 'm3'], ['programming', 'm3'], ['programming', 'm6']], start = at('2027-02-01');
  for (let i = 0; i < 100; i++) many(s, 5, { course: kinds[i % 5][0], period: kinds[i % 5][1], user: 'общ', pass: i ? '' : 'тайна-общ' }, { now: start + Math.floor(i / 5) * 24 * M.HOUR_MS });
  assert.strictEqual(s.groups.length, 100); const dk = '2027-03-10', list = T.groups(s, at(dk)), t0 = Date.now(); assert.deepStrictEqual(list.filter(g => !g.go || !g.today), []);
  for (const g of list) {
    let k = 0; for (let d = g.start; d <= dk; d = C.addDays(d, 1)) if (![2, 5].includes(new Date(d + 'T12:00:00').getDay()) && !C.loadBundled().holidays.includes(d.slice(5))) k++;
    const cal = C.calendar(g.course, g.period, g.start), l = C.lessonOn(cal, dk), firstWeekend = [0, 5, 6].includes(new Date(g.start + 'T12:00:00').getDay());
    if (!firstWeekend) assert.strictEqual(l.no, k, g.course + ' ' + g.start); assert.strictEqual(l.no, g.lesson);
    const e = s.enrollments.find(x => x.group === g.id), m = T.courseData(s, e); assert.strictEqual(m.group.entries.find(x => x.date === dk).no, l.no);
  }
  assert.deepStrictEqual([...new Set(list.map(g => g.lesson))].sort((a, b) => a - b), [11, 14, 15, 16, 19, 20, 21, 24, 25]);   // начало пт/сб/нд/пн = първи урок в понеделник assert(Date.now() - t0 < 3000, 'бързо');
});
test('стар запис без курс се вписва в курс и пази датата си', () => {
  const s = { enrollments: [{ id: 5, name: 'Стар', course: 'english', period: 'm3', groupStart: '2027-01-13', slot: 2, code: 'PK-1' }] }; T.tick(s, NOW);
  assert.strictEqual(s.enrollments[0].place, 'club'); assert.strictEqual(s.groups[0].start, '2027-01-13'); assert(T.courseData(s, s.enrollments[0]).active);
});
test('записване на отговор', () => { const s = M.ensureStore({}), a = M.recordAnswer(s, { code: 'PK-1', name: 'Ива', course: 'english', lessonNo: 1, text: 'моят отговор' }); assert(a.id > 0 && a.name === 'Ива'); });

console.log(`\n== Общо: ${passed} успешни, ${failed} провалени ==`);
process.exit(failed ? 1 : 0);
