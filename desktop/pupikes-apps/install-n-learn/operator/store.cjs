// Version: 1.0252
// Данните на преподавателя: learn.json. При първото пускане копира обученията от Pupikes-Club-Manager
// (курсисти, отговори, платени обучения, цени, график); файлът на клуба само се чете.
'use strict';
const fs = require('fs');
const path = require('path');

const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function fromClub(club) {
  const pick = {};
  for (const k of ['computers', 'nextSeq', 'enrollments', 'enrollSeq', 'answers', 'answerSeq', 'schedule', 'holidays', 'pricelist']) if (club[k] != null) pick[k] = JSON.parse(JSON.stringify(club[k]));
  const placed = club.computers && club.computers.ADMIN;                     // клубът вече сам води своите обучения и пари
  if (placed) {
    for (const k in pick.computers) if (pick.computers[k].virtual || pick.computers[k].admin) delete pick.computers[k];
    pick.enrollments = (pick.enrollments || []).filter((e) => e.id < 1000000); pick.enrollSeq = Math.max(0, ...pick.enrollments.map((e) => e.id)); return pick;
  }
  pick.ledger = (club.ledger || []).filter((x) => String(x.item).startsWith('training:')).map((x) => Object.assign({}, x));
  return pick;
}
function load(file, clubFile) {
  const own = read(file);
  if (own) return own;
  // повреден файл: пазим го настрана, вместо да започнем на чисто върху него
  if (fs.existsSync(file)) fs.renameSync(file, file + '.broken-' + Date.now());
  const back = read(file + '.bak'); if (back) return back;
  const club = read(clubFile);
  return club ? fromClub(club) : {};
}
function save(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(store, null, 2));
  try { if (read(file)) fs.copyFileSync(file, file + '.bak'); } catch {}
  fs.renameSync(file + '.tmp', file);
}
module.exports = { read, load, save, fromClub };
