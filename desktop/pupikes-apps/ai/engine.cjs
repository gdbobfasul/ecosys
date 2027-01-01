// Version: 1.0252
// Pupikes-AI — инсталирането, без прозорци. Ползват го програмата (main.cjs) и точка 100 от старт-менюто (cli.cjs).
//   ИИ без ограничения = Ollama (официалният инсталатор, с проверен подпис) + модел с махнати откази, избран според компютъра.
//   Claude Code = официалният инсталатор на Anthropic (claude.ai/install.ps1).
// Всичко се слага само за текущия потребител, без администраторски права.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const GB = 1e9;
// За какво: general = общи неща и езици, code = програмиране, think = трудни задачи, write = текстове, see = снимки.
// vram/ram = от колко GB памет нататък моделът върви бързо (на видеокартата / само на процесора). Подредени от силния към слабия.
const USES = ['general', 'code', 'think', 'write', 'see'], H = 'huihui_ai/';
const MODELS = [
  { id: H + 'qwen3.5-abliterated:122b', name: 'Qwen 3.5 122B', gb: 81.4, vram: 90, use: 'general think see', see: true },
  { id: H + 'qwen3-coder-next-abliterated:latest', name: 'Qwen 3 Coder Next', gb: 51.7, vram: 56, use: 'code' },
  { id: H + 'llama3.3-abliterated:70b', name: 'Llama 3.3 70B', gb: 42.5, vram: 47, use: 'write' },
  { id: H + 'Qwen3.8-abliterated:27b', name: 'Qwen 3.8 27B', gb: 17.8, vram: 22, use: 'general think see', see: true },
  { id: H + 'qwen3-coder-abliterated:30b', name: 'Qwen 3 Coder 30B', gb: 18.6, vram: 22, ram: 38, use: 'code' },
  { id: H + 'gemma-4-abliterated:26b', name: 'Gemma 4 26B', gb: 18.0, vram: 22, use: 'write', see: true },
  { id: H + 'devstral-abliterated:24b', name: 'Devstral 24B', gb: 14.3, vram: 15.5, use: 'code' },
  { id: H + 'mistral-small-abliterated:24b', name: 'Mistral Small 24B', gb: 14.3, vram: 15.5, use: 'write' },
  { id: H + 'gpt-oss-abliterated:20b', name: 'GPT-OSS 20B', gb: 13.8, vram: 15, ram: 30, use: 'think' },
  { id: H + 'deepseek-r1-abliterated:14b', name: 'DeepSeek R1 14B', gb: 9.0, vram: 11, use: 'think' },
  { id: H + 'qwen2.5-coder-abliterate:14b', name: 'Qwen 2.5 Coder 14B', gb: 9.0, vram: 11, use: 'code' },
  { id: H + 'gemma-4-abliterated:12b', name: 'Gemma 4 12B', gb: 7.6, vram: 9.5, use: 'general write see', see: true },
  { id: H + 'qwen3.5-abliterated:9b', name: 'Qwen 3.5 9B', gb: 6.6, vram: 7.5, ram: 23, use: 'general think write see', see: true },
  { id: H + 'qwen2.5-coder-abliterate:7b', name: 'Qwen 2.5 Coder 7B', gb: 4.7, vram: 5.5, ram: 15, use: 'code' },
  { id: H + 'qwen3.5-abliterated:4b', name: 'Qwen 3.5 4B', gb: 3.3, vram: 3.9, ram: 11, use: 'general think write see', see: true },
  { id: H + 'qwen2.5-coder-abliterate:3b', name: 'Qwen 2.5 Coder 3B', gb: 1.9, vram: 2.8, ram: 7, use: 'code' },
  { id: H + 'qwen3.5-abliterated:2b', name: 'Qwen 3.5 2B', gb: 1.9, vram: 2.8, ram: 5, use: 'general think write see', see: true },
  { id: H + 'qwen2.5-coder-abliterate:1.5b', name: 'Qwen 2.5 Coder 1.5B', gb: 1.1, vram: 1.8, ram: 0, use: 'code' },
  { id: H + 'qwen3.5-abliterated:0.8b', name: 'Qwen 3.5 0.8B', gb: 1.0, vram: 1.8, ram: 0, use: 'general think write see', see: true }
];
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const OLLAMA_GB = 8, RESERVE_GB = 10;   // самият Ollama при инсталиране; колко да остане свободно на диска
const SETUP = 'https://github.com/ollama/ollama/releases/latest/download/OllamaSetup.exe';
const err = (code, detail) => Object.assign(new Error(detail || code), { code });
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
/** Стойностите минават през средата (PA_…), никога вътре в командата. */
function ps(script, vars = {}, timeout = 60000) {
  return new Promise((ok, no) => execFile(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script],
    { windowsHide: true, timeout, maxBuffer: 16 << 20, env: Object.assign({}, process.env, vars) }, (e, out, bad) => (e ? no(Object.assign(e, { out: String(out) + String(bad) })) : ok(String(out).trim()))));
}

