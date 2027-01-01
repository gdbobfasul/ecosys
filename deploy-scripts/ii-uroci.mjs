#!/usr/bin/env node
// Version: 1.0253
// Една команда за цялата работа на местния ИИ по уроците, стъпка след стъпка. Спреш ли я (Ctrl+C), следващия път продължава оттам.
//   node D:\Pupikes\deploy-scripts\ii-uroci.mjs X:\II-temp
//   … ii-uroci.mjs X:\II-temp --check      докъде е стигнал, без да го спира
// ИИ пише само в папката си: удължава копие на уроците (X:\II-temp\uroci-kopie), а на D: влизат завършените (uroci-kopie.mjs, uroci-v-git.mjs).
// Стъпките са долу; преди всяка файлът се чете наново, така че добавена стъпка влиза и без спиране.
import { execFile, spawn, spawnSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { copyOf, prepare } from './uroci-kopie.mjs';
const ME = fileURLToPath(import.meta.url), HERE = path.dirname(ME), out = process.argv[2], check = process.argv[3] === '--check', step = Number(check ? 0 : process.argv[3] || 0);
if (!out || out.startsWith('--')) { console.log('Кажи папката за материала: node deploy-scripts/ii-uroci.mjs X:\\II-temp'); process.exit(1); }
const STEPS = [
  ['Удължавам готовите уроци', 'expand-lessons.mjs', []],
  ['Събирам материал и пиша следващите уроци целите', 'gather-lessons.mjs', [out, '--write']],
  ['Удължавам новите уроци', 'expand-lessons.mjs', []],
  ['Превеждам уроците на руски', 'prevod-ii.mjs', [out]]
];
// Два ИИ наведнъж биха писали в едни и същи файлове → вторият не тръгва
if (!step && !check && process.platform === 'win32') {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `if (Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.ProcessId -ne ${process.pid} -and $_.CommandLine -match 'ii-uroci\\.mjs' -and $_.CommandLine -notmatch '--check' }) { exit 7 }`], { stdio: 'ignore', timeout: 20000 });
  if (r.status === 7) { console.log('ИИ вече работи в друг прозорец. Първо го спри там с Ctrl+C.'); process.exit(1); }
}
if (!check) { try { const n = prepare(out); console.log(`ИИ работи с копието ${copyOf(out)}` + (n ? ` (обновени уроци: ${n})` : '')); } catch (e) { console.log('× Копието на уроците не се направи: ' + e.message); process.exit(1); } }
if (!check || fs.existsSync(copyOf(out))) process.env.LESSONS_OUT = copyOf(out);
const run = (file, a) => new Promise((ok) => { const p = spawn(process.execPath, [file, ...a], { stdio: 'inherit' }); p.on('error', () => ok(1)); p.on('close', (c) => ok(c == null ? 1 : c)); });
// Щракване с мишката в стария прозорец на Windows маркира текст и ЗАМРАЗЯВА програмата вътре, докато не се натисне Esc.
// Докато ИИ работи, маркирането с мишка е изключено; накрая се връща както е било. (За копиране: десен бутон на лентата → Edit → Mark.)
function mouse(mode) {
  if (process.platform !== 'win32' || !process.stdin.isTTY) return null;
  const ps = `$k=Add-Type -PassThru -Name K -Namespace P -MemberDefinition '[DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int n); [DllImport("kernel32.dll")] public static extern bool GetConsoleMode(IntPtr h, out uint m); [DllImport("kernel32.dll")] public static extern bool SetConsoleMode(IntPtr h, uint m);'; $h=$k::GetStdHandle(-10); $m=[uint32]0; if($k::GetConsoleMode($h,[ref]$m)){ $n=${mode == null ? '($m -band 0xFFFFFFBF) -bor 0x80' : mode}; [void]$k::SetConsoleMode($h,[uint32]$n); $m }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['inherit', 'pipe', 'ignore'], encoding: 'utf8', timeout: 20000 }), m = Number(String(r.stdout).trim()); return m > 0 ? m : null;
}
if (check) { await run(path.join(HERE, 'expand-lessons.mjs'), ['--check']); await run(path.join(HERE, 'gather-lessons.mjs'), [out, '--check']); console.log('Преводи:'); process.exit(await run(path.join(HERE, 'prevod-ii.mjs'), [out, '--check'])); }
const was = step ? null : mouse(); if (was != null) process.on('exit', () => mouse(was));
process.on('SIGINT', () => {});      // Ctrl+C спира работещата стъпка, а тя спира и тази команда
if (step >= STEPS.length) { console.log('\nВсичко е готово.'); process.exit(0); }
// Видеокартата заби компютъра на 24 и 29.12.2026 (грешка 0x116) → всеки 10 сек. се записва колко е гореща и колко ток дърпа
const LOG = path.join(out, 'video-karta.csv');
if (!step) { fs.mkdirSync(path.dirname(LOG), { recursive: true }); try { if (fs.statSync(LOG).size > 5e6) fs.rmSync(LOG); } catch {}
  setInterval(() => execFile('nvidia-smi', ['--query-gpu=timestamp,temperature.gpu,power.draw,power.limit,clocks.gr,memory.used,clocks_throttle_reasons.active', '--format=csv,noheader'], { windowsHide: true, timeout: 9000 }, (e, o) => { try { fs.appendFileSync(LOG, e ? new Date().toISOString() + ' картата не отговаря\n' : o); } catch {} }), 10000).unref(); }
// На всеки 10 готови урока: текстовете и намалените снимки сами отиват в git (uroci-v-git.mjs). Ctrl+C не го прекъсва по средата.
const toGit = (...more) => new Promise((ok) => execFile(process.execPath, [path.join(HERE, 'uroci-v-git.mjs'), out, ...more], { windowsHide: true, detached: true, timeout: 2400000 }, (_e, o) => { const t = String(o || '').trim(); if (t) console.log('\n' + t); ok(); }));
if (!step) { toGit(); setInterval(() => toGit(), 300000); }
const [name, file, a] = STEPS[step]; console.log(`\n=== ${step + 1}/${STEPS.length} ${name} ===`);
const code = await run(path.join(HERE, file), a); if (code) process.exit(code);
const end = await run(ME, [out, String(step + 1)]); if (!step) await toGit('--now'); process.exit(end);
