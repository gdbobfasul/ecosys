#!/usr/bin/env node
// Version: 1.0253
//   snimki-bot --search Bread --caption "хляб на маса" [--id hlyab] [--out папка]
// Без параметри: { id, search, caption } от стандартния вход → снимка .webp в BOT_OUT и авторът ѝ в snimki.json. Само свободни лицензи; избира я местният ИИ.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const near = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lesson-photo-lib.mjs'), { find, shrink } = await import(pathToFileURL(fs.existsSync(near) ? near : path.join(path.dirname(near), '../../deploy-scripts/lesson-photo-lib.mjs')));
// Викан направо, без ИИ: взима най-големия модел на този компютър, който вижда снимки
const model = async () => { const m = (await (await fetch('http://127.0.0.1:11434/api/tags')).json()).models.filter((x) => (x.capabilities || []).includes('vision')).sort((x, y) => y.size - x.size)[0]; if (!m) throw new Error('няма модел, който вижда снимки'); return m.name; };
const a = process.argv.slice(2), opt = (n) => { const i = a.indexOf('--' + n); return i < 0 ? '' : a[i + 1] || ''; };
let t = ''; if (!a.length) for await (const b of process.stdin) t += b; const j = a.length ? { id: opt('id'), search: opt('search'), caption: opt('caption') } : JSON.parse(t), out = opt('out') || process.env.BOT_OUT || '.', id = String(j.id || j.search || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'snimka';
const f = await find(String(j.search || ''), String(j.caption || j.search || ''), { local: process.env.BOT_MODEL || await model(), strict: true, skip: new Set() });
if (!f) console.log(JSON.stringify({ ok: false, why: 'няма подходяща снимка' })); else { fs.mkdirSync(path.join(out, 'snimki'), { recursive: true }); await shrink(f[1], path.join(out, 'snimki', id + '.webp')); const n = path.join(out, 'snimki', 'snimki.json'); let all = {}; try { all = JSON.parse(fs.readFileSync(n, 'utf8')); } catch {} all[id] = { by: f[0].creator, lic: f[0].lic, page: f[0].page, caption: j.caption }; fs.writeFileSync(n, JSON.stringify(all, null, 1)); console.log(JSON.stringify({ ok: true, file: 'snimki/' + id + '.webp', ...all[id] })); }
