#!/usr/bin/env node
// Version: 1.0253
// Работи на другите компютри: изпълнява една команда до местния ИИ, дадена от -admin. Пуска го клиентската програма със самия Pupikes-AI.exe вместо Node:
//   ii-zadacha.mjs <работна папка> <номер>
// Работната папка е на диска, избран в -admin:  komandi\<номер>.json — командата · danni\<номер>\ — с какво да работи · rezultati\<номер>\ — каквото е събрал
// (sastoyanie.json докъде е стигнал, dnevnik.txt какво е казал; файл „stop“ вътре го спира). Програмата и ботовете са в programa-<версия>\.
//   { id, kind: 'write' | 'expand', course, ids: [уроците подред] }       уроци
//   { id, kind: 'ask', text }                                             свободна команда: ii-komanda.mjs
import fs from 'node:fs'; import path from 'node:path'; import { spawn, execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PROG = path.join(HERE, '..'), [W, ID] = process.argv.slice(2); if (!W || !/^\d+$/.test(ID || '')) process.exit(2);
const Z = JSON.parse(fs.readFileSync(path.join(W, 'komandi', ID + '.json'), 'utf8')), DATA = path.join(W, 'danni', ID), OUT = path.join(W, 'rezultati', ID), MAT = path.join(OUT, 'material'), COPY = path.join(OUT, 'uroci-kopie'), LIST = Z.ids || [];
const STATE = path.join(OUT, 'sastoyanie.json'), LOG = path.join(OUT, 'dnevnik.txt'), OLLAMA = process.env.OLLAMA_TEST || 'http://127.0.0.1:11434', read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const was = read(STATE); if (was && was.s === 'run' && was.pid !== process.pid && Date.now() - was.at < 60000) { try { process.kill(was.pid, 0); process.exit(0); } catch {} }      // вече работи
const S = { s: 'run', pid: process.pid, done: [], bad: [], ok: (was && was.ok) || [], total: LIST.length, now: '', line: '', answer: '', at: 0 }; let child = null, halt = false;
const save = () => { count(); S.at = Date.now(); fs.writeFileSync(STATE + '.tmp', JSON.stringify(S)); for (let i = 0; ; i++) try { fs.renameSync(STATE + '.tmp', STATE); return; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); } };
const say = (t) => { try { if (fs.statSync(LOG).size > 3e6) fs.renameSync(LOG, LOG + '.star.tmp'); } catch {} fs.appendFileSync(LOG, t); const l = t.replace(/\r/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean).pop(); if (l) S.line = l.slice(0, 200); };
const LONG = Z.kind === 'expand' || ['programming', 'programming_m6'].includes(Z.course), taken = new Set((was && was.ok) || []);      // дългите курсове се и удължават; taken: приети, макар че една страница не се е удължила
const lesson = (id) => read(path.join(COPY, Z.course, id + '.json')), ready = (id) => { const x = lesson(id); return !!x && Array.isArray(x.slides) && x.slides.length > 0 && (!LONG || taken.has(id) || x.slides.every((s) => s.blocks.some((b) => b.more === 2))); };
const count = () => { S.done = LIST.filter((id) => ready(id) && id !== S.now); };
const kill = () => { if (child) execFile('taskkill.exe', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true }, () => {}); };
setInterval(() => { if (!halt && fs.existsSync(path.join(OUT, 'stop'))) { halt = true; kill(); } save(); }, 5000);
const run = (file, a) => new Promise((ok) => {
  const env = { ...process.env, LESSONS_OUT: COPY, UROCI_EZICI: '1', UROCI_PLAN: path.join(DATA, 'courses.json'), UROCI_BOTOVE: path.join(PROG, 'botove'), PATH: path.join(PROG, 'python') + path.delimiter + (process.env.PATH || process.env.Path || '') }; delete env.Path;
  child = spawn(process.execPath, [path.join(HERE, file), ...a], { cwd: OUT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); child.stdout.on('data', (b) => say(b.toString())); child.stderr.on('data', (b) => say(b.toString())); child.on('error', () => { child = null; ok(1); }); child.on('close', (c) => { child = null; ok(c == null ? 1 : c); });
});
const alive = () => fetch(OLLAMA + '/api/tags', { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null), () => null);
async function ollama() {
  let t = await alive(); if (!t) { const E = createRequire(import.meta.url)(path.join(path.dirname(process.execPath), 'resources/app.asar/engine.cjs')), exe = await E.findOllama(); if (!exe) throw new Error('няма инсталиран ИИ на този компютър'); await E.start(exe, await E.userVar('OLLAMA_MODELS')); t = await alive(); }
  if (!t) throw new Error('Ollama не тръгва'); const l = t.models.slice().sort((a, b) => b.size - a.size), eyes = l.filter((m) => (m.capabilities || []).includes('vision')), m = eyes[0] || (Z.kind === 'ask' && l[0]); if (!m) throw new Error('няма модел, който вижда снимки'); return m.name;
}
fs.mkdirSync(OUT, { recursive: true }); if (Z.kind === 'expand' && !fs.existsSync(COPY)) fs.cpSync(path.join(DATA, 'uroci-kopie'), COPY, { recursive: true }); save();
try {
  if (Z.kind === 'ask') { const m = await ollama(), code = await run('ii-komanda.mjs', [W, ID, m]), a = read(path.join(OUT, 'otgovor.json')); S.answer = String((a && a.answer) || '').slice(0, 2500); S.s = halt ? 'stop' : code || !a ? 'fail' : 'done'; }
  else {
    for (const id of LIST) {
      if (halt) break; if (ready(id)) continue; S.now = id; save(); let ok = false;
      for (let i = 0; i < 2 && !ok && !halt; i++) { const m = await ollama(); say(`\n=== ${id} · ${m} ===\n`); if (Z.kind === 'write') await run('gather-lessons.mjs', [MAT, Z.course, '--only', id, '--write', '--model', m]); if (!halt && LONG && lesson(id) && !ready(id)) await run('expand-lessons.mjs', ['--only', id, '--model', m]); ok = ready(id); if (!ok && i === 1 && !halt && lesson(id)) { taken.add(id); S.ok = [...taken]; ok = true; } }
      if (halt) break; if (!ok) S.bad.push(id); S.now = '';
    }
    S.now = ''; S.s = halt ? 'stop' : S.bad.length >= LIST.length ? 'fail' : 'done';
  }
} catch (e) { S.s = halt ? 'stop' : 'fail'; S.now = ''; say('\n× ' + e.message + '\n'); }
save(); process.exit(0);
