#!/usr/bin/env node
// Version: 1.0253
// Готовите уроци от ИИ → git (записва и качва в клона main), щом се съберат 10 нови или променени. Вика се само от ii-uroci.mjs на всеки 5 минути.
//   node deploy-scripts/uroci-v-git.mjs X:\II-temp [--now]        --now: качва и по-малко от 10
// Влизат само уроците: текстовете, събраният материал, бележките на ИИ и намалените снимки (snimki.zip). Друг файл от проекта не се пипа.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { collect } from './uroci-kopie.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = process.env.UROCI_ROOT || path.join(HERE, '..'), args = process.argv.slice(2), FROM = args.find((x) => !x.startsWith('--')), NOW = args.includes('--now'), EVERY = 10;
const FULL = 'private/pupikes-lock/shared/lessons-full', ARH = 'private/uroci-arhiv', PICS = path.join(ROOT, 'private/pupikes-lock/lesson-pics/src'), ZIP = path.join(ROOT, ARH, 'snimki.zip'), WORK = path.join(ROOT, ARH, '.rabota'), LOCK = path.join(WORK, 'git.lock');
const PATHS = [FULL, ARH, ':(exclude,glob)**/*.tmp'];
const git = (a, ms = 120000) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: ROOT, encoding: 'utf8', timeout: ms, maxBuffer: 1 << 29, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const time = () => new Date().toLocaleTimeString('bg-BG', { hour: '2-digit', minute: '2-digit' }), stop = (m, c = 1) => { console.log(`[git ${time()}] ${m}`); process.exitCode = c; };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name); } catch { return []; } }, when = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

// Събраните от ИИ уроци, които още ги няма в git или са се променили.
function fresh() {
  const out = []; if (!FROM || !fs.existsSync(FROM)) return out;
  for (const c of dirs(FROM).filter((x) => /^[a-z0-9_]+$/.test(x))) for (const l of dirs(path.join(FROM, c))) { const a = path.join(FROM, c, l, 'danni.json'), b = path.join(ROOT, ARH, 'sabrani', c, l, 'danni.json'); if (fs.existsSync(a) && !(fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b)))) out.push(l); }
  return out;
}
const newPics = () => { const t = when(ZIP); try { return fs.readdirSync(PICS).some((f) => f.endsWith('.webp') && when(path.join(PICS, f)) > t); } catch { return false; } };
// Хранилището е публично: ако в новите редове има парола или ключ от .env, нищо не се записва.
function secrets(text) {
  const bad = []; let env = ''; try { env = fs.readFileSync(path.join(ROOT, 'private/configs/.env'), 'utf8'); } catch { return ['.env не се чете']; }
  for (const l of env.split(/\r?\n/)) { const m = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*["']?(.*?)["']?\s*$/.exec(l); if (m && /PASS|SECRET|KEY|TOKEN|AUTH|MAIL|USER_ID|PRIVATE/i.test(m[1]) && m[2].length >= 6 && text.includes(m[2])) bad.push(m[1]); }
  if (/BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30}/.test(text)) bad.push('частен ключ'); return bad;
}
const ahead = () => { try { return Number(git(['rev-list', '--count', 'origin/main..HEAD']).trim()); } catch { return 1; } };
function push() { try { git(['push', 'origin', 'main'], 900000); return ''; } catch (e) { return String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200); } }

function main() {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(); if (branch !== 'main') return stop(`клонът е ${branch}, а не main: уроците не се качват`);
  if (FROM) try { const g = collect(FROM); if (g.length) console.log(`[git ${time()}] завършени уроци от копието влязоха на D:: ${g.join(', ')}`); } catch (e) { console.log(`[git ${time()}] ! копието не се прочете: ${e.message}`); }
  const full = [...new Set(git(['status', '--porcelain', '-uall', '--', FULL]).split('\n').map((l) => /([\w-]+)\.json"?$/.exec(l)).filter(Boolean).map((m) => m[1]))], got = fresh(), n = new Set([...full, ...got]).size;
  if (n < (NOW ? 1 : EVERY)) { if (ahead()) { const e = push(); if (e) return stop('записаните уроци не се качиха, пак след малко: ' + e); console.log(`[git ${time()}] √ записаните уроци са качени`); } else if (NOW) console.log(`[git ${time()}] няма нови уроци за качване`); return; }
  if (got.length || newPics()) { if (FROM && fs.existsSync(FROM)) try { execFileSync(process.execPath, [path.join(HERE, 'lessons-to-git.mjs'), FROM], { cwd: ROOT, windowsHide: true, timeout: 1200000, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { console.log(`[git ${time()}] ! част от снимките не влязоха в архива: ` + String(e.stdout || e.message).trim().split('\n').pop().slice(0, 200)); } }
  for (let i = 0; ; i++) try { git(['add', '--', ...PATHS]); break; } catch (e) { if (i >= 5) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000); }      // ИИ може точно сега да записва урок
  const bad = secrets(git(['diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--', ...PATHS]).split('\n').filter((l) => l[0] === '+').join('\n')); if (bad.length) { git(['reset', '-q', '--', ...PATHS]); return stop('× НЕ е качено: в уроците има таен текст (' + bad.join(', ') + ')'); }
  if (!git(['diff', '--cached', '--name-only', '--', ...PATHS]).trim()) return;
  git(['commit', '-q', '-m', `Lessons: ${n} new or extended by the local AI, texts and reduced pictures`, '-m', 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>', '--', ...PATHS]);
  const e = push(); if (e) return stop(`${n} урока са записани, но не се качиха, пак след малко: ` + e); console.log(`[git ${time()}] √ качени са ${n} урока с текстовете и снимките`);
}
fs.mkdirSync(WORK, { recursive: true });
try { if (Date.now() - when(LOCK) > 3600000) fs.rmSync(LOCK, { force: true }); fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); } catch { process.exit(0); }      // вече върви
try { main(); } catch (e) { stop('уроците не се записаха, пак след малко: ' + String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200)); } finally { fs.rmSync(LOCK, { force: true }); }
