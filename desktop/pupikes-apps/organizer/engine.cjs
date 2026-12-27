// Version: 1.0252
// Pupikes-Organizer — намира еднакви и подобни файлове и ги подрежда в една папка.
// Правилата за имената са от private/organizer-bot (точка 104): папката носи името на пътя с тирета,
// файловете — най-дългото име от групата + пореден номер. Нищо не се трие; всяко местене може да се върне.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const IMG = /\.(png|jpe?g|webp|bmp|gif)$/i, TEXT = /\.(txt|md|csv|html?|rtf|json|xml|log|docx)$/i;
const MAX_TEXT = 20 << 20;
const pause = () => new Promise((r) => setImmediate(r));
const key = (p) => path.resolve(p).toLowerCase();
const inside = (p, dir) => key(p) === key(dir) || key(p).startsWith(key(dir).replace(/[\\/]+$/, '') + path.sep);

function walk(root, out, skip) {
  const base = path.basename(path.resolve(root)) || path.resolve(root).replace(/\W+/g, '');
  (function rec(dir) {
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const full = path.join(dir, e.name);
      if (skip && inside(full, skip)) continue;
      if (e.isDirectory()) { rec(full); continue; }
      if (!e.isFile()) continue;                       // преките пътища не се следват
      let size = 0; try { size = fs.statSync(full).size; } catch { continue; }
      if (!size || /^(desktop\.ini|thumbs\.db)$/i.test(e.name)) continue;
      out.push({ full, name: e.name, size, dirs: [base, ...path.relative(path.resolve(root), full).split(path.sep)].slice(0, -1) });
    }
  })(path.resolve(root));
}
function hashFile(f) {
  return new Promise((ok) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('error', () => ok(null)).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))); });
}

// Текстът на .docx: word/document.xml от архива
function docxText(buf) {
  let i = buf.length - 22; while (i >= 0 && buf.readUInt32LE(i) !== 0x06054b50) i--;
  if (i < 0) return '';
  let p = buf.readUInt32LE(i + 16);
  for (let n = buf.readUInt16LE(i + 10); n > 0 && buf.readUInt32LE(p) === 0x02014b50; n--) {
    const len = buf.readUInt16LE(p + 28), name = buf.toString('utf8', p + 46, p + 46 + len);
    if (name === 'word/document.xml') {
      const at = buf.readUInt32LE(p + 42), start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(start, start + buf.readUInt32LE(p + 20));
      return (buf.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 64 << 20 }) : raw).toString('utf8').replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, '');
    }
    p += 46 + len + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return '';
}
function words(f) {
  if (f.size > MAX_TEXT) return null;
  try {
    const b = fs.readFileSync(f.full);
    let t = /\.docx$/i.test(f.name) ? docxText(b) : b.toString('utf8');
    if (/\.html?$/i.test(f.name)) t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
    const s = new Set((t.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []));
    return s.size >= 20 ? s : null;                    // много кратък текст не доказва нищо
  } catch { return null; }
}
function textLike(a, b, limit) {
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  if (s.size / l.size < limit) return 0;
  let n = 0; for (const w of s) if (l.has(w)) n++;
  return n / (a.size + b.size - n);
}
const bits = (n) => { n -= (n >>> 1) & 0x55555555; n = (n & 0x33333333) + ((n >>> 2) & 0x33333333); return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

// h = { shape: 8 числа по 32 бита, color: 48 стойности 0–255, ratio }
function imageLike(a, b) {
  if (Math.abs(a.ratio - b.ratio) > 0.03 * Math.max(a.ratio, b.ratio)) return false;
  let d = 0; for (let i = 0; i < 8; i++) if ((d += bits(a.shape[i] ^ b.shape[i])) > 26) return false;
  let c = 0; for (let i = 0; i < 48; i++) { const x = Math.abs(a.color[i] - b.color[i]); if (x > 48) return false; c += x; }
  return c / 48 <= 12;
}

function groupsOf(n, pairs) {
  const p = Array.from({ length: n }, (_, i) => i), f = (x) => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
  for (const [a, b] of pairs) p[f(a)] = f(b);
  const m = new Map(); for (let i = 0; i < n; i++) { const r = f(i); if (!m.has(r)) m.set(r, []); m.get(r).push(i); }
  return [...m.values()].filter((g) => g.length > 1);
}

// opts: { dirs, out, mode: 'exact'|'similar', imageHash(file) → отпечатък|null, progress(text, n, total), stop() }
async function scan(opts) {
  const files = [], seen = new Set();
  for (const d of opts.dirs) { const l = []; walk(d, l, opts.out); for (const f of l) if (!seen.has(key(f.full))) { seen.add(key(f.full)); files.push(f); } }
  const say = opts.progress || (() => {}), stopped = () => opts.stop && opts.stop();
  let groups = [];
  if (opts.mode === 'exact') {
    const bySize = new Map(); for (const f of files) { if (!bySize.has(f.size)) bySize.set(f.size, []); bySize.get(f.size).push(f); }
    const check = [...bySize.values()].filter((g) => g.length > 1).flat(), byHash = new Map();
    for (let i = 0; i < check.length; i++) { if (stopped()) return null; say('hash', i + 1, check.length); const h = await hashFile(check[i].full); if (!h) continue; if (!byHash.has(h)) byHash.set(h, []); byHash.get(h).push(check[i]); }
    groups = [...byHash.values()].filter((g) => g.length > 1);
  } else {
    const imgs = [], texts = [];
    for (let i = 0; i < files.length; i++) {
      if (stopped()) return null; if (i % 10 === 0) { say('read', i + 1, files.length); await pause(); }
      const f = files[i];
      if (IMG.test(f.name)) { const h = opts.imageHash && opts.imageHash(f.full); if (h) imgs.push({ f, h }); }
      else if (TEXT.test(f.name)) { const w = words(f); if (w) texts.push({ f, w }); }
    }
    for (const [list, like] of [[imgs, (a, b) => imageLike(a.h, b.h)], [texts, (a, b) => textLike(a.w, b.w, opts.threshold || 0.82) >= (opts.threshold || 0.82)]]) {
      const pairs = [];
      for (let i = 0; i < list.length; i++) { if (stopped()) return null; if (i % 50 === 0) { say('compare', i + 1, list.length); await pause(); } for (let j = i + 1; j < list.length; j++) if (like(list[i], list[j])) pairs.push([i, j]); }
      groups.push(...groupsOf(list.length, pairs).map((g) => g.map((i) => list[i].f)));
    }
  }
  return { scanned: files.length, groups: plan(groups, opts.out, opts.mode) };
}

const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, '_').replace(/[. ]+$/, '') || 'root';
function plan(groups, out, mode) {
  const taken = new Set();
  return groups.map((g) => {
    const lead = g.slice().sort((a, b) => b.name.length - a.name.length || a.name.localeCompare(b.name))[0];
    const ext = path.extname(lead.name), stem = lead.name.slice(0, lead.name.length - ext.length).slice(0, 120), dir = path.join(out, safe(lead.dirs.join('-')).slice(0, 80));
    return g.map((f, i) => {
      const e = path.extname(f.name), name = stem + (mode === 'similar' ? '-similar-' : '-') + (i + 1);   // разширението е на самия файл
      let to = path.join(dir, name + e); for (let n = 2; taken.has(key(to)) || fs.existsSync(to); n++) to = path.join(dir, name + '_' + n + e);
      taken.add(key(to));
      return { from: f.full, to, size: f.size };
    });
  });
}

