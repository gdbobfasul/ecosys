#!/usr/bin/env node
// Version: 1.0253
// Чака ИИ на другите компютри (и този тук) да довършат уроците и тогава пуска превода на руски: prevod-ii.mjs.
//   node deploy-scripts/prevod-chaka.mjs X:\II-temp            (--sega: без да чака)
// После стои пуснат: добави ли се нов проверен курс в private/uroci-arhiv/provereni-kursove.json, превежда и него, щом пак никой не пише.
// Само чете задачите от данните на -admin; нищо не праща на другите компютри. Спира се с Ctrl+C, същата команда продължава оттам.
import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), E = process.env, out = process.argv[2], now = process.argv.includes('--sega');
if (!out || out.startsWith('--')) { console.log('Кажи папката: node deploy-scripts/prevod-chaka.mjs X:\\II-temp'); process.exit(1); }
const DATA = E.PC_DATA || path.join(E.APPDATA, 'Pupikes-Lock/clients.json'), LIST = E.PC_LIST || path.join(HERE, '../private/uroci-arhiv/provereni-kursove.json'), JOB = E.PC_JOB || path.join(HERE, 'prevod-ii.mjs'), STEP = Number(E.PC_STEP || 60000);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
/** Кой още пише. null = данните не се четат в момента (тогава се чака). */
function busy() {
  let s; try { s = JSON.parse(read(DATA)); } catch { return null; }
  return Object.values(s.computers || {}).flatMap((c) => (c.works || []).filter((w) => ['write', 'expand'].includes(w.kind) && !['done', 'stop', 'fail'].includes(w.s)).map((w) => `№${c.slot ?? c.seq}: готови ${(w.done || []).length} от ${(w.ids || []).length}`));
}
function here() {      // ИИ на този компютър: два наведнъж биха се чакали за видеокартата
  if (E.PC_DATA) return false; const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "if (Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match '(ii-uroci|prevod-ii)\\.mjs' -and $_.CommandLine -notmatch '--check' }) { exit 7 }"], { stdio: 'ignore', timeout: 30000, windowsHide: true }); return r.status === 7;
}
const run = () => new Promise((ok) => { const p = spawn(process.execPath, [JOB, out], { stdio: 'inherit' }); p.on('error', () => ok(1)); p.on('close', (c) => ok(c == null ? 1 : c)); });
const at = () => new Date().toLocaleTimeString('bg-BG', { hour: '2-digit', minute: '2-digit' }); let said = '', was = null, free = 0; const say = (t) => { if (t !== said) console.log(at() + '  ' + (said = t)); };
console.log('Преводът на руски ще тръгне сам. Остави прозореца отворен.');
for (;;) {
  const list = read(LIST); if (list === was) { say('Преведено е всичко проверено. Чакам нов проверен курс.'); await wait(STEP); continue; }
  const b = now ? [] : busy(), h = here();
  if (b === null || b.length || h) { free = 0; say(b === null ? 'Не мога да прочета данните на -admin, опитвам пак.' : 'Чакам да довършат: ' + [...b, ...(h ? ['ИИ на този компютър'] : [])].join(' · ')); await wait(STEP); continue; }
  if (!now && ++free < 2) { await wait(STEP); continue; }      // два пъти подред: да не тръгне между две задачи
  say('Всички приключиха. Започвам превода на руски.'); const c = await run(); if (c === 0) was = list; else { say('Преводът спря (код ' + c + '). Опитвам пак след 10 минути.'); await wait(STEP * 10); }
}
