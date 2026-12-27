// Version: 1.0252
/* Команди и настройки до компютрите: всички офис, всички домашни или избрани. Компютърът се познава по уникалния си код (PK-…).
   Всеки компютър си има свое състояние. Изключеният чака и получава командата, щом се свърже; грешка на един не спира останалите.
   Пускането наново е само за тези, при които не е станало (преинсталиран, нов, грешка), или за един избран.
     wait чака · sent пратена · run изпълнява се · done стана · reboot стана, чака рестарт · fail грешка · refused отказано вкъщи
     need в залата още няма разрешение за администраторски команди · stop спряна */
'use strict';
const crypto = require('crypto'), RS = require('../shared/run-sign.cjs');
const OPEN = new Set(['wait', 'sent', 'run', 'need']), GOOD = new Set(['done', 'reboot']), NO_WIDE = 77;       // 77: програмата няма инсталатор за целия компютър
const PROG = /^Pupikes[\w-]{0,60}$/;
const APP = /^[A-Za-z0-9][\w+-]*(\.[\w+-]+)+$/;

const WINGET = (id) => `$id = '${id}'
$flags = @('install', '-e', '--id', $id, '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements')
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
  // Тези две ги върши самата клиентска програма (client/tools.cjs), script е само обяснението за човека. Номера и паролата на Desk ги казва той.
  desk: { title: 'Pupikes-Desk', as: 'user', tool: 'desk', script: `Отваря Pupikes-Desk, за да може клубът да ти помогне на екрана.
Ако я няма, първо сваля и инсталира Pupikes-Manager от pupikes.app (с него идва и Pupikes-Desk).
Клубът вижда екрана ти едва след като му кажеш номера и паролата от Pupikes-Desk.

Открывает Pupikes-Desk, чтобы клуб мог помочь вам на экране.
Если её нет, сначала скачивает и устанавливает Pupikes-Manager с pupikes.app (Pupikes-Desk внутри).
Клуб увидит ваш экран только после того, как вы назовёте номер и пароль из Pupikes-Desk.` },
  manager: { title: 'Pupikes-Manager', as: 'user', tool: 'manager', script: `Сваля и инсталира Pupikes-Manager от pupikes.app, заедно с програмите в него (Pupikes-Desk, SendTo, Chat, Organizer и други).

Скачивает и устанавливает Pupikes-Manager с pupikes.app вместе с программами в нём (Pupikes-Desk, SendTo, Chat, Organizer и другие).` },
  shot: { title: '📷', as: 'user', tool: 'shot', script: '📷' },      // вкъщи човекът приема всяка снимка; в залата вижда съобщение, че е направена
  open: { title: 'Pupikes', as: 'user', tool: 'open', script: 'Pupikes' },
  update: { title: 'Pupikes', as: 'user', tool: 'update', script: 'Pupikes' },      // apps: имената на програмите; какво пише на човека вкъщи — client/main.cjs
  restart: { title: 'Restart', as: 'admin', free: true, script: `shutdown.exe /r /t 60 /c "Pupikes-Club: restart"` },
};

// Команда на друг език остава четима вътре в PowerShell: човекът вкъщи трябва да вижда какво приема.
const asText = (s) => "@'\n" + s + "\n'@";
const WRAP = {
  bash: (s) => `$f = Join-Path $PSScriptRoot 'club.sh'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, ($t -replace "\`r", '') + "\`n", (New-Object Text.UTF8Encoding $false))\n$b = @("$env:ProgramFiles\\Git\\bin\\bash.exe", "$env:LOCALAPPDATA\\Programs\\Git\\bin\\bash.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1\nif (-not $b) { 'Git Bash is not installed (winget: Git.Git)'; exit 127 }\n& $b ($f -replace '\\\\', '/')\nexit $LASTEXITCODE`,
  cmd: (s) => `$f = Join-Path $PSScriptRoot 'club.cmd'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, "@echo off\`r\`nchcp 65001 >nul\`r\`n" + ($t -replace "\`r?\`n", "\`r\`n") + "\`r\`n", (New-Object Text.UTF8Encoding $false))\n& "$env:SystemRoot\\System32\\cmd.exe" /d /c $f\nexit $LASTEXITCODE`,
  reg: (s) => `$f = Join-Path $PSScriptRoot 'club.reg'\n$t = ${asText(s)}\n[IO.File]::WriteAllText($f, ($t -replace "\`r?\`n", "\`r\`n") + "\`r\`n", [Text.Encoding]::Unicode)\n& "$env:SystemRoot\\System32\\cmd.exe" /d /c "reg.exe import ""$f"" 2>&1"\nexit $LASTEXITCODE`,
};

