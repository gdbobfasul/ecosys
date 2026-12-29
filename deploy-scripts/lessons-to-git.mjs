#!/usr/bin/env node
// Version: 1.0253
// Подготвя уроците и снимките за git. Оригиналите (и папката, в която ИИ сваля) само се четат.
//   node deploy-scripts/lessons-to-git.mjs [X:\II-temp]
// Готовите уроци са текст и влизат в git направо от private/pupikes-lock/shared/lessons-full.
// Събраното от ИИ → private/uroci-arhiv/sabrani/<курс>/<урок>/ (само текстът). Снимките → намалени, всички в private/uroci-arhiv/snimki.zip.
// Снимките се обработват в отделна папка (private/uroci-arhiv/.obrabotka), която накрая се маха.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const sharp = createRequire(import.meta.url)('sharp'), ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TO = path.join(ROOT, 'private/uroci-arhiv'), WORK = path.join(TO, '.obrabotka'), FROM = process.argv[2], PICS = path.join(ROOT, 'private/pupikes-lock/lesson-pics/src');
const dirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name) : []), jobs = [];
if (FROM && !fs.existsSync(FROM)) { console.log('✗ няма я папката ' + FROM); process.exit(1); }
fs.rmSync(WORK, { recursive: true, force: true }); fs.mkdirSync(WORK, { recursive: true }); let texts = 0, was = 0, now = 0, bad = 0;
for (const f of fs.readdirSync(PICS).filter((x) => x.endsWith('.webp'))) jobs.push([path.join(PICS, f), path.join(WORK, 'uroci', f)]);
for (const c of FROM ? dirs(FROM) : []) for (const l of dirs(path.join(FROM, c))) {
  const d = path.join(FROM, c, l), to = path.join(TO, 'sabrani', c, l); if (!/^[a-z0-9_]+$/.test(c) || !fs.existsSync(path.join(d, 'danni.json'))) continue;   // без danni.json урокът още се събира
  fs.mkdirSync(to, { recursive: true }); for (const f of ['zapiski.md', 'iztochnici.txt', 'danni.json']) fs.copyFileSync(path.join(d, f), path.join(to, f)); texts++;
  for (const p of JSON.parse(fs.readFileSync(path.join(d, 'danni.json'), 'utf8')).photos) jobs.push([path.join(d, 'snimki', p.id + '.webp'), path.join(WORK, 'sabrani', c, l, p.id + '.webp')]);
}
const all = jobs.length; await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) { const [a, b] = jobs.shift(); try { fs.mkdirSync(path.dirname(b), { recursive: true }); await sharp(fs.readFileSync(a)).resize(480, 360, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 50 }).toFile(b); was += fs.statSync(a).size; now += fs.statSync(b).size; } catch (e) { bad++; console.log('! ' + a + ': ' + e.message); } } }));
const zip = path.join(TO, 'snimki.zip'); fs.rmSync(zip, { force: true }); execFileSync('C:/Windows/System32/tar.exe', ['-a', '-c', '-f', zip, '-C', WORK, ...dirs(WORK)]); fs.rmSync(WORK, { recursive: true, force: true });
console.log(`Събрани уроци: ${texts} · снимки: ${all - bad} (${Math.round(was / 1024)} KB → ${Math.round(now / 1024)} KB)${bad ? ', не станаха ' + bad : ''} · архив ${Math.round(fs.statSync(zip).size / 1024)} KB`); process.exit(bad ? 1 : 0);
