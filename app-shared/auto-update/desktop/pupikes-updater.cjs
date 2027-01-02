// Version: 1.0253
// Автоматичен ъпдейт за компютърните приложения (Electron). МАСТЕР: app-shared/auto-update/desktop —
// копира се в приложенията от deploy-scripts/desktop-prebuild.cjs при билд; НЕ редактирай копията.
//
//   require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-desk', busy: () => false, ui: true });
//     id   — ключът в updates.json → windows
//     busy — true, докато рестартът би прекъснал човека (връзка, платено време, трансфер)
//     manages — само в Pupikes-Manager: id на програмите, за които важи неговата настройка
//     offers — бутони „Изтегли Pupikes-Manager/Tools" с парола (app-get.cjs), напр. ['pupikes-tools']
//     ui   — бутон „Ъпдейт" в прозорците; false → само през trayItem() (заключващи екрани)
//
// Кога: на всеки половин час (по подразбиране), или всеки ден / събота / 1-во число в 3:00 местно време
// (пропуснато → при първото пускане след това).
// Същото правило е в android/main/UpdateSchedule.java — сменяш ли едното, смени и другото.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SITE = 'https://pupikes.app/';
const HOUR = 3;
const HALF = 30 * 60000;
const MODES = ['half', 'daily', 'weekly', 'monthly', 'off'];

/* ---------- график (чисти функции) ---------- */
const clean = (m) => (MODES.includes(m) ? m : 'half');
function lastDue(mode, now) {
  mode = clean(mode); if (mode === 'off') return 0;
  if (mode === 'half') return now - HALF;
  const d = new Date(now);
  const mk = (day, month = d.getMonth()) => new Date(d.getFullYear(), month, day, HOUR, 0, 0, 0);
  if (mode === 'monthly') { const c = mk(1); return +(c > now ? mk(1, d.getMonth() - 1) : c); }
  for (let i = 0; ; i++) { const c = mk(d.getDate() - i); if (+c <= now && (mode !== 'weekly' || c.getDay() === 6)) return +c; }
}
function nextDue(mode, now) {
  mode = clean(mode); if (mode === 'off') return 0;
  if (mode === 'half') return now + HALF;
  const d = new Date(now);
  const mk = (day, month = d.getMonth()) => new Date(d.getFullYear(), month, day, HOUR, 0, 0, 0);
  if (mode === 'monthly') { const c = mk(1); return +(+c <= now ? mk(1, d.getMonth() + 1) : c); }
  for (let i = 0; ; i++) { const c = mk(d.getDate() + i); if (+c > now && (mode !== 'weekly' || c.getDay() === 6)) return +c; }
}
function isDue(mode, lastCheck, now) { const d = lastDue(mode, now); return d > 0 && (lastCheck < d || lastCheck > now + 864e5); }
function isNewer(a, b) {
  const p = (v) => String(v || '').split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/* ---------- състояние ---------- */
let E = null, opt = null, dir = '', S = null, applyOnQuit = true;
const st = { status: 'idle', progress: 0, latest: '' };
const file = () => path.join(dir, 'state.json');
function save() { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(), JSON.stringify(S, null, 2)); } catch {} }
const log = (m) => { try { fs.appendFileSync(path.join(dir, 'update.log'), new Date().toISOString() + ' ' + m + '\r\n'); } catch {} };
/* Общата настройка на Pupikes-Manager (updates-global.json). Докато Manager е на компютъра, важи тя, а не собствената:
 * последната видяна се пази и в програмата, така че „изключен" остава в сила и докато самият Manager се преинсталира. */