class Commands {
  constructor(server, key, gate) { this.S = server; this.key = key || (() => null); this.gate = gate || (() => '');      // gate: паролата за теглене на Pupikes-Manager; пътува само с командата, няма я в клиентската програма
    this.sent = new Map(); }       // sent: код → { job, ws } от тази връзка
  get list() { return (this.S.store.runs = this.S.store.runs || []); }
  _pcs(kind) { return Object.values(this.S.store.computers).filter((c) => !c.virtual && !c.admin && (kind ? c.kind === kind : c.kind === 'office' || c.kind === 'home')); }
  _save() { this.S.saveStore(); this.S.onChange('list'); }
  _new(at = Date.now()) { return { s: 'wait', at, log: '', job: null }; }

  send({ preset, app, apps, title, script, as, lang, group, codes, free } = {}) {
    if (!this.key()) return { ok: false, error: 'no-key' };
    let r; if (preset === 'app') { app = String(app || '').trim(); if (!APP.test(app)) return { ok: false, error: 'bad-app' }; r = { title: app, app, as: 'admin', script: WINGET(app) }; }
    else if (preset === 'update' || preset === 'open') { apps = [...new Set((Array.isArray(apps) ? apps : []).filter((x) => PROG.test(x)))].slice(0, 60); if (!apps.length) return { ok: false, error: 'empty' }; r = { preset, ...READY[preset], title: (preset === 'open' ? '🖥 ' : '⟳ ') + apps.join(', '), apps }; }
    else if (READY[preset]) r = { preset, ...READY[preset] };
    else { script = String(script || '').replace(/\r\n?/g, '\n').trim(); if (!script || script.length > 100000) return { ok: false, error: 'empty' };
      if (lang === 'reg' && !/^(Windows Registry Editor Version 5\.00|REGEDIT4)/.test(script)) script = 'Windows Registry Editor Version 5.00\n\n' + script; const plain = script; if (WRAP[lang]) { if (/^'@/m.test(script)) return { ok: false, error: 'empty' }; script = WRAP[lang](script); }
      r = { ...(WRAP[lang] && { lang, plain }), title: String(title || '').trim().slice(0, 80) || plain.split('\n').find((x) => x.trim() && !/^Windows Registry/.test(x)).slice(0, 60), as: as === 'user' ? 'user' : 'admin', script }; }
    group = ['office', 'home'].includes(group) ? group : null;
    const all = this._pcs(group), to = group ? all : all.filter((c) => (codes || []).includes(c.code)); if (!to.length) return { ok: false, error: 'nobody' };
    const run = { id: (this.S.store.runSeq = (this.S.store.runSeq || 0) + 1), ...r, free: free != null ? !!free : !!r.free, group, at: Date.now(), to: {} };
    for (const c of to) run.to[c.code] = this._new(); this.list.push(run); this._trim(); this._save(); for (const c of to) this.deliver(c.code); return { ok: true, id: run.id, n: to.length };
  }
  _trim() { const old = this.list.filter((r) => !Object.values(r.to).some((t) => OPEN.has(t.s))); while (this.list.length > 100 && old.length) this.list.splice(this.list.indexOf(old.shift()), 1); }
  // Кои още го нямат: от групата (и новите в нея) или от избраните тогава.
  missing(run) { return this._pcs(run.group).filter((c) => (run.group || run.to[c.code] || (c.was || []).some((w) => run.to[w])) && !(run.to[c.code] && (GOOD.has(run.to[c.code].s) || OPEN.has(run.to[c.code].s)))).map((c) => c.code); }
  again({ id, codes } = {}) {
    const run = this.list.find((r) => r.id === Number(id)); if (!run) return { ok: false, error: 'no-such-run' }; if (!this.key()) return { ok: false, error: 'no-key' };
    const have = new Set(this._pcs().map((c) => c.code)), to = (Array.isArray(codes) ? codes : this.missing(run)).filter((c) => have.has(c) && !(run.to[c] && OPEN.has(run.to[c].s))); if (!to.length) return { ok: false, error: 'nobody' };
    for (const c of to) run.to[c] = this._new(); this._save(); for (const c of to) this.deliver(c); return { ok: true, n: to.length };
  }
  // Обновяване на програми на един компютър. -office се сменя отделно и чака клиентът да си тръгне; останалите не чакат.
  update({ code, apps } = {}) {
    const st = this.updates(code), own = 'Pupikes-Club-Client-office', all = (Array.isArray(apps) ? apps : []).filter((x) => !st[x] || !OPEN.has(st[x].s)), rest = all.filter((x) => x !== own); let r = { ok: true };
    if (rest.length) r = this.send({ preset: 'update', apps: rest, codes: [code] }); if (r.ok && all.includes(own)) r = this.send({ preset: 'update', apps: [own], codes: [code], free: true }); return r;
  }
  // Скрийншот по искане: само на свързан компютър и само един наведнъж. Невзетата команда се маха, за да не снима по-късно.
  shot({ code } = {}) {
    const l = this.S.live.get(code), was = this.shotState(code); if (!l || !l.online) return { ok: false, error: 'offline' }; if (was && OPEN.has(was.s)) return { ok: true, id: was.id }; return this.send({ preset: 'shot', codes: [code] });
  }
  // Пуска програма на свързан компютър; чакаща не остава за после.
  open({ code, apps } = {}) {
    const l = this.S.live.get(code), st = this.updates(code, 'open'), x = (Array.isArray(apps) ? apps : [])[0]; if (!l || !l.online) return { ok: false, error: 'offline' }; if (st[x] && OPEN.has(st[x].s)) return { ok: true }; return this.send({ preset: 'open', apps: [x], codes: [code] });
  }
  shotState(code) { const r = this.list.filter((x) => x.preset === 'shot' && x.to[code]).pop(), t = r && r.to[code]; return t ? { id: r.id, s: t.s, log: t.log } : null; }
  // Програма → докъде е стигнало последното ѝ обновяване на този компютър.
  updates(code, preset = 'update') { const out = {}; for (const r of this.list) if (r.preset === preset && r.apps && r.to[code]) for (const x of r.apps) { const t = r.to[code], bad = t.s === 'fail' && new RegExp('^OK: ' + x + ' ', 'm').test(t.log); out[x] = { s: bad ? 'done' : t.s, at: t.at, log: t.log }; } return out; }
  // Спира само каквото още не е тръгнало: започнатото на компютъра се довършва.
  stop({ id, codes } = {}) {
    const run = this.list.find((r) => r.id === Number(id)); if (!run) return { ok: false, error: 'no-such-run' }; let n = 0;
    for (const [c, t] of Object.entries(run.to)) if ((!codes || codes.includes(c)) && ['wait', 'need'].includes(t.s)) { t.s = 'stop'; t.at = Date.now(); n++; } this._save(); return { ok: true, n };
  }
  drop({ id } = {}) { const i = this.list.findIndex((r) => r.id === Number(id)); if (i < 0 || Object.values(this.list[i].to).some((t) => ['sent', 'run'].includes(t.s))) return { ok: false, error: 'running' }; this.list.splice(i, 1); this._save(); return { ok: true }; }

  // Праща следващата чакаща команда; компютърът ги върши една по една.
  deliver(code) {
    for (const r of this.list) if (['shot', 'open'].includes(r.preset) && r.to[code] && ['wait', 'sent'].includes(r.to[code].s) && Date.now() - r.at > (r.to[code].s === 'sent' ? 180000 : 60000)) r.to[code].s = 'stop';
    const c = this.S.store.computers[code], l = this.S.live.get(code); if (!c || c.virtual || c.admin || !l || !l.online || !l.ws || !l.run || !this.key()) return;
    const flying = this.sent.get(code), mine = this.list.filter((r) => r.to[code]);
    if (flying && flying.ws === l.ws && mine.some((r) => r.to[code].job === flying.job && ['sent', 'run'].includes(r.to[code].s))) return;
    const next = mine.find((r) => ['sent', 'run'].includes(r.to[code].s)) || mine.find((r) => { const t = r.to[code]; if (!['wait', 'need'].includes(t.s)) return false;
      if (r.free && c.kind === 'office' && l.status === 'active') return false;                                 // чака клиентът да си тръгне
      if (this._as(r, t, c) === 'admin' && !l.run.admin) { if (t.s !== 'need') { t.s = 'need'; this._save(); } return false; } return true; });
    if (!next) return; const t = next.to[code], now = Date.now();
    if (!t.job) t.job = next.id + '-' + crypto.randomBytes(8).toString('hex'); if (t.s !== 'run') t.s = 'sent'; t.at = now; this.sent.set(code, { job: t.job, ws: l.ws });
    this.S._send(code, { type: 'run', job: t.job, ...RS.sign(this.key(), { v: 1, job: t.job, code, title: next.title, script: next.script, ...(next.tool && { tool: next.tool, auth: this.gate() }), ...(next.apps && { apps: next.apps }), as: this._as(next, t, c), exp: now + RS.DAY }) }); this._save();
  }
  _as(run, t, c) { return t.as || (run.app && c.kind === 'home' ? 'user' : run.as); }
  result(code, m) {
    this.S._send(code, { type: 'run-ok', job: m.job, state: m.state });
    const run = this.list.find((r) => r.to[code] && r.to[code].job === m.job), t = run && run.to[code]; if (!t || !['run', 'done', 'reboot', 'fail', 'refused'].includes(m.state) || !OPEN.has(t.s)) return;
    t.at = Date.now(); t.log = String(m.log || '').slice(-4000);
    if (m.state === 'fail' && Number(m.code) === NO_WIDE && run.app && !t.as) { t.as = 'user'; t.job = null; t.s = 'wait'; }      // само за един потребител: слага се при влезлия
    else t.s = m.state;
    this._save(); if (t.s !== 'run') this.deliver(code);
  }
  // Същият компютър след преинсталация: чакащото минава на новия му код, а станалото вече го няма на него.
  moved(was, code) { for (const r of this.list) if (r.to[was]) { if (OPEN.has(r.to[was].s)) r.to[code] = this._new(r.to[was].at); delete r.to[was]; r.lost = [...new Set([...(r.lost || []), code])]; } }
  view() {
    const pcs = this._pcs().map((c) => { const l = this.S.live.get(c.code) || {}; return { code: c.code, kind: c.kind, name: this._name(c), online: !!l.online, run: l.online ? (l.run ? (l.run.admin ? 'ok' : 'need') : 'old') : null, fresh: c.since || null }; }).sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.name.localeCompare(b.name, 'bg', { numeric: true }));
    return { key: !!this.key(), pcs, runs: this.list.slice().reverse().map((r) => ({ id: r.id, title: r.title, script: r.script, lang: r.lang || 'ps', plain: r.plain || r.script, own: !r.app && !r.preset, group: r.group, at: r.at, as: r.as, free: r.free, missing: this.missing(r), to: Object.entries(r.to).map(([code, t]) => ({ code, s: t.s, at: t.at, log: t.log })) })) };
  }
  _name(c) { const l = this.S.live.get(c.code) || {}, his = this.S._bound(c.code).map(([u, s]) => s.name || u).join(', '); return '№' + (c.slot != null ? c.slot : c.seq) + ' ' + (c.name || his || l.host || c.host || ''); }
}
module.exports = { Commands, READY, NO_WIDE, PROG };
