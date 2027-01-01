#!/usr/bin/env node
// Version: 1.0253
// Снимките към уроците: един пакет за курс, отделно от уроците. Курсистът го тегли веднъж, в началото на курса.
//   node deploy-scripts/lesson-pics.mjs              прави apk/lesson-pics-<курс>.pack и списъка apk/lesson-pics.json
//   node deploy-scripts/lesson-pics.mjs --check      само проверява: всяка снимка от урок да я има, с автор и лиценз
// Снимките са в private/pupikes-lock/lesson-pics/src/<име>.webp, а откъде е всяка (автор, лиценз, адрес) — в lesson-pics/credits.json.
// Пакетът: "PUPICS1\n", дължина на описанието (4 байта), описание JSON { име: [начало, байтове, автор, лиценз] }, после самите файлове.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import os from 'node:os'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), PICS = path.join(CLUB, 'lesson-pics'), APK = path.join(ROOT, 'apk');
const CRS = createRequire(import.meta.url)(path.join(CLUB, 'shared/courses.cjs')), credits = JSON.parse(fs.readFileSync(path.join(PICS, 'credits.json'), 'utf8'));
const idsOf = (o, out = new Set()) => { if (Array.isArray(o)) o.forEach((x) => idsOf(x, out)); else if (o && typeof o === 'object') { if (o.type === 'image') out.add(o.id); else if (o.type === 'pics') o.items.forEach((x) => out.add(x.id)); else Object.values(o).forEach((x) => idsOf(x, out)); } return out; };
// Снимките, събрани от ИИ за още ненаписани уроци: намалени, от архива на D:. Показва ги само „Примерен урок“.
const { notes, picId } = createRequire(import.meta.url)(path.join(CLUB, 'master/notes.cjs')), ARH = path.join(ROOT, 'private/uroci-arhiv'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pics-')), fresh = {};
if (fs.existsSync(path.join(ARH, 'snimki.zip'))) try { execFileSync('C:/Windows/System32/tar.exe', ['-xf', path.join(ARH, 'snimki.zip'), '-C', TMP]); } catch (e) { console.log('! архивът със снимките не се отвори: ' + e.message); }
const drafts = (key) => ((CRS.courseByKey(key) || {}).lessons || []).filter((l) => !l.full && l.id).flatMap((l) => { const n = notes(path.join(ARH, 'sabrani'), key, l.id); return n ? n.photos.flatMap((p) => { const f = path.join(TMP, 'sabrani', key, l.id, p.id + '.webp'), id = picId(l.id, p.id); if (!p.lic || !fs.existsSync(f)) return []; fresh[id] = f; credits[id] = { by: p.by, lic: p.lic }; return [id]; }) : []; });
const list = {}; let bad = 0;
for (const course of CRS.COURSES) {
  const keys = [...new Set(CRS.PERIODS[course].map((p) => CRS.contentKey(course, p)))], ids = [...new Set([...keys.reduce((s, k) => idsOf(CRS.courseByKey(k), s), new Set()), ...keys.flatMap(drafts)])].sort(); if (!ids.length) continue;
  const head = {}, parts = []; let at = 0;
  for (const id of ids) {
    const f = fresh[id] || path.join(PICS, 'src', id + '.webp'), c = credits[id]; if (!fs.existsSync(f) || !c || !c.lic) { bad++; console.log(`✗ ${course}: ${id} — ${!c ? 'няма автор и лиценз' : 'няма файл'}`); continue; }
    const b = fs.readFileSync(f); head[id] = [at, b.length, c.by || '', c.lic]; at += b.length; parts.push(b);
  }
  const h = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32LE(h.length); const all = Buffer.concat([Buffer.from('PUPICS1\n'), n, h, ...parts]), file = `lesson-pics-${course}.pack`;
  list[course] = { file, size: all.length, sha256: crypto.createHash('sha256').update(all).digest('hex'), count: parts.length };
  if (!process.argv.includes('--check')) { fs.mkdirSync(APK, { recursive: true }); fs.writeFileSync(path.join(APK, file), all); }
  console.log(`${course}: ${parts.length} снимки, ${(all.length / 1048576).toFixed(1)} MB`);
}
fs.rmSync(TMP, { recursive: true, force: true });
// Липсваща снимка не спира качването: на мястото ѝ в урока пише, че я няма. Търси ги deploy-scripts/lesson-photos.mjs.
if (process.argv.includes('--check')) process.exit(bad ? 1 : 0);
if (bad) console.log(`! ${bad} снимки още липсват: node deploy-scripts/lesson-photos.mjs`);
fs.writeFileSync(path.join(APK, 'lesson-pics.json'), JSON.stringify(list, null, 1) + '\n');