const policyFile = () => path.join(process.env.APPDATA || E.app.getPath('appData'), 'Pupikes-Manager', 'updates-global.json');
const readPolicy = () => { try { return JSON.parse(fs.readFileSync(policyFile(), 'utf8')); } catch { return {}; } };
const alive = (list) => (Array.isArray(list) ? list : []).filter((f) => typeof f === 'string' && fs.existsSync(f));
function policy() {
  if (opt.manages) return null;
  const p = readPolicy();
  return Array.isArray(p.apps) && p.apps.includes(opt.id) && MODES.includes(p.mode) && alive(p.managers).length ? p.mode : null;
}
function writePolicy() {
  const f = policyFile(), me = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  try {
    const managers = [me, ...alive(readPolicy().managers).filter((x) => x !== me)];
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + '.tmp', JSON.stringify({ mode: clean(S.mode), apps: opt.manages, managers }, null, 1)); fs.renameSync(f + '.tmp', f);
  } catch (x) { log('общата настройка не се записа: ' + x.message); }
}
let trayChanged = null;
function mode() {
  const p = policy();
  if (p && p !== S.mode) { S.mode = p; save(); if (trayChanged) trayChanged(); }
  return clean(S.mode);
}
function setMode(m) { if (policy()) return false; S.mode = clean(m); save(); if (opt.manages) writePolicy(); return true; }
const frozen = () => policy() === 'off';                  // изключено от Manager → и ръчно не се обновява
const version = () => E.app.getVersion();
const kind = () => (process.env.PORTABLE_EXECUTABLE_FILE ? 'portable' : 'setup');
const appName = () => { try { return E.app.getName(); } catch { return ''; } };      // коя програма се обновява: пише се в прозорчето
const info = () => ({ name: appName(), mode: mode(), managed: !!policy(), global: !!opt.manages, edition: 'site', version: version(), latest: st.latest, status: st.status, progress: st.progress, next: nextDue(S.mode, Date.now()) });

function auth() { try { return 'Basic ' + fs.readFileSync(path.join(__dirname, 'update-auth.txt'), 'utf8').trim(); } catch { return ''; } }

/* ---------- проверка и теглене ---------- */
// check() само казва има ли нова версия; тегли и слага install() — с бутона „Обнови сега“ или сам, когато на компютъра няма човек.
async function check(fetchImpl = fetch) {
  if (frozen()) return false;
  if (/^(checking|downloading|installing)$/.test(st.status)) return true;
  try {
    st.status = 'checking'; st.progress = 0;
    await savePromo(fetchImpl);
    const r = await fetchImpl(SITE + 'updates.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const e = ((await r.json()).windows || {})[opt.id];
    const f = e && e[kind()];
    if (!f || !isNewer(e.version, version())) { S.found = null; st.status = 'latest'; }
    else {
      st.latest = e.version;
      S.found = S.ready && S.ready.sha256 === f.sha256 && fs.existsSync(S.ready.path) ? null : { version: e.version, f };
      if (S.found) S.tries = 0;
      st.status = 'ready';
    }
    S.lastCheck = Date.now(); save();
    return true;
  } catch (x) { st.status = 'error'; log('грешка: ' + (x && x.message || x)); return false; }
}
/** Списъкът „Още от Pupikes" (лапата) с цените — обновява се веднъж на ден, и без нова версия. */
async function savePromo(fetchImpl) {
  if (Date.now() - (S.promoAt || 0) < 864e5 && S.promoAt <= Date.now()) return;      // голям е (300 KB) → веднъж на ден
  try {
    const r = await fetchImpl(SITE + 'promo.json?t=' + Date.now(), { cache: 'no-store' });
    const j = r.ok && await r.json();
    if (j && Array.isArray(j.apps) && j.apps.length) { fs.writeFileSync(path.join(dir, 'promo.json'), JSON.stringify(j)); S.promoAt = Date.now(); }
  } catch {}
}
async function download(ver, f, fetchImpl) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/.test(f.file)) throw new Error('име');
  st.status = 'downloading'; drop();
  const a = auth();
  const r = await fetchImpl(SITE + f.file + '?v=' + f.sha256.slice(0, 12), { cache: 'no-store', headers: a ? { Authorization: a } : {} });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const out = path.join(dir, 'update.exe'), part = out + '.part', h = crypto.createHash('sha256');
  const fd = fs.openSync(part, 'w');
  let done = 0;
  try {
    for await (const chunk of r.body) {
      fs.writeSync(fd, chunk); h.update(chunk); done += chunk.length;
      if (done > f.size) throw new Error('размер');
      st.progress = Math.floor(done * 100 / f.size);
    }
  } finally { fs.closeSync(fd); }
  if (h.digest('hex') !== f.sha256) { fs.rmSync(part, { force: true }); throw new Error('sha256'); }
  fs.renameSync(part, out);
  S.ready = { version: ver, path: out, sha256: f.sha256 }; S.found = null; S.tries = 0; save();
  log('изтеглена версия ' + ver);
}
async function fetchFound(fetchImpl = fetch) {
  if (!S.found) return !!S.ready;
  try { st.progress = 0; await download(S.found.version, S.found.f, fetchImpl); st.status = 'ready'; return true; }
  catch (x) { S.found = null; S.lastCheck = 0; save(); st.status = 'error'; log('грешка: ' + (x && x.message || x)); return false; }
}
function drop() { S.ready = null; save(); for (const n of ['update.exe', 'update.exe.part']) try { fs.rmSync(path.join(dir, n), { force: true }); } catch {} }

