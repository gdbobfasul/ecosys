// Version: 1.0253
// ИИ работи само с копие на уроците: <папката на ИИ>\uroci-kopie (напр. X:\II-temp\uroci-kopie). Уроците на D: не ги пипа.
//   prepare(out): прави копието и го изравнява с D: (само каквото липсва или е сменено на ръка)
//   collect(out): завършените и проверени уроци от копието влизат на D:; старият текст трябва да е същият, до знак
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = process.env.UROCI_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), FULL = path.join(CLUB, 'shared/lessons-full'), PICS = path.join(CLUB, 'lesson-pics'), NOTES = path.join(ROOT, 'private/uroci-arhiv/belezhki-ot-ii.txt'), HOURS2 = 2 * 3600000;
export const copyOf = (out) => path.join(out, 'uroci-kopie');
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name); } catch { return []; } };
const files = (d) => dirs(d).filter((c) => /^[a-z0-9_]+$/.test(c)).flatMap((c) => fs.readdirSync(path.join(d, c)).filter((f) => /^[\w-]+\.json$/.test(f)).map((f) => path.join(c, f)));
const put = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to + '.tmp'); fs.renameSync(to + '.tmp', to); };
const age = (f) => fs.statSync(f).mtimeMs, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);   // copyFile пази часа на файла
const base = (x) => JSON.stringify([x.id, x.task, x.slides.map((s) => [s.title, s.blocks.filter((b) => !b.more)])]), full = (s) => s.blocks.some((b) => b.more === 2), done = (x) => x.slides.filter(full).length, ok = (x) => !!x && Array.isArray(x.slides) && x.slides.length > 0 && x.slides.every((s) => s && Array.isArray(s.blocks) && s.blocks.length);
export function prepare(out) {
  const to = copyOf(out); let n = 0; fs.mkdirSync(to, { recursive: true });
  for (const f of files(FULL)) { const a = read(path.join(FULL, f)), b = read(path.join(to, f)); if (!ok(a)) continue; if (!ok(b) || base(a) !== base(b) || done(a) > done(b) || (!same(a, b) && age(path.join(FULL, f)) > age(path.join(to, f)))) { put(path.join(FULL, f), path.join(to, f)); n++; } }
  const notes = path.join(to, 'belezhki-ot-ii.txt'); if (!fs.existsSync(notes) && fs.existsSync(NOTES)) put(NOTES, notes);
  return n;
}
export function collect(out) {
  const from = copyOf(out), got = []; if (!fs.existsSync(from)) return got;
  const src = path.join(from, 'pics/src'), cred = read(path.join(from, 'pics/credits.json'));      // снимките преди уроците, които ги показват
  if (fs.existsSync(src)) for (const p of fs.readdirSync(src).filter((x) => x.endsWith('.webp'))) { const t = path.join(PICS, 'src', p); if (!fs.existsSync(t)) put(path.join(src, p), t); }
  if (cred) { const was = read(path.join(PICS, 'credits.json')) || {}, now = { ...was, ...cred }; if (JSON.stringify(now) !== JSON.stringify(was)) { const t = path.join(PICS, 'credits.json'); fs.writeFileSync(t + '.tmp', JSON.stringify(now, null, 1) + '\n'); fs.renameSync(t + '.tmp', t); } }
  for (const f of files(from)) {
    const a = path.join(FULL, f), b = path.join(from, f), x = read(b), was = read(a); if (!ok(x)) continue;
    if (was) { if (!ok(was) || base(was) !== base(x) || done(x) < done(was) || same(was, x) || age(a) > age(b)) continue; }
    // готов = удължен докрай, или от 2 часа никой не го пипа (страница, която не е станала); новият урок се записва наведнъж, цял
    if (was && done(x) < x.slides.length && Date.now() - fs.statSync(b).mtimeMs < HOURS2) continue;
    put(b, a); got.push(path.basename(f, '.json'));
  }
  const notes = path.join(from, 'belezhki-ot-ii.txt'), lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean) : []), old = new Set(lines(NOTES)), add = lines(notes).filter((l) => !old.has(l));
  if (add.length) fs.appendFileSync(NOTES, add.join('\n') + '\n');
  return got;
}
