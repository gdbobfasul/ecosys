// Version: 1.0253
/* Команди и настройки до компютрите: всички офис, всички домашни или избрани. Компютърът се познава по уникалния си код (PK-…).
   Всеки компютър си има свое състояние. Изключеният чака и получава командата, щом се свърже; грешка на един не спира останалите.
   Пускането наново е само за тези, при които не е станало (преинсталиран, нов, грешка), или за един избран.
     wait чака · sent пратена · run изпълнява се · done стана · reboot стана, чака рестарт · fail грешка · refused отказано вкъщи
     need в залата още няма разрешение за администраторски команди · stop спряна */
'use strict';
const crypto = require('crypto'), RS = require('../shared/run-sign.cjs');
const POWER = new Set(['restart', 'shutdown']);      // не чакат опашката: рестартът трябва да мине точно когато друга команда е заседнала
const OPEN = new Set(['wait', 'sent', 'run', 'need']), GOOD = new Set(['done', 'reboot']), NO_WIDE = 77;       // 77: програмата няма инсталатор за целия компютър
const PROG = /^Pupikes[\w-]{0,60}$/;
const APP = /^[A-Za-z0-9][\w+-]*(\.[\w+-]+)+$/;

const WINGET = (id, ver) => `$id = '${id}'
$flags = @('install', '-e', '--id', $id, '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements'${ver ? `, '--version', '${ver}'` : ''})
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($me.IsSystem) {
  $w = Get-ChildItem "$env:ProgramFiles\\WindowsApps\\Microsoft.DesktopAppInstaller_*_x64__8wekyb3d8bbwe\\winget.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $w) { 'winget: not found for the whole computer'; exit ${NO_WIDE} }
  $w = $w.FullName; $flags += @('--scope', 'machine')
} else { $w = 'winget' }
& $w @flags
$c = $LASTEXITCODE
if ($c -eq -1978335216) { exit ${NO_WIDE} }
if (@(-1978335189, -1978335135) -contains $c) { 'OK: already installed'; exit 0 }
if ($c -eq -1978334967) { exit 3010 }
exit $c`;
const READY = {
  mfp: { title: 'Media Feature Pack', as: 'admin', script: `$ed = (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion').EditionID
if ($ed -cnotmatch 'N$') { "OK: Windows $ed already has the media files"; exit 0 }
$cap = Get-WindowsCapability -Online -Name 'Media.MediaFeaturePack~~~~0.0.1.0'
if ($cap.State -eq 'Installed') { 'OK: already installed'; exit 0 }
Add-WindowsCapability -Online -Name $cap.Name | Out-Null
'OK: installed'
exit 3010` },
  // Тези две ги върши самата клиентска програма (client/tools.cjs), script е само обяснението за човека. Номерът и паролите на Desk идват сами при -admin (client/desk.cjs); вкъщи — за 24 часа след „Да“.
  desk: { title: 'Pupikes-Desk', as: 'user', tool: 'desk', script: `Отваря Pupikes-Desk, за да може клубът да ти помогне на екрана.
Ако я няма, първо сваля и инсталира Pupikes-Manager от pupikes.app (с него идва и Pupikes-Desk).
С „Да“ клубът получава номера и паролите на Pupikes-Desk и за 1 седмица може да вижда и управлява екрана ти. Искаш да спреш по-рано: затвори Pupikes-Desk от иконата до часовника.

Открывает Pupikes-Desk, чтобы клуб мог помочь вам на экране.
Если её нет, сначала скачивает и устанавливает Pupikes-Manager с pupikes.app (Pupikes-Desk внутри).
Нажимая «Да», вы передаёте клубу номер и пароли Pupikes-Desk: в течение 1 недели клуб может видеть ваш экран и управлять им. Хотите остановить раньше — закройте Pupikes-Desk через значок возле часов.` },
  manager: { title: 'Pupikes-Manager', as: 'user', tool: 'manager', script: `Сваля и инсталира Pupikes-Manager от pupikes.app, заедно с програмите в него (Pupikes-Desk, SendTo, Chat, Organizer и други).

Скачивает и устанавливает Pupikes-Manager с pupikes.app вместе с программами в нём (Pupikes-Desk, SendTo, Chat, Organizer и другие).` },
  shot: { title: '📷', as: 'user', tool: 'shot', script: '📷' },      // вкъщи човекът приема всяка снимка; в залата вижда съобщение, че е направена
  open: { title: 'Pupikes', as: 'user', tool: 'open', script: 'Pupikes' },
  start: { title: 'Pupikes', as: 'user', tool: 'open', bring: true, script: 'Pupikes' },      // като open, но за много компютри: изключеният я пуска по-късно, а липсващата програма първо се инсталира
  update: { title: 'Pupikes', as: 'user', tool: 'update', script: 'Pupikes' },      // apps: имената на програмите; какво пише на човека вкъщи — client/main.cjs
  // Pupikes-AI: aiask връща какъв е компютърът и кои модели стават; aiset инсталира избрания от администратора
  aiask: { title: 'Pupikes-AI ?', as: 'user', tool: 'ai', ai: { do: 'info' }, script: 'Pupikes-AI: info' },
  restart: { title: 'Restart', as: 'admin', free: true, script: `shutdown.exe /r /t 60 /c "Pupikes-Club: restart"` },
  shutdown: { title: 'Shutdown', as: 'admin', free: true, now: true, script: `shutdown.exe /s /t 60 /c "Pupikes-Club: shutdown"` },      // now: само за включените в момента; иначе компютърът би угаснал при следващото пускане
};