/* ---------- компютърът ---------- */
async function probe() {
  const o = JSON.parse(await ps(`
    $g=@(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue | Where-Object { $_.DriverDesc -match 'NVIDIA|AMD|Radeon' -and $_.'HardwareInformation.qwMemorySize' } | ForEach-Object { @{ name=$_.DriverDesc; bytes=[int64]$_.'HardwareInformation.qwMemorySize' } })
    $d=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Where-Object { $_.FreeSpace } | ForEach-Object { @{ drive=$_.DeviceID; free=[int64]$_.FreeSpace; label=[string]$_.VolumeName; win=[bool](Test-Path ($_.DeviceID + '\Windows\System32')) } })
    ConvertTo-Json -Compress -Depth 4 @{ gpu=$g; disks=$d }`));
  const gpu = o.gpu.sort((a, b) => b.bytes - a.bytes)[0];
  return { ram: os.totalmem() / 2 ** 30, vram: gpu ? gpu.bytes / 2 ** 30 : 0, gpu: gpu ? gpu.name : '', build: Number(os.release().split('.')[2]) || 0,
    disks: o.disks.map((x) => ({ drive: x.drive.toUpperCase(), freeGB: x.free / GB, label: String(x.label || '').trim(), win: !!x.win })).sort((a, b) => (a.drive < b.drive ? -1 : 1)) };
}
const quick = (pc, m) => pc.vram >= m.vram || (m.ram !== undefined && pc.ram >= m.ram);
const forUse = (use) => MODELS.filter((m) => m.use.split(' ').includes(use));
/** Най-силният модел за тази работа, който върви бързо на този компютър. */
const recommend = (pc, use = 'general') => forUse(use).find((m) => quick(pc, m));
/** ok = бързо; slow = ще тръгне, но бавно; no = не се събира в паметта */
const fit = (pc, m) => (quick(pc, m) ? 'ok' : m.gb + 5 <= pc.ram + pc.vram ? 'slow' : 'no');

/** Къде да отиде моделът: системният диск, ако има място; иначе първият с място. → 'D:' или null */
function pickDrive(pc, model, withOllama = true) {
  const sys = (process.env.SystemDrive || 'C:').toUpperCase(), need = (d) => model.gb + RESERVE_GB + (withOllama && d.drive === sys ? OLLAMA_GB : 0);
  const good = pc.disks.filter((d) => d.freeGB >= need(d));
  return ((good.find((d) => d.drive === sys) || good[0]) || { drive: null }).drive;
}

