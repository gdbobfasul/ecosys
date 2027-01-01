#!/usr/bin/env node
// Version: 1.0253
// Намира снимките и картинките, поискани от уроците, и ги слага в private/pupikes-lock/lesson-pics (после ги пакетира lesson-pics.mjs).
//   node deploy-scripts/lesson-photos.mjs [--max 50] [--par 3] [--only programming_m3]
// Картинките „f-…“ са от Microsoft Fluent Emoji (MIT). Снимките са от статиите в Wikipedia (Wikimedia Commons), само CC0, Public domain, CC BY и CC BY-SA, с автора под тях.
// Всяка снимка се гледа от Claude Code: показва ли това, което пише под нея. Няма ли подходяща, блокът се маха от урока.
// Спреш ли го, следващия път продължава оттам.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { get, find, shrink } from './lesson-photo-lib.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), CLUB = path.join(ROOT, 'private/pupikes-lock'), PICS = path.join(CLUB, 'lesson-pics'), FULL = path.join(CLUB, 'shared/lessons-full'), sharp = createRequire(import.meta.url)('sharp');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args.splice(i, 2)[1]; }, max = Number(opt('max', Infinity)), PAR = Number(opt('par', 3)), model = opt('model', 'sonnet'), local = opt('local', ''), only = opt('only', '');   // --only <курс>: само снимки, които се ползват в този курс · --local <модел, който вижда>: гледа местният ИИ вместо Claude
const CRED = path.join(PICS, 'credits.json'), credits = JSON.parse(fs.readFileSync(CRED, 'utf8')), FLU = JSON.parse(fs.readFileSync(path.join(PICS, 'fluent.json'), 'utf8'));
const put = (f, t) => { fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); }, src = (id) => path.join(PICS, 'src', id + '.webp'), saveCred = () => put(CRED, JSON.stringify(Object.fromEntries(Object.entries(credits).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n');
const files = fs.existsSync(FULL) ? fs.readdirSync(FULL).flatMap((c) => fs.readdirSync(path.join(FULL, c)).filter((f) => f.endsWith('.json')).map((f) => path.join(FULL, c, f))) : [];
const flu = new Set(), photos = new Map();
for (const f of files) for (const s of JSON.parse(fs.readFileSync(f, 'utf8')).slides) for (const b of s.blocks) { if (b.type === 'pics') b.items.forEach((x) => { if (!fs.existsSync(src(x.id)) || !credits[x.id]) flu.add(x.id); }); if (b.type === 'image' && (!fs.existsSync(src(b.id)) || !credits[b.id])) { if (!photos.has(b.id)) photos.set(b.id, []); photos.get(b.id).push({ f, search: b.search, caption: b.caption }); } }
console.log(`Уроци ${files.length} · картинки за взимане ${flu.size} · снимки за търсене ${photos.size}`);
async function pool(list, n, fn) { const a = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (a.length) await fn(a.shift()); })); }
await pool(flu, 8, async (id) => { try { const b = await get('https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/' + FLU[id].split('/').map(encodeURIComponent).join('/'), true); await sharp(b).resize(200, 200, { fit: 'inside' }).webp({ quality: 82 }).toFile(src(id)); credits[id] = { by: 'Microsoft Fluent Emoji', lic: 'MIT', page: 'https://github.com/microsoft/fluentui-emoji' }; } catch (e) { console.log('✗ ' + id + ': ' + e.message); } }); saveCred();
let n = 0, ok = 0, stop = ''; const list = [...photos].filter(([, uses]) => !only || uses.some((u) => path.basename(path.dirname(u.f)) === only)).slice(0, max);
await pool(list, PAR, async ([id, uses]) => {
  if (stop) return;
  try {
    const pick = await find(uses[0].search || id.replace(/-/g, ' '), uses[0].caption, { model, local });
    if (pick) { const x = pick[0]; await shrink(pick[1], src(id)); credits[id] = { by: x.creator, lic: x.lic, page: x.page }; saveCred(); ok++; }
    else for (const u of uses) {                              // няма подходяща: блокът се маха
      const l = JSON.parse(fs.readFileSync(u.f, 'utf8')); for (const s of l.slides) s.blocks = s.blocks.filter((b) => b.type !== 'image' || b.id !== id); l.slides = l.slides.filter((s) => s.blocks.length);
      put(u.f, JSON.stringify(l, null, 1) + '\n');
    }
    console.log(`${pick ? '✓' : '–'} ${Math.round(100 * ++n / list.length)}% ${id}${pick ? '' : ' (няма подходяща снимка)'}`);
  } catch (e) { n++; if (/limit|credit|auth|login/i.test(e.message)) stop = e.message; console.log(`✗ ${id}: ${e.message}`); }
});
console.log(`\nСнимки: намерени ${ok} от ${list.length}.`); if (stop) { console.log('✗ спря: ' + stop); process.exit(1); }