/* ---------- слагане на новата версия ----------
 * Програмата не може да смени собствения си отворен файл → го прави отделен скрит PowerShell, щом тя излезе.
 * portable: сменя същия .exe на място (старият се връща при неуспех); инсталирана: тих инсталатор (/S). */
const PS = `
$ErrorActionPreference='Stop'
$log=Join-Path (Split-Path $env:PU_NEW) 'update.log'
function L($m){ try{ Add-Content -LiteralPath $log -Value ((Get-Date).ToString('s')+' '+$m) -Encoding UTF8 }catch{} }
$run=$env:PU_TARGET
function Mine{ @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $run }) }
# увисналото старо копие не пуска новото (работи само едно) -> след 60 секунди се затваря насила
foreach($p in $env:PU_PIDS.Split(',')){ try{ Wait-Process -Id ([int]$p) -Timeout ([int]$env:PU_WAIT) -ErrorAction Stop }catch{} }
foreach($p in (Mine)){ try{ Stop-Process -Id $p.Id -Force -ErrorAction Stop; L ('old copy closed '+$p.Id) }catch{} }
function Setup{
  $x=Start-Process -FilePath $env:PU_NEW -ArgumentList '/S','--updated' -PassThru; $null=$x.Handle
  if(-not $x.WaitForExit([int]$env:PU_LIMIT)){ & "$env:SystemRoot\\System32\\taskkill.exe" /F /T /PID $x.Id | Out-Null; throw 'setup timeout' }
  if($x.ExitCode -ne 0){ throw ('setup '+$x.ExitCode) }
}
try{
  if($env:PU_KIND -eq 'portable'){
    $t=$env:PU_TARGET; $old=$t+'.old'; $new=$t+'.new'
    Copy-Item -LiteralPath $env:PU_NEW -Destination $new -Force
    if((Get-FileHash -LiteralPath $new -Algorithm SHA256).Hash -ne $env:PU_SHA){ throw 'sha256' }
    if(Test-Path -LiteralPath $old){ Remove-Item -LiteralPath $old -Force }
    $ok=$false
    for($i=0;$i -lt 30 -and -not $ok;$i++){ try{ Move-Item -LiteralPath $t -Destination $old -Force; $ok=$true }catch{ Start-Sleep 1 } }
    if(-not $ok){ throw 'locked' }
    try{ Move-Item -LiteralPath $new -Destination $t -Force }catch{ Move-Item -LiteralPath $old -Destination $t -Force; throw }
    Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue
  } else {
    if((Get-FileHash -LiteralPath $env:PU_NEW -Algorithm SHA256).Hash -ne $env:PU_SHA){ throw 'sha256' }
    try{ Setup }catch{ if(Test-Path -LiteralPath $run){ throw }; L ('again: '+$_); Start-Sleep 3; Setup }   # програмата е останала без файла си -> още един опит
  }
  L 'ok'
}catch{ L ('fail: '+$_); Remove-Item -LiteralPath ($env:PU_TARGET+'.new') -Force -ErrorAction SilentlyContinue }
if($env:PU_RESTART -eq '1'){
  $a=@("$env:PU_ARGS".Split('|') | Where-Object { $_ }); $up=$false
  # пуска се, докато наистина заработи: антивирусът понякога държи новия файл
  for($i=0;$i -lt 6 -and -not $up;$i++){
    try{ if($a.Count){ Start-Process -FilePath $run -ArgumentList $a } else { Start-Process -FilePath $run } }catch{ L ('start: '+$_) }
    Start-Sleep 8; $up=(Mine).Count -gt 0
  }
  L $(if($up){'started'}else{'NOT STARTED'})
}
`;
function spawnSwap({ ready, target, restart, pids, args, kind: k }) {
  const env = Object.assign({}, process.env, {
    PU_NEW: ready.path, PU_SHA: ready.sha256, PU_TARGET: target, PU_KIND: k, PU_RESTART: restart ? '1' : '0',
    PU_WAIT: process.env.PU_WAIT || '60', PU_LIMIT: process.env.PU_LIMIT || '480000', PU_PIDS: pids.join(','), PU_ARGS: (args || []).join('|'),
  });
  // Новото копие да не наследи пътищата на старото (portable обвивката ги задава сама).
  for (const n of Object.keys(env)) if (/^PORTABLE_EXECUTABLE/.test(n) || n === 'ELECTRON_RUN_AS_NODE') delete env[n];
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // „Откачен" PowerShell без конзола изобщо не тръгва, а обикновен умира заедно с нас → кратък посредник
  // пуска втория скрит: той остава жив, след като програмата излезе.
  const file = path.join(path.dirname(ready.path), 'swap.ps1');
  fs.writeFileSync(file, '\ufeff' + PS);
  env.PU_SCRIPT = file; env.PU_PS = ps;
  const r = require('child_process').spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command',
    "Start-Process -FilePath $env:PU_PS -WindowStyle Hidden -ArgumentList ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"' + $env:PU_SCRIPT + '\"')"],
    { env, stdio: 'ignore', windowsHide: true, timeout: 30000 });
  if (r.status !== 0) { log('смяната не тръгна: ' + (r.error || r.status)); return false; }
  return true;
}
let swapping = false;
function swap(restart) {
  if (swapping || !S.ready || !fs.existsSync(S.ready.path)) return false;
  swapping = true;
  S.tries = (S.tries || 0) + 1; save();
  log('слагам ' + S.ready.version + (restart ? ' + рестарт' : ''));
  const ok = spawnSwap({ ready: S.ready, target: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, restart, kind: kind(),
    pids: process.env.PORTABLE_EXECUTABLE_FILE ? [process.pid, process.ppid] : [process.pid],
    args: process.argv.slice(1).filter((a) => a.startsWith('--role=')) });
  if (!ok) swapping = false;
  return ok;
}
/** → undefined, ако не е позволено или вече се работи; иначе обещание: false = не стана. still — пита пак след тегленето. */
function install(still, fetchImpl) {
  if (frozen() || /^(checking|downloading|installing)$/.test(st.status)) return;
  return (async () => {
    if (!await fetchFound(fetchImpl)) return false;
    if (typeof still === 'function' && !await still()) return true;        // човекът се върна → изтеглената чака
    return finish();
  })();
}
function finish() {
  if (frozen() || !swap(true)) return false;
  st.status = 'installing';
  E.app.isQuitting = true; E.app.__allowQuit = true;      // приложенията с „крий вместо затвори" да излязат наистина
  E.app.quit(); return true;
}