// Команда на друг език остава четима вътре в PowerShell: човекът вкъщи трябва да вижда какво приема.
const asText = (s) => "@'\n" + s + "\n'@";
const WRAP = {
  bash: (s) => `$f = Join-Path $PSScriptRoot 'club.sh'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, ($t -replace "\`r", '') + "\`n", (New-Object Text.UTF8Encoding $false))\n$b = @("$env:ProgramFiles\\Git\\bin\\bash.exe", "$env:LOCALAPPDATA\\Programs\\Git\\bin\\bash.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1\nif (-not $b) { 'Git Bash is not installed (winget: Git.Git)'; exit 127 }\n& $b ($f -replace '\\\\', '/')\nexit $LASTEXITCODE`,
  cmd: (s) => `$f = Join-Path $PSScriptRoot 'club.cmd'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, "@echo off\`r\`nchcp 65001 >nul\`r\`n" + ($t -replace "\`r?\`n", "\`r\`n") + "\`r\`n", (New-Object Text.UTF8Encoding $false))\n& "$env:SystemRoot\\System32\\cmd.exe" /d /c $f\nexit $LASTEXITCODE`,
  reg: (s) => `$f = Join-Path $PSScriptRoot 'club.reg'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, ($t -replace "\`r?\`n", "\`r\`n") + "\`r\`n", [Text.Encoding]::Unicode)\n& "$env:SystemRoot\\System32\\cmd.exe" /d /c "reg.exe import ""$f"" 2>&1"\nexit $LASTEXITCODE`,
};