/* ---------- Ollama ---------- */
const DEFAULT_DIR = () => path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama');
async function findOllama() {
  const dirs = [DEFAULT_DIR(), ...String(process.env.PATH).split(';')];
  const reg = await new Promise((ok) => execFile('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{44E83376-CE68-45EB-8FC1-393500EB558C}_is1', '/v', 'InstallLocation'], { windowsHide: true }, (_e, o) => ok((/InstallLocation\s+REG_SZ\s+(.+)/.exec(o || '') || [])[1])));
  if (reg) dirs.splice(1, 0, reg.trim());
  for (const d of dirs) if (d && isFile(path.join(d, 'ollama.exe'))) return path.join(d, 'ollama.exe');
  return null;
}
function base() {   // 0.0.0.0 в OLLAMA_HOST значи „слушай навсякъде"; ние питаме само този компютър
  const m = /^(?:https?:\/\/)?[^:/]*(?::(\d+))?/.exec(process.env.OLLAMA_HOST || '');
  return 'http://127.0.0.1:' + ((m && m[1]) || 11434);
}
const userVar = (k) => ps(`[Environment]::GetEnvironmentVariable($env:PA_K,'User'); if(-not [Environment]::GetEnvironmentVariable($env:PA_K,'User')){[Environment]::GetEnvironmentVariable($env:PA_K,'Machine')}`, { PA_K: k });
async function api(p, body, signal) {
  const r = await fetch(base() + p, body ? { method: 'POST', body: JSON.stringify(body), signal } : { signal: signal || AbortSignal.timeout(5000) });
  if (!r.ok) { let t = await r.text(); try { t = JSON.parse(t).error || t; } catch {} throw err('api', t); }
  return r;
}
const alive = () => api('/api/version').then(() => true, () => false);
async function models() { try { return (await (await api('/api/tags')).json()).models.map((m) => m.name); } catch { return []; } }
/** Кои от нашите модели вече са свалени. */
async function installed() { const l = await models(); return MODELS.filter((m) => l.some((x) => same(x, m.id))).map((m) => m.id); }
async function start(exe, modelsDir) {
  if (await alive()) return;
  const env = Object.assign({}, process.env); if (modelsDir) env.OLLAMA_MODELS = modelsDir;
  spawn(exe, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true, env }).on('error', () => {}).unref();
  for (let i = 0; i < 60; i++) { await sleep(500); if (await alive()) return; }
  throw err('start');
}
/** Ред по ред от поток с JSON. Поток, който мълчи 3 минути, се брои за прекъснат. */
async function* lines(r, quiet = 180000) {
  const dec = new TextDecoder(), it = r.body[Symbol.asyncIterator](); let buf = '';
  for (;;) {
    let t; const c = await Promise.race([it.next(), new Promise((_o, no) => { t = setTimeout(() => no(err('net', 'timeout')), quiet); })]).finally(() => clearTimeout(t));
    if (c.done) break;
    buf += dec.decode(c.value, { stream: true });
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) if (buf.slice(0, i).trim()) yield JSON.parse(buf.slice(0, i));
  }
  if (buf.trim()) yield JSON.parse(buf);
}