/** До 27.12.2026 „всеки ден" се записваше само, без човекът да го е избирал → веднъж минава на половин час. */
function migrate(s) { if (!s.half) { if (s.mode === 'daily') s.mode = 'half'; s.half = 1; } return s; }

/* ---------- закачане към приложението ---------- */
function start(options) {
  E = require('electron');
  opt = Object.assign({ busy: () => false, ui: true }, options);
  const { app, ipcMain } = E;
  // Само един екземпляр обновява (вторият излиза сам и не бива да пипа нищо).
  app.whenReady().then(() => {
    dir = path.join(app.getPath('userData'), 'pupikes-update');
    try { S = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { S = {}; }
    S = migrate(Object.assign({ mode: 'half', lastCheck: 0, ready: null, tries: 0 }, S));
    if (S.ready && !isNewer(S.ready.version, version())) { drop(); S.tries = 0; }
    if (S.found && !isNewer(S.found.version, version())) S.found = null;
    if (S.found || S.ready) { st.status = 'ready'; st.latest = (S.found || S.ready).version; }
    save();
    if (opt.manages && app.isPackaged) writePolicy();

    ipcMain.on('pupikes-update', (e, cmd, arg) => {
      let out = null;
      if (cmd === 'info') out = JSON.stringify(info());
      else if (cmd === 'promo') { try { out = fs.readFileSync(path.join(dir, 'promo.json'), 'utf8'); } catch { out = ''; } }
      else if (cmd === 'setMode') setMode(arg);
      else if (cmd === 'check') check();
      else if (cmd === 'install') install();
      e.returnValue = out;
    });
    if (opt.offers) { const G = require('./app-get.cjs'), own = opt.busy; G.attach(E, opt.offers); opt.busy = () => G.isBusy() || own(); }
    if (!app.isPackaged) return;                          // в разработка няма какво да се обновява
    if (opt.ui) {
      const ui = fs.readFileSync(path.join(__dirname, 'update-ui.js'), 'utf8');
      E.session.defaultSession.setPreloads([...E.session.defaultSession.getPreloads(), path.join(__dirname, 'pupikes-updater-preload.cjs')]);
      const hook = (w) => w.webContents.on('did-finish-load', () => { w.webContents.executeJavaScript(ui + ';0').catch(() => {}); });
      E.BrowserWindow.getAllWindows().forEach(hook);
      app.on('browser-window-created', (_e, w) => hook(w));
    }
    const beat = async () => {
      const m = mode();
      if (isDue(m, S.lastCheck, Date.now())) await check();
      if (st.status === 'ready') maybeInstall();
    };
    setTimeout(beat, 8000);
    setInterval(beat, 60000);
  });
  // Избрал е „По-късно" → новата версия се слага при нормалното затваряне, без да се пуска сама.
  app.on('will-quit', () => { if (S && S.ready && applyOnQuit && app.isPackaged && mode() !== 'off' && S.tries < 5) swap(false); });
  // Изключване на Windows: няма време за смяна на файла → остава за следващия път.
  app.on('browser-window-created', (_e, w) => { try { w.on('session-end', () => { applyOnQuit = false; }); } catch {} });
  return module.exports;
}
// Сами рестартираме само ако никой не ползва компютъра (10 мин без мишка/клавиатура) и приложението не е заето.
const alone = async () => { let busy = true; try { busy = !!(await opt.busy()); } catch {} return !busy && E.powerMonitor.getSystemIdleTime() > 600; };
async function maybeInstall() {
  if (mode() === 'off' || S.tries >= 5) return;
  if (await alone()) install(alone);
}

/** Подменю за трея: избор на интервал + „Обнови сега". onChange = направи менюто наново. */
function trayItem(onChange) {
  const L = { half: 'На всеки половин час', daily: 'Всеки ден в 3:00', weekly: 'Всяка събота в 3:00', monthly: 'На 1-во число в 3:00', off: 'Изключен' };
  trayChanged = onChange || null;
  const now = S ? mode() : 'half', by = !!(S && policy());
  return { label: 'Автоматичен ъпдейт', submenu: [
    ...MODES.map((m) => ({ label: L[m], type: 'radio', checked: m === now, enabled: !by, click: () => { setMode(m); if (onChange) onChange(); } })),
    ...(by ? [{ label: 'Задава се от Pupikes-Manager', enabled: false }] : []),
    { type: 'separator' },
    { label: 'Провери и обнови сега', enabled: !(by && now === 'off'), click: async () => {
      const ok = await check();
      const text = !ok ? 'Няма връзка. Ще опитам пак по-късно.' : st.status === 'ready' ? 'Новата версия ' + st.latest + ' е готова за теглене. Да я изтегля и сложа ли сега?' : 'Това е последната версия (' + version() + ').';
      const r = await E.dialog.showMessageBox({ title: appName(), message: appName() + '\n' + text, buttons: ok && st.status === 'ready' ? ['Обнови сега', 'По-късно'] : ['Добре'], cancelId: 1 });
      if (ok && st.status === 'ready' && r.response === 0) install();
    } },
  ] };
}

module.exports = { start, trayItem, lastDue, nextDue, isDue, isNewer, _test: { migrate, fetchFound, spawnSwap, download, check, info, setMode, mode, writePolicy, install, init(e, o, d, s) { E = e; opt = o; dir = d; S = s; }, st } };