function moveOne(from, to) {
  if (fs.existsSync(to)) throw new Error('вече има такъв файл: ' + to);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(from, to); return; } catch (e) { if (e.code !== 'EXDEV') throw e; }
  const st = fs.statSync(from);                        // друг диск: копие, проверка, чак тогава махане
  fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
  if (fs.statSync(to).size !== st.size) { fs.rmSync(to, { force: true }); throw new Error('копието не е пълно'); }
  fs.utimesSync(to, st.atime, st.mtime); fs.unlinkSync(from);
}
// journal: файл, в който всяко местене се записва ПРЕДИ да стане → връщането работи и след прекъсване.
async function apply(moves, journal, progress) {
  const errors = []; let done = 0;
  fs.mkdirSync(path.dirname(journal), { recursive: true });
  for (let i = 0; i < moves.length; i++) {
    if (progress && i % 10 === 0) { progress('move', i + 1, moves.length); await pause(); }
    fs.appendFileSync(journal, JSON.stringify([moves[i].from, moves[i].to]) + '\n');
    try { moveOne(moves[i].from, moves[i].to); done++; } catch (e) { errors.push(moves[i].from + ': ' + e.message); }
  }
  return { done, errors };
}
async function undo(journal, progress) {
  const list = fs.readFileSync(journal, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
  const errors = [], left = []; let done = 0;
  for (let i = 0; i < list.length; i++) {
    if (progress && i % 10 === 0) { progress('move', i + 1, list.length); await pause(); }
    const [from, to] = list[i]; if (!fs.existsSync(to) || (fs.existsSync(from) && !fs.existsSync(to))) continue;
    try { moveOne(to, from); done++; try { fs.rmdirSync(path.dirname(to)); } catch {} } catch (e) { errors.push(to + ': ' + e.message); left.push(list[i]); }
  }
  if (left.length) fs.writeFileSync(journal, left.reverse().map((x) => JSON.stringify(x)).join('\n') + '\n'); else fs.rmSync(journal, { force: true });
  return { done, errors };
}
module.exports = { scan, apply, undo, inside, _test: { docxText, imageLike } };