/** Сваляне с продължаване: спре ли интернетът, продължава от същото място (и при следващо пускане). */
async function download(url, file, { onProgress = () => {}, signal, tries = 40, pause = 3000 } = {}) {
  const part = file + '.part'; fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let n = 1; ; n++) {
    let had = 0; try { had = fs.statSync(part).size; } catch {}
    const was = had, ctl = new AbortController(), stop = () => ctl.abort(); let fd = null, idle;
    if (signal) { if (signal.aborted) throw err('stopped'); signal.addEventListener('abort', stop); }
    const tick = () => { clearTimeout(idle); idle = setTimeout(stop, 60000); };
    try {
      tick();
      const r = await fetch(url, { headers: had ? { Range: 'bytes=' + had + '-' } : {}, signal: ctl.signal });
      if (r.status === 416) { fs.rmSync(part, { force: true }); throw err('net', 'HTTP 416'); }
      if (!r.ok) throw err('net', 'HTTP ' + r.status);
      if (r.status !== 206) had = 0;
      const total = had + Number(r.headers.get('content-length') || 0);
      fd = fs.openSync(part, had ? 'a' : 'w');
      for await (const c of r.body) { tick(); try { fs.writeSync(fd, c); } catch (e) { throw err(e.code === 'ENOSPC' ? 'space' : 'disk', e.message); } had += c.length; onProgress(had, total); }
      if (total && had !== total) throw err('net', 'прекъснато');
      fs.closeSync(fd); fd = null; fs.renameSync(part, file); return;
    } catch (e) {
      if (signal && signal.aborted) throw err('stopped');
      if (e.code === 'space' || e.code === 'disk') throw e;
      if (had > was) n = 1;                                    // има напредък → броенето започва отначало
      if (n >= tries) throw err('net', e.message);
    } finally { clearTimeout(idle); if (fd !== null) fs.closeSync(fd); if (signal) signal.removeEventListener('abort', stop); }
    await sleep(pause);
  }
}
async function signedBy(file, org) {
  const s = await ps(`$s=Get-AuthenticodeSignature -LiteralPath $env:PA_F; "$($s.Status)|$($s.SignerCertificate.Subject)"`, { PA_F: file }, 180000);
  return s.startsWith('Valid|') && new RegExp('(^|[|]|, )O="?' + org.replace(/[.]/g, '\\.') + '"?(,|$)').test(s);
}
async function installOllama({ work, dir, modelsDir, step, signal }) {
  step('ollama', 0);
  // адресът на точната версия: започнато сваляне да не се довърши с парче от по-нова
  let url = SETUP; try { const r = await fetch(SETUP, { redirect: 'manual', signal: AbortSignal.timeout(20000) }); if (/\/releases\/download\/v[\w.-]+\/OllamaSetup\.exe$/.test(r.headers.get('location') || '')) url = r.headers.get('location'); } catch {}
  const file = path.join(work, 'OllamaSetup-' + (/download\/(v[\w.-]+)\//.exec(url) || ['', 'latest'])[1] + '.exe');
  if (!isFile(file)) await download(url, file, { signal, onProgress: (a, b) => step('ollama', b ? a * 100 / b : 0, a, b) });
  step('verify');
  if (!await signedBy(file, 'Ollama Inc.')) { fs.rmSync(file, { force: true }); throw err('signature'); }
  if (signal && signal.aborted) throw err('stopped');
  step('setup');
  const mark = path.join(process.env.LOCALAPPDATA, 'Ollama'); fs.mkdirSync(mark, { recursive: true }); fs.writeFileSync(path.join(mark, 'upgraded'), '');   // така го прави и техният install.ps1: да не отваря прозорец
  const env = Object.assign({}, process.env); if (modelsDir) env.OLLAMA_MODELS = modelsDir;
  await new Promise((ok, no) => { const p = spawn(file, ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES', ...(dir ? ['/DIR=' + dir] : [])], { stdio: 'ignore', env }); p.once('error', (e) => no(err('setup', e.message))); p.once('exit', (c) => (c ? no(err('setup', 'код ' + c)) : ok())); });
  fs.rmSync(file, { force: true });
  const exe = await findOllama(); if (!exe) throw err('setup', 'ollama.exe');
  return exe;
}
async function pull(id, { step, signal, tries = 40, pause = 5000 }) {
  let best = 0;
  for (let n = 1; ; n++) {
    try {
      const sum = {};
      for await (const j of lines(await api('/api/pull', { model: id, stream: true }, signal))) {
        if (j.error) throw err('api', j.error);
        if (j.digest && j.total) {
          sum[j.digest] = [j.completed || 0, j.total];
          const v = Object.values(sum), a = v.reduce((x, y) => x + y[0], 0), b = v.reduce((x, y) => x + y[1], 0);
          if (a > best) { best = a; n = 1; }
          step('model', a * 100 / b, a, b);
        } else if (/verifying/.test(j.status)) step('check');
        if (j.status === 'success') return;
      }
      throw err('net', 'прекъснато');
    } catch (e) {
      if (signal && signal.aborted) throw err('stopped');
      if (/newer version/i.test(e.message)) throw err('old', e.message);
      if (/no space|not enough space|disk full/i.test(e.message)) throw err('space', e.message);
      if (/file does not exist|not found/i.test(e.message)) throw err('gone', e.message);
      if (n >= tries) throw err('net', e.message);
    }
    await sleep(pause);
  }
}
/** Указанието към модела: езикът от прозореца; при „мисли по-дълго“ без „направо“, иначе прескача мисленето. */
const LANG = { bg: 'Bulgarian', ru: 'Russian', ky: 'Kyrgyz', en: 'English', uk: 'Ukrainian', de: 'German', fr: 'French', es: 'Spanish', 'es-MX': 'Mexican Spanish', it: 'Italian', pt: 'European Portuguese', ar: 'Arabic', hi: 'Hindi', ja: 'Japanese', 'zh-Hant': 'Traditional Chinese' };
const system = (lang, think) => ({ role: 'system', content: 'Answer in ' + (LANG[lang] || 'English') + ', unless the user writes in another language or asks for one: then use that language. '
  + (think ? 'Think the problem through step by step and check the result before you answer, even if a short answer is asked for. ' : 'Be direct and correct. ') + 'Write plain text: no LaTeX and no asterisks for bold; use code blocks only for code.' });
/** Отговор на части. think: true → първо обмисля; моделите без такава настройка връщат грешка и се питат без нея. */
async function chat({ model, messages, think = false, onText = () => {}, signal }) {
  const ask = (o) => api('/api/chat', { model, messages, stream: true, ...o }, signal);
  let r, all = ''; try { r = await ask({ think }); } catch (e) { if (e.code !== 'api' || !/think/i.test(e.message)) throw e; r = await ask({}); }
  for await (const j of lines(r, 600000)) { if (j.error) throw err('api', j.error); const t = j.message && j.message.content; if (t) { all += t; onText(t); } }
  return all;
}

/** Цялата инсталация. drive = 'D:' (къде да е моделът). step(име, процент, байтове, общо) → напредък. */
async function installLocal({ model, drive, pc, step = () => {}, signal, setVar = setUserVar }) {
  const m = MODELS.find((x) => x.id === model); if (!m) throw err('gone');
  if (pc.build && pc.build < 19045) throw err('windows');
  const sys = (process.env.SystemDrive || 'C:').toUpperCase(), free = (d) => (pc.disks.find((x) => x.drive === d) || { freeGB: 0 }).freeGB;
  let exe = await findOllama();
  if (exe) await start(exe, await userVar('OLLAMA_MODELS'));
  const have = exe ? await models() : [];
  if (!have.some((x) => same(x, m.id))) {
    // Папката на моделите се избира само когато още няма нито един: вече свалените не се местят.
    let dir = await userVar('OLLAMA_MODELS');
    const fixed = !!dir || have.length > 0, at = dir ? path.parse(dir).root.slice(0, 2).toUpperCase() : fixed ? sys : drive;
    if (!pc.disks.some((d) => d.drive === at)) throw err('drive');
    if (free(at) < m.gb + 2 + (!exe && at === sys ? OLLAMA_GB : 0)) throw err('space');
    const other = !fixed && at !== sys;
    if (other) { dir = at + '\\Pupikes-AI\\models'; fs.mkdirSync(dir, { recursive: true }); await setVar('OLLAMA_MODELS', dir); process.env.OLLAMA_MODELS = dir; }
    const work = other ? at + '\\Pupikes-AI' : path.join(process.env.LOCALAPPDATA, 'Pupikes-AI-download');
    const progDir = !exe && free(sys) < OLLAMA_GB + 2 && at !== sys ? at + '\\Pupikes-AI\\Ollama' : '';
    if (!exe) exe = await installOllama({ work, dir: progDir, modelsDir: dir, step, signal });
    else if (other) await restart();                            // инсталиран, но празен: да хване новата папка
    step('start'); await start(exe, dir);
    try { await pull(m.id, { step, signal }); } catch (e) {
      if (e.code !== 'old') throw e;
      exe = await installOllama({ work, modelsDir: dir, step, signal, dir: path.resolve(path.dirname(exe)).toLowerCase() === path.resolve(DEFAULT_DIR()).toLowerCase() ? '' : path.dirname(exe) });   // по-нов Ollama, после пак
      await start(exe, dir); await pull(m.id, { step, signal });
    }
  }
  step('test');
  const said = await chat({ model: m.id, messages: [{ role: 'user', content: 'Say: ready' }], signal }).catch((e) => { throw signal && signal.aborted ? err('stopped') : err('run', e.message); });
  if (!said.trim()) throw err('run', 'празен отговор');
  return { exe, model: m.id };
}
const restart = () => new Promise((ok) => execFile('taskkill.exe', ['/F', '/IM', 'ollama app.exe', '/IM', 'ollama.exe'], { windowsHide: true }, () => setTimeout(ok, 1500)));
const setUserVar = (k, v) => ps(`[Environment]::SetEnvironmentVariable($env:PA_K,$env:PA_V,'User')`, { PA_K: k, PA_V: v });

/* ---------- Claude Code ---------- */
const claudeExe = () => path.join(os.homedir(), '.local', 'bin', 'claude.exe');
function findClaude() {
  if (isFile(claudeExe())) return claudeExe();
  for (const d of String(process.env.PATH).split(';')) for (const n of ['claude.exe', 'claude.cmd']) if (d && isFile(path.join(d, n))) return path.join(d, n);
  return null;
}
async function installClaude({ step = () => {}, pc = {} } = {}) {
  if (pc.build && pc.build < 17763) throw err('windows');
  const had = findClaude(); if (had) return { exe: had, had: true };
  step('claude');
  try { await ps(`[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-Expression (Invoke-RestMethod 'https://claude.ai/install.ps1' -ErrorAction Stop)`, {}, 45 * 60000); }
  catch (e) { throw err(/supported-countries|not available in your region/i.test(e.out || '') ? 'region' : 'net', String(e.out || e.message).trim().slice(-600)); }
  const exe = claudeExe(); if (!isFile(exe)) throw err('setup', exe);
  if (!await signedBy(exe, 'Anthropic, PBC')) throw err('signature');
  // папката се добавя в PATH, като останалото в него се пази буквално (с %…% вътре)
  await ps(`$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true); $p=[string]$k.GetValue('Path','','DoNotExpandEnvironmentNames'); if(($p -split ';') -notcontains $env:PA_D){ $k.SetValue('Path',(($p.TrimEnd(';')+';'+$env:PA_D).TrimStart(';')),'ExpandString'); [Environment]::SetEnvironmentVariable('PUPIKES_AI_TMP',$null,'User') }`, { PA_D: path.dirname(exe) });
  await shortcut('Claude Code', exe, []).catch(() => {});
  return { exe };
}

/* ---------- пускане ---------- */
/** Икона на работния плот: отваря черен прозорец с програмата, в папка „Документи". */
const shortcut = (name, exe, args) => ps(`$w=New-Object -ComObject WScript.Shell; $l=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) ($env:PA_N+'.lnk'))); $l.TargetPath=$env:ComSpec; $l.Arguments=$env:PA_A; $l.WorkingDirectory=[Environment]::GetFolderPath('MyDocuments'); $l.IconLocation=$env:PA_E+',0'; $l.Save()`,
  { PA_N: name, PA_E: exe, PA_A: '/k ""' + exe + '"' + args.map((a) => ' ' + a).join('') + '"' });
function openConsole(exe, args, cwd) {
  spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'start "" /D "' + cwd + '" cmd.exe /k ""' + exe + '"' + args.map((a) => ' ' + a).join('') + '"'], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
module.exports = { MODELS, USES, GB, probe, recommend, forUse, fit, pickDrive, findOllama, base, alive, models, installed, start, download, signedBy, pull, chat, system, installLocal, installOllama, findClaude, installClaude, shortcut, openConsole, userVar };