// dism накрая пита „Да рестартирам ли?“ в скрит прозорец и чака вечно; с /norestart само казва, че трябва рестарт (3010)
const noAsk = (s) => s.replace(/^(?=.*\bdism(?:\.exe)?\b)(?=.*\/online\b)(?!.*\/norestart\b)(.*?\bdism(?:\.exe)?\b["']?)/gim, '$1 /norestart');

// Собствена команда в залата върви с празен вход: програма, която пита нещо в скрития прозорец, получава „няма отговор“, вместо да чака с часове.
// Преди изхода на всяка команда стои самата тя („> sfc /scannow“), а лентите с проценти се махат: връщат се само последните 4000 знака и те изместваха резултата.
// Прави се тук, а не в runner.ps1, за да важи и за компютрите, на които разрешението вече е дадено (wrap.ps1 го слага client/run/core.ps1).
const noInput = (s) => `$f = Join-Path $PSScriptRoot 'club-own.ps1'
$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(s, 'utf8').toString('base64')}'))
$er = $null; $a = [Management.Automation.Language.Parser]::ParseInput($t, [ref]$null, [ref]$er); $st = @(); if (-not $er -and -not $a.ParamBlock -and -not $a.BeginBlock -and -not $a.ProcessBlock -and -not $a.UsingStatements) { $st = @($a.EndBlock.Statements) }
if ($st.Count -gt 1) { for ($i = $st.Count - 1; $i -ge 0; $i--) { if ($st[$i] -isnot [Management.Automation.Language.PipelineAst]) { continue }; $n = ($st[$i].Extent.Text -split "[\r\n]")[0]; if ($n.Length -gt 90) { $n = $n.Substring(0, 90) + '...' }; $t = $t.Insert($st[$i].Extent.StartOffset, "'> " + ($n -replace "['\u2018\u2019\u201A\u201B]", "''") + "'; ") } }
[IO.File]::WriteAllText($f, $t, (New-Object Text.UTF8Encoding $true))
$null | & "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'wrap.ps1') $f | ForEach-Object { ("$_" -replace "\0", '') -split "\r" } | ForEach-Object -Begin { $pk = ''; $pl = '' } -Process { if ($_.Trim()) { $k = if ($_ -match '%') { '%' + ($_ -replace '[\\d\\s.,:=]', '') } else { '' }; if ($pk -and $k -ne $pk) { $pl }; $pk = $k; $pl = $_; if (-not $k) { $_ } } } -End { if ($pk) { $pl } }
exit $LASTEXITCODE`;

READY.crash = require('./crash-log.cjs'); READY.pcinfo = require('./quick.cjs'); READY.pcall = require('./pc-all.cjs');
const DW = require('./desk-service.cjs'), FW = require('./firewall.cjs'), INST = require('./install.cjs'), STUDY = require('./study.cjs');
// Само за компютрите, за които са дадени: таен код, избран модел или въпрос към точно този компютър. Другите могат да се пуснат и на останалите.
const OWNED = new Set(['work', 'files', 'aiset', 'aiask', 'hasapp', 'ls', 'pcinfo', 'pcall', 'crash', 'shot', 'open', 'update']), wide = (r) => !OWNED.has(r.preset);
const AUTO = new Set(['update', 'shot', 'open', 'deskwin', 'fw', 'crash', 'pcinfo', 'pcall', 'aiask', 'work', 'hasapp', 'ls']);
// Какво точно тръгва на компютъра: за готовите команди се показва истинското, а не само името им
const shown = (r) => (r.preset === 'update' ? 'Pupikes update:\n' + r.apps.join('\n') : r.preset === 'open' || r.preset === 'start' ? 'start ' + r.apps.join(', ') : r.preset === 'deskwin' ? r.script + '\n\n' + DW.script().replace(/'[A-Za-z0-9+\/=]{500,}'/, "'…'") : r.script);
// Отговорът на Pupikes-AI идва от друг компютър: взима се само каквото е с очаквания вид
const aiInfo = (log) => { try { const j = JSON.parse(log), s = (x, n = 80) => String(x == null ? '' : x).slice(0, n), num = (x) => Number(x) || 0; return { gpu: s(j.gpu), vram: num(j.vram), ram: num(j.ram), old: !!j.old, fixed: s(j.fixed, 2), disks: j.disks.slice(0, 26).map((d) => [s(d[0], 2), num(d[1]), s(d[2], 32)]), win: (Array.isArray(j.win) ? j.win : []).slice(0, 26).map((d) => s(d, 2)), have: j.have.slice(0, 40).map((x) => s(x)), best: Object.fromEntries(Object.entries(j.best).slice(0, 9).map(([k, v]) => [s(k, 12), s(v)])),
  models: j.models.slice(0, 40).filter((m) => /^[\w./:-]{3,80}$/.test(m[0])).map((m) => [m[0], s(m[1], 60), num(m[2]), s(m[3], 60), num(m[4]), s(m[5], 2)]) }; } catch { return null; } };
class Commands {
  constructor(server, key, gate) { this.S = server; this.key = key || (() => null); this.gate = gate || (() => '');      // gate: паролата за теглене на Pupikes-Manager; пътува само с командата, няма я в клиентската програма
    this.sent = new Map(); this.link = new Map(); }       // sent: код → { job, ws } от тази връзка
  get list() { return (this.S.store.runs = this.S.store.runs || []); }
  _pcs(kind) { return Object.values(this.S.store.computers).filter((c) => !c.virtual && (kind ? !c.admin && (c.kind === kind || (kind === 'both' && ['office', 'home'].includes(c.kind))) : (c.kind === 'office' || c.kind === 'home') && (!c.admin || (this.S.live.get(c.code) || {}).run))); }      // №1 е само при „избрани“: „всички офис“ никога не засяга компютъра на администратора
  _save() { this.S.saveStore(); this.S.onChange('list'); }
  _new(at = Date.now()) { return { s: 'wait', at, log: '', job: null }; }

  send({ preset, app, apps, keys, title, script, as, lang, group, codes, free, item, model, drive, good } = {}, ready) {
    if (!this.key()) return { ok: false, error: 'no-key' };
    if (preset === 'study') { const l = STUDY.pick(keys); if (!l.length) return { ok: false, error: 'empty' }; let o; for (const p of l) { o = this.send({ free, group, codes }, p); if (!o.ok) return o; } return o; }      // всеки пакет е отделна команда
    let r; if (ready) r = ready; else if (preset === 'inst') { r = INST.build(item); if (!r) return { ok: false, error: 'bad-app' }; if (r.app) r.script = WINGET(r.app, r.appVer); }
    else if (preset === 'app') { app = String(app || '').trim(); if (!APP.test(app)) return { ok: false, error: 'bad-app' }; r = { title: app, app, as: 'admin', script: WINGET(app) }; }
    else if (['update', 'open', 'start'].includes(preset)) { apps = [...new Set((Array.isArray(apps) ? apps : []).filter((x) => PROG.test(x) && !(preset === 'start' && /^Pupikes-Club-/.test(x))))].slice(0, 60); if (!apps.length) return { ok: false, error: 'empty' }; r = { preset, ...READY[preset], title: ({ open: '🖥 ', start: '▶ ' }[preset] || '⟳ ') + apps.join(', '), apps }; }
    else if (preset === 'aiset') { r = this._aiSet({ model, drive, codes }); if (!r) return { ok: false, error: 'bad-app' }; group = null; }
    else if (READY[preset]) r = { preset, ...READY[preset] };
    else if (preset === 'fw') r = { preset, title: 'Windows Firewall · Pupikes', as: 'admin', ver: FW.VER, script: FW.script() };
    else if (preset === 'deskwin') { const s = DW.load(); if (!s) return { ok: false, error: 'empty' }; r = { preset, title: 'Pupikes-Desk · Windows', as: 'admin', ver: s.ver, script: DW.ABOUT }; }
    else { script = String(script || '').replace(/\r\n?/g, '\n').trim(); if (lang !== 'reg') script = noAsk(script); if (!script || script.length > 100000) return { ok: false, error: 'empty' };
      if (lang === 'reg' && !/^(Windows Registry Editor Version 5\.00|REGEDIT4)/.test(script)) script = 'Windows Registry Editor Version 5.00\n\n' + script; const plain = script; if (WRAP[lang]) { if (/^'@/m.test(script)) return { ok: false, error: 'empty' }; script = WRAP[lang](script); }
      r = { ...(WRAP[lang] && { lang, plain }), title: String(title || '').trim().slice(0, 80) || plain.split('\n').find((x) => x.trim() && !/^Windows Registry/.test(x)).slice(0, 60), as: as === 'user' ? 'user' : 'admin', script }; if (good) r.good = true; }      // good: от „Добри команди“, резултатът излиза и там
    const every = group === 'all'; group = ['office', 'home', 'both'].includes(group) ? group : null;      // all: и компютърът на администратора
    const all = this._pcs(group).filter((c) => !r.now || this._on(c.code)), to = group || every ? all : all.filter((c) => (codes || []).includes(c.code)); if (!to.length) return { ok: false, error: 'nobody' };
    const run = { id: (this.S.store.runSeq = (this.S.store.runSeq || 0) + 1), ...r, free: free != null ? !!free : !!r.free, group, at: Date.now(), to: {} };
    for (const c of to) { run.to[c.code] = this._new(); this._bind(run, c.code); } this.list.push(run); this._trim(); this._save(); for (const c of to) this.deliver(c.code); return { ok: true, id: run.id, n: to.length };
  }
  // Само модел, който точно тези компютри са казали, че става за тях, и само диск, който имат.
  _aiSet({ model, drive, codes }) {
    const l = (codes || []).map((c) => (this.S.store.computers[c] || {}).ai), m = l.length && l[0] && l[0].models.find((x) => x[0] === model); drive = String(drive || '').toUpperCase();
    if (!m || !l.every((a) => a && a.models.some((x) => x[0] === model) && a.disks.some((d) => d[0] === drive))) return null;
    return { preset: 'aiset', title: 'Pupikes-AI · ' + m[1], as: 'user', tool: 'ai', ai: { do: 'install', model, drive }, script: `Pupikes-AI: ${m[1]}, ${m[2]} GB, ${drive}` };
  }
  // Какво има за ИИ на този компютър: последният му отговор и докъде е стигнало последното питане или инсталиране
  aiOf(code) { const c = this.S.store.computers[code], r = this.list.filter((x) => ['aiask', 'aiset'].includes(x.preset) && x.to[code]).pop(), t = r && r.to[code]; return { info: (c && c.ai) || null, run: t ? { id: r.id, do: r.preset, title: r.title, s: t.s, log: r.preset === 'aiask' && t.s === 'done' ? '' : t.log, at: t.at } : null }; }
  _on(code) { const l = this.S.live.get(code); return !!(l && l.online && l.ws); }
  // Команда „само сега“ важи за връзката, при която е дадена: прекъсне ли се, не се праща втори път.
  _bind(run, code) { if (run.now) this.link.set(run.id + ' ' + code, this.S.live.get(code).ws); }
  // Пазят се до 200 записа. Първо падат обновяванията и другите автоматични, командите на човека — последни.
  _trim() { const done = this.list.filter((r) => !Object.values(r.to).some((t) => OPEN.has(t.s))), old = [...done.filter((r) => AUTO.has(r.preset)), ...done.filter((r) => !AUTO.has(r.preset))]; while (this.list.length > 200 && old.length) this._cut(old.shift()); }
  // Маха запис; кой компютър вече има услугата на Desk се помни, за да не му се праща пак.
  _cut(r) { if (r.preset === 'fw') for (const [c, t] of Object.entries(r.to)) if (GOOD.has(t.s) && this.S.store.computers[c]) this.S.store.computers[c].fw = r.ver; if (r.preset === 'deskwin') for (const [c, t] of Object.entries(r.to)) if (GOOD.has(t.s) && this.S.store.computers[c]) this.S.store.computers[c].deskWin = r.ver; this.list.splice(this.list.indexOf(r), 1); }
  // Изчистване: auto = обновяванията и другите автоматични, иначе командите на човека. Чакащите и вървящите остават.
  clear({ auto } = {}) { const l = this.list.filter((r) => AUTO.has(r.preset) === !!auto && !Object.values(r.to).some((t) => OPEN.has(t.s))); for (const r of l) this._cut(r); this._save(); return { ok: true, n: l.length }; }
  // Кои още го нямат: от групата (и новите в нея) или от избраните тогава.
  missing(run) { return this._pcs(run.group).filter((c) => (!run.now || this._on(c.code)) && (run.group || run.to[c.code] || (c.was || []).some((w) => run.to[w])) && !(run.to[c.code] && (GOOD.has(run.to[c.code].s) || OPEN.has(run.to[c.code].s)))).map((c) => c.code); }
  again({ id, codes } = {}) {
    const run = this.list.find((r) => r.id === Number(id)); if (!run) return { ok: false, error: 'no-such-run' }; if (!this.key()) return { ok: false, error: 'no-key' };
    const have = new Set(this._pcs().map((c) => c.code)), to = (Array.isArray(codes) ? codes : this.missing(run)).filter((c) => have.has(c) && (wide(run) || run.to[c] || this.missing(run).includes(c)) && (!run.now || this._on(c)) && !(run.to[c] && OPEN.has(run.to[c].s))); if (!to.length) return { ok: false, error: 'nobody' };
    for (const c of to) { run.to[c] = this._new(); this._bind(run, c); } this._save(); for (const c of to) this.deliver(c); return { ok: true, n: to.length };
  }
  // Обновяване на програми на един компютър. -office се сменя отделно и чака клиентът да си тръгне; останалите не чакат.
  update({ code, apps } = {}) {
    const st = this.updates(code), own = 'Pupikes-Club-Client-office', all = (Array.isArray(apps) ? apps : []).filter((x) => !st[x] || !OPEN.has(st[x].s)), rest = all.filter((x) => x !== own); let r = { ok: true };
    if (rest.length) r = this.send({ preset: 'update', apps: rest, codes: [code] }); if (r.ok && all.includes(own)) r = this.send({ preset: 'update', apps: [own], codes: [code], free: true }); return r;
  }
  // Компютър в залата с Pupikes-Desk получава сам и частта ѝ за системните прозорци; за всяка версия веднъж, при грешка пак след ден.
  deskWin(code) {
    const c = this.S.store.computers[code], s = DW.load(); if (!s || !this.key() || !c || c.kind !== 'office' || c.virtual || c.admin || !(c.progs || []).some((x) => x.exe === 'Pupikes-Desk') || c.deskWin === s.ver) return null;
    const run = this.list.filter((r) => r.preset === 'deskwin').pop(), t = run && run.ver === s.ver && run.to[code];
    if (t && (OPEN.has(t.s) || GOOD.has(t.s) || t.s === 'stop' || Date.now() - t.at < 86400000)) return null;
    return run && run.ver === s.ver ? this.again({ id: run.id, codes: [code] }) : this.send({ preset: 'deskwin', codes: [code] });
  }
  // Компютър в залата получава сам разрешението в защитната стена: иначе Windows пита на екрана му, а там няма кой да отговори. Веднъж; при грешка пак след ден.
  firewall(code) {
    const c = this.S.store.computers[code]; if (!this.key() || !c || c.kind !== 'office' || c.virtual || c.admin || c.fw === FW.VER) return null;
    const run = this.list.filter((r) => r.preset === 'fw' && r.ver === FW.VER).pop(), t = run && run.to[code]; if (t && (OPEN.has(t.s) || GOOD.has(t.s) || t.s === 'stop' || Date.now() - t.at < 86400000)) return null;
    return run ? this.again({ id: run.id, codes: [code] }) : this.send({ preset: 'fw', codes: [code] });
  }
  // Скрийншот по искане: само на свързан компютър и само един наведнъж. Невзетата команда се маха, за да не снима по-късно.
  shot({ code } = {}) {
    const l = this.S.live.get(code), was = this.shotState(code); if (!l || !l.online) return { ok: false, error: 'offline' }; if (was && OPEN.has(was.s)) return { ok: true, id: was.id }; return this.send({ preset: 'shot', codes: [code] });
  }
  // Пуска програма на свързан компютър; чакаща не остава за после.
  open({ code, apps } = {}) {
    const l = this.S.live.get(code), st = this.updates(code, 'open'), x = (Array.isArray(apps) ? apps : [])[0]; if (!l || !l.online) return { ok: false, error: 'offline' }; if (st[x] && OPEN.has(st[x].s)) return { ok: true }; return this.send({ preset: 'open', apps: [x], codes: [code] });
  }
  // Логовете: изключен компютър ги праща, щом тръгне. Докато се чакат, втора команда не се дава.
  crash({ code } = {}) { const was = this.lastOf(code, 'crash'); return was && OPEN.has(was.s) ? { ok: true, id: was.id } : this.send({ preset: 'crash', codes: [code] }); }
  // Какво има на компютъра: за прозореца „Инсталирай“. Последният отчет остава при компютъра и след изчистване на списъка с команди.
  pcinfo({ code } = {}) { const was = this.lastOf(code, 'pcinfo'); return was && OPEN.has(was.s) ? { ok: true, id: was.id } : this.send({ preset: 'pcinfo', codes: [code] }); }
  // „Инсталирай всички“: характеристиките и какво работи сега. Само включените; вкъщи — само докато човекът е разрешил „Инсталация и наблюдение“.
  pcall({ codes } = {}) {
    const to = [...new Set(Array.isArray(codes) ? codes : [])].filter((c) => { const pc = this.S.store.computers[c], l = this.S.live.get(c), was = this.lastOf(c, 'pcall'); return pc && this._on(c) && l.run && !(was && OPEN.has(was.s)) && (pc.kind !== 'home' || l.run.watch > Date.now()); });
    return to.length ? this.send({ preset: 'pcall', codes: to }) : { ok: false, error: 'nobody' };
  }
  // seen: какво вече има на екрана (код → кога е прочетено); то не се праща втори път
  pcAll({ codes, seen } = {}) {
    const P = READY.pcall.parse, A = require('./has-app.cjs').parse, out = {}; for (const code of (Array.isArray(codes) ? codes : []).slice(0, 60)) { const c = this.S.store.computers[code]; if (!c) continue; const s = (seen && seen[code]) || [], go = (k) => { const t = this.lastOf(code, k); return t && { s: t.s, at: t.at, log: t.s === 'fail' ? t.log.slice(-300) : '' }; };
      out[code] = { run: go('pcall') || null, look: go('hasapp') || null, pw: this.powerOf(code), at: c.about ? c.about.at : 0, appsAt: c.apps ? c.apps.at : 0, ...(c.about && c.about.at !== s[0] && { d: P(c.about.log) }), ...(c.apps && c.apps.at !== s[1] && { apps: A(c.apps.log) }) }; } return out;
  }
  // Последното инсталиране от екрана „Инсталирай“ на този компютър
  // Последната пусната от „Добри команди“: докъде е на всеки избран компютър
  lastGood() { const r = this.list.filter((x) => x.good).pop(); return r ? { id: r.id, title: r.title, at: r.at, to: Object.entries(r.to).map(([code, t]) => ({ code, s: t.s, at: t.at, log: t.log })) } : null; }
  instOf(code) { const r = this.list.filter((x) => x.inst && x.to[code]).pop(), t = r && r.to[code]; return t ? { id: r.id, title: r.title, s: t.s, log: t.log, at: t.at } : null; }
  crashText(code) { const t = this.lastOf(code, 'crash'); return t && !OPEN.has(t.s) ? { s: t.s, at: t.at, log: t.log } : null; }
  shotState(code) { const r = this.list.filter((x) => x.preset === 'shot' && x.to[code]).pop(), t = r && r.to[code]; return t ? { id: r.id, s: t.s, log: t.log } : null; }
  // Последният „Стоп“ или „Рестарт“ от прозореца на компютъра.
  powerOf(code) { const r = this.list.filter((x) => ['restart', 'shutdown'].includes(x.preset) && x.to[code]).pop(), t = r && r.to[code]; return t ? { do: r.preset, s: t.s, at: t.at } : null; }
  lastOf(code, preset) { const r = this.list.filter((x) => x.preset === preset && x.to[code]).pop(), t = r && r.to[code]; return t ? { id: r.id, s: t.s, log: t.log, at: t.at } : null; }
  // Програма → докъде е стигнало последното ѝ обновяване на този компютър.
  updates(code, preset = 'update') { const out = {}; for (const r of this.list) if (r.preset === preset && r.apps && r.to[code]) for (const x of r.apps) { const t = r.to[code], bad = t.s === 'fail' && new RegExp('^OK: ' + x + ' ', 'm').test(t.log); out[x] = { s: bad ? 'done' : t.s, at: t.at, log: t.log }; } return out; }
  // Спира само каквото още не е тръгнало: започнатото на компютъра се довършва.
  stop({ id, codes } = {}) {
    const run = this.list.find((r) => r.id === Number(id)); if (!run) return { ok: false, error: 'no-such-run' }; let n = 0;
    for (const [c, t] of Object.entries(run.to)) if ((!codes || codes.includes(c)) && ['wait', 'need'].includes(t.s)) { t.s = 'stop'; t.at = Date.now(); n++; } this._save(); return { ok: true, n };
  }
  drop({ id } = {}) { const i = this.list.findIndex((r) => r.id === Number(id)); if (i < 0 || Object.values(this.list[i].to).some((t) => ['sent', 'run'].includes(t.s))) return { ok: false, error: 'running' }; this._cut(this.list[i]); this._save(); return { ok: true }; }

  // Изтриване на показаните с филтър: чакащата вече не тръгва. Ако на някой компютър е започнала, чакащите се спират, а записът остава, докато свърши.
  dropMany({ ids } = {}) {
    const want = new Set((Array.isArray(ids) ? ids : []).map(Number)), l = this.list.filter((r) => want.has(r.id)); let n = 0;
    for (const r of l) { const to = Object.values(r.to); if (!to.some((t) => ['sent', 'run'].includes(t.s))) { this._cut(r); n++; } else for (const t of to) if (['wait', 'need'].includes(t.s)) { t.s = 'stop'; t.at = Date.now(); } }
    this._save(); return { ok: true, n, left: l.length - n };
  }

  // Праща следващата чакаща команда; компютърът ги върши една по една. Само рестартът и изключването отиват веднага.
  deliver(code) {
    for (const r of this.list) if (['shot', 'open'].includes(r.preset) && r.to[code] && ['wait', 'sent'].includes(r.to[code].s) && Date.now() - r.at > (r.to[code].s === 'sent' ? 180000 : 60000)) r.to[code].s = 'stop';
    const c = this.S.store.computers[code], l = this.S.live.get(code); if (!c || c.virtual || !l || !l.online || !l.ws || !l.run || !this.key()) return;
    for (const r of this.list) { const t = r.now && r.to[code]; if (t && OPEN.has(t.s) && this.link.get(r.id + ' ' + code) !== l.ws) { t.s = t.s === 'run' ? 'done' : 'stop'; t.at = Date.now(); this._save(); } }
    const all = this.list.filter((r) => r.to[code]), mine = all.filter((r) => !POWER.has(r.preset)), flying = this.sent.get(code);
    for (const r of all) { const t = r.to[code], k = r.id + ' ' + code; if (!POWER.has(r.preset) || !['wait', 'need', 'sent', 'run'].includes(t.s) || (t.s !== 'wait' && t.s !== 'need' && this.link.get(k) === l.ws) || !this._may(r, t, c, l)) continue; this._push(r, t, c); this.link.set(k, l.ws); }
    if (flying && flying.ws === l.ws && mine.some((r) => r.to[code].job === flying.job && ['sent', 'run'].includes(r.to[code].s))) return;
    const next = mine.find((r) => ['sent', 'run'].includes(r.to[code].s)) || mine.find((r) => ['wait', 'need'].includes(r.to[code].s) && this._may(r, r.to[code], c, l));
    if (!next) return; this._push(next, next.to[code], c); this.sent.set(code, { job: next.to[code].job, ws: l.ws });
  }
  _may(r, t, c, l) {
    if (r.free && c.kind === 'office' && l.status === 'active') return false;                                 // чака клиентът да си тръгне
    if (this._as(r, t, c) === 'admin' && !l.run.admin) { if (t.s !== 'need') { t.s = 'need'; this._save(); } return false; } return true;
  }
  _push(next, t, c) {
    const code = c.code, now = Date.now();
    if (!t.job) t.job = next.id + '-' + crypto.randomBytes(8).toString('hex'); if (t.s !== 'run') t.s = 'sent'; t.at = now;
    this.S._send(code, { type: 'run', job: t.job, ...RS.sign(this.key(), { v: 1, job: t.job, code, title: next.title, script: c.kind === 'office' && !next.preset && !next.app && this._as(next, t, c) === 'admin' ? noInput(next.script) : next.preset === 'deskwin' ? DW.script() : next.script, ...(POWER.has(next.preset) && { power: next.preset }), ...(next.tool && { tool: next.tool, auth: this.gate() }), ...(next.apps && { apps: next.apps }), ...(next.bring && { bring: true }), ...(next.inst && { inst: next.inst }), ...(next.ai && { ai: next.ai }), ...(next.work && { work: next.work }), ...(next.files && { files: next.files }), as: this._as(next, t, c), exp: now + (next.now ? 3600000 : RS.DAY) }) }); this._save();
  }
  _as(run, t, c) { return t.as || (run.app && c.kind === 'home' ? 'user' : run.as); }
  result(code, m) {
    this.S._send(code, { type: 'run-ok', job: m.job, state: m.state });
    const run = this.list.find((r) => r.to[code] && r.to[code].job === m.job), t = run && run.to[code]; if (!t || !['run', 'done', 'reboot', 'fail', 'refused'].includes(m.state) || !OPEN.has(t.s)) return;
    t.at = Date.now(); t.log = String(m.log || '').slice(-4000);
    if (m.state === 'fail' && Number(m.code) === NO_WIDE && run.app && !t.as) { t.as = 'user'; t.job = null; t.s = 'wait'; }      // само за един потребител: слага се при влезлия
    else t.s = m.state;
    if (run.preset === 'pcinfo' && t.s === 'done' && this.S.store.computers[code]) this.S.store.computers[code].hw = { at: t.at, log: t.log };
    if (t.s === 'done' && { pcall: 1, hasapp: 1 }[run.preset] && this.S.store.computers[code]) { const P = run.preset === 'pcall' ? READY.pcall : require('./has-app.cjs'); if (P.parse(t.log)) this.S.store.computers[code][run.preset === 'pcall' ? 'about' : 'apps'] = { at: t.at, log: t.log }; else t.s = 'fail'; }
    if (run.preset === 'aiask' && t.s === 'done') { const a = aiInfo(t.log), c = this.S.store.computers[code]; if (a && c) c.ai = { at: t.at, ...a }; else t.s = 'fail'; }
    if (run.preset === 'aiset' && t.s === 'done') { const a = (this.S.store.computers[code] || {}).ai; if (a && !a.have.includes(run.ai.model)) a.have.push(run.ai.model); }
    this._save(); if (t.s !== 'run') this.deliver(code);
  }
  // Същият компютър след преинсталация: чакащото минава на новия му код, а станалото вече го няма на него.
  moved(was, code) { for (const r of this.list) if (r.to[was]) { if (OPEN.has(r.to[was].s)) r.to[code] = this._new(r.to[was].at); delete r.to[was]; r.lost = [...new Set([...(r.lost || []), code])]; } }
  view() {
    const good = new Set(require('./good.cjs').act(this.S.store).list.map((x) => x.script)), pcs = this._pcs().map((c) => { const l = this.S.live.get(c.code) || {}; return { code: c.code, kind: c.kind, admin: !!c.admin, name: this._name(c), online: !!l.online, run: l.online ? (l.run ? (l.run.admin ? 'ok' : 'need') : 'old') : null, fresh: c.since || null, ai: this.aiOf(c.code) }; }).sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.name.localeCompare(b.name, 'bg', { numeric: true }));
    return { key: !!this.key(), study: STUDY.LIST.map((p) => ({ key: p.key, title: p.title, size: p.size })), pcs, runs: this.list.slice().reverse().map((r) => ({ id: r.id, title: r.title, script: shown(r), auto: AUTO.has(r.preset), lang: r.lang || 'ps', plain: r.plain || r.script, own: !r.app && !r.preset, group: r.group, at: r.at, as: r.as, free: r.free, missing: this.missing(r), wide: wide(r), ...(!r.app && !r.preset && good.has(r.plain || r.script) && { saved: true }), ...(r.copy && { copy: { do: r.copy.do } }), to: Object.entries(r.to).map(([code, t]) => ({ code, s: t.s, at: t.at, log: t.log, ...(t.got && { got: t.got.n }) })) })) };
  }
  _name(c) { const l = this.S.live.get(c.code) || {}, his = this.S._bound(c.code).map(([u, s]) => s.name || u).join(', '); return '№' + (c.slot != null ? c.slot : c.seq) + ' ' + (c.name || his || l.host || c.host || ''); }
}
const preview = (item) => { const r = INST.build(item); return r && { title: r.title, script: r.app ? WINGET(r.app, r.appVer) : r.script }; };      // какво точно ще тръгне, преди да е пратено
// За телефона: списъкът пътува само когато нещо в него се е сменило; между това минават само процентите на тегленето
const STEP = /^(DOWNLOAD \d|INSTALL$)/;
const pack = (v, rev) => {
  const now = crypto.createHash('sha1').update(JSON.stringify(v, (k, x) => (x && typeof x === 'object' && typeof x.log === 'string' && STEP.test(x.log) ? { ...x, log: '%', at: 0 } : x))).digest('hex'); if (rev !== now) return { ...v, rev: now };
  const step = {}; for (const r of v.runs) for (const t of r.to) if (STEP.test(t.log)) step[r.id + ' ' + t.code] = t.log; for (const p of v.pcs) { const a = p.ai && p.ai.run; if (a && STEP.test(a.log)) step['ai ' + p.code] = a.log; } return { same: true, rev: now, step };
};
module.exports = { pack, preview, Commands, READY, NO_WIDE, PROG };
