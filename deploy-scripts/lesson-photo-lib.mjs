// Version: 1.0253
// Търсене на снимки за уроците (ползват го lesson-photos.mjs и gather-lessons.mjs): само свободни лицензи, с автора; ИИ гледа кандидатите и избира.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');
const UA = { 'User-Agent': 'lesson-picture-tool/1.0' }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let slowUntil = 0, line = Promise.resolve();
const clean = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 80);
// Снимките от статията в английската Wikipedia (без тяхната търсачка, която често е претоварена). Само тези, които са в Wikimedia Commons.
const WP = 'https://en.wikipedia.org/w/api.php?', ask = (p) => get(WP + new URLSearchParams({ format: 'json', ...p }));
async function article(t) {
  const j = await ask({ action: 'query', redirects: 1, generator: 'images', gimlimit: 50, titles: t, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: 1000 });
  return ours(j);
}
// Снимките от категория в Wikimedia Commons, когато статията няма достатъчно
const category = async (t) => ours(await get('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', action: 'query', generator: 'categorymembers', gcmtype: 'file', gcmlimit: 40, gcmtitle: 'Category:' + t, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: 1000 })));
function ours(j) {
  return Object.values((j && j.query && j.query.pages) || {}).filter((p) => p.imagerepository && p.imageinfo).map((p) => { const i = p.imageinfo[0], m = i.extmetadata || {}; return { title: p.title, creator: clean(m.Artist && m.Artist.value), lic: (m.LicenseShortName || {}).value || '', url: i.thumburl, width: i.width, page: i.descriptionurl }; }).filter((x) => /^(CC0|Public domain|CC BY(-SA)? [1-4]\.0)/i.test(x.lic) && /\.(jpe?g|png)$/i.test(x.title) && x.width >= 700);
}
function search(q) {
  const go = async () => {
    const w = q.trim().split(/\s+/), tries = [...new Set([q, w.slice(0, 2).join(' '), w.slice(-2).join(' '), w[0]])], seen = new Map();
    for (const t of tries) {
      const j = await ask({ action: 'opensearch', search: t, limit: 3 }), names = [...new Set([t[0].toUpperCase() + t.slice(1), ...((j && j[1]) || [])])];
      for (const n of names) for (const x of await article(n)) if (!seen.has(x.title)) seen.set(x.title, x);
      if (seen.size >= 5) break;
    }
    if (seen.size < 5) for (const t of new Set([q, q + 's'])) for (const x of await category(t[0].toUpperCase() + t.slice(1)).catch(() => [])) if (!seen.has(x.title)) seen.set(x.title, x);
    return [...seen.values()];
  };
  return (line = line.catch(() => {}).then(go));
}
export async function get(u, bin) { for (let i = 0; i < 5; i++) { while (Date.now() < slowUntil) await wait(1000); try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (r.status === 429) { if (Number(r.headers.get('retry-after')) > 600) throw Object.assign(new Error('таван за деня: ' + new URL(u).host), { final: true }); slowUntil = Date.now() + 1000 * Math.min(120, Number(r.headers.get('retry-after')) || 30); continue; } if (r.status === 404) return null; if (r.ok) return bin ? Buffer.from(await r.arrayBuffer()) : await r.json(); } catch (e) { if (e.final) throw e; } await wait(1500 * (i + 1)); } throw new Error('не отговаря: ' + new URL(u).host); }
// Гледа кандидатите на един лист и връща номера на подходящия (0 = няма)
async function look(sheet, n, caption, { model = 'sonnet', local = '', strict = false } = {}) {
  if (local) {
    const r = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: local, stream: false, think: false, messages: [{ role: 'user', images: [fs.readFileSync(sheet).toString('base64')], content: `На картинката има ${n} номерирани снимки. Трябва ми една за учебен урок с надпис: „${caption}“. Избери тази, която ясно показва точно това, без реклама и без разпознаваеми лица. ${strict ? 'Трябва да е истинска снимка на самия предмет, ясна и на преден план: лого, надпис, рисунка, графика, схема, карта, картина и екранна снимка не стават. ' : ''}Ако никоя не подхожда, отговори 0. Отговори само с едно число.` }] }) }), j = await r.json(); if (j.error) throw new Error(j.error);
    return Number((/(\d+)\D*$/.exec(j.message.content) || [])[1] || 0);
  }
  return new Promise((ok, no) => {
    const p = spawn(`claude -p --output-format json --model ${model} --tools "Read" --allowedTools "Read"`, [], { shell: true, windowsHide: true, cwd: path.dirname(sheet) }); let out = ''; p.stdout.on('data', (b) => { out += b; }); p.on('error', no);
    p.on('close', () => { try { const j = JSON.parse(out); if (j.is_error) throw new Error(j.result); ok(Number((/(\d+)\D*$/.exec(j.result) || [])[1] || 0)); } catch (e) { no(new Error(e.message.slice(0, 200))); } });
    p.stdin.end(`Прочети с Read картинката ${path.basename(sheet)}. На нея има ${n} номерирани снимки. Трябва ми една за учебен урок с надпис: „${caption}“. Избери тази, която ясно показва точно това, без реклама, без разпознаваеми лица и без нищо неприлично. Ако никоя не подхожда, отговори 0. Отговори само с едно число.`);
  });
}
// [описание, файл] на подходящата снимка или null; q = заглавие на статия в английската Wikipedia
export async function find(q, caption, o) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-'));
  try {
    // за избора стигат малките копия; голямата се тегли само за избраната. o.skip = страници на вече ползвани снимки
    const cand = (await search(q)).filter((x) => x.width >= 700 && !(o && o.skip && o.skip.has(x.page))).slice(0, 9), got = []; let pick = null;
    await Promise.all([0, 1, 2].map(async () => { while (cand.length) { const x = cand.shift(), b = await get(x.url.replace(/\/\d+px-/, '/330px-'), true).catch(() => null); if (b) got.push([x, b]); } }));
    if (got.length) {
      const W = 340, H = 270, comp = []; for (const [i, [, b]] of got.entries()) { const left = (i % 3) * W, top = Math.floor(i / 3) * H; comp.push({ input: await sharp(b).resize(W - 8, H - 34, { fit: 'inside' }).toBuffer(), left, top }, { input: Buffer.from(`<svg width="60" height="30"><text x="4" y="24" font-size="24" font-weight="bold" fill="#c00">${i + 1}</text></svg>`), left, top: top + H - 32 }); }
      const sheet = path.join(tmp, 'sheet.jpg'); await sharp({ create: { width: W * 3, height: H * Math.ceil(got.length / 3), channels: 3, background: '#fff' } }).composite(comp).jpeg().toFile(sheet); pick = got[await look(sheet, got.length, caption, o) - 1];
    }
    if (pick) pick = [pick[0], (await get(pick[0].url, true)) || pick[1]];
    return pick || null;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
export const shrink = (b, to) => sharp(b).rotate().resize(1000, 700, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toFile(to);
