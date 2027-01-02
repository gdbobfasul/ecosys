// Version: 1.0252
/* Командите на администратора на този компютър. Вкъщи и в залата: без въпроси, чрез задача на Windows с администраторски права
   (run/runner.ps1), разрешена веднъж при инсталирането. Вкъщи важи 1 седмица (watch.cjs), после се иска пак веднъж. Една по една; резултатът чака, докато клубът го приеме. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn } = require('child_process'), RS = require('../shared/run-sign.cjs');
const HERE = path.join(__dirname, 'run'), TASK = 'PupikesClubRunner', LIMIT = 120, SYS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), PS = path.join(SYS, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const BASE = path.join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files', 'PupikesClub');
const text = (n) => fs.readFileSync(path.join(HERE, n), 'utf8').replace(/^\ufeff/, ''), bom = (s) => Buffer.from('\ufeff' + s, 'utf8'), b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex'), VER = 1;      // сменя се само ако старото разрешение вече не върши работа: тогава на всеки компютър пак трябва „Да“
const run = (exe, args) => new Promise((ok) => { const p = spawn(exe, args, { windowsHide: true, stdio: 'ignore' }); p.once('error', () => ok(-1)); p.once('exit', (c) => ok(c)); });
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plc-')), gone = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} };
const enc = (s) => Buffer.from(s, 'utf16le').toString('base64'), q = (s) => "'" + String(s).replace(/'/g, "''") + "'", DECLINED = 1223;

// С права на администратор: Windows пита. Файлът се проверява по отпечатък след въпроса, за да не бъде подменен междувременно.
async function elevated(script) {
  const d = temp(), f = path.join(d, 'x.ps1'), b = bom(script); fs.writeFileSync(f, b);
  const boot = `$b=[IO.File]::ReadAllBytes(${q(f)});$h=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-','').ToLower();if($h -cne '${sha(b)}'){exit 9};& ([scriptblock]::Create([Text.Encoding]::UTF8.GetString($b,3,$b.Length-3)));exit $LASTEXITCODE`;
  const outer = `try{$p=Start-Process ${q(PS)} -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${enc(boot)}';$null=$p.Handle}catch{exit ${DECLINED}};$p.WaitForExit();exit $p.ExitCode`;
  try { return await run(PS, ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc(outer)]); } finally { gone(d); }
}
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '')); } catch { return null; } };
const LOST = { code: 1, log: 'INTERRUPTED' };

async function asUser(script, minutes = LIMIT) {
  const d = temp(), res = path.join(d, 'res.json'), f = path.join(d, 'go.ps1');
  fs.writeFileSync(f, bom(`${text('core.ps1')}\nSave-Club (Invoke-Club ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(script)}'))) ${q(d)} ${minutes}) ${q(res)}\n`));
  try { await run(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f]); return read(res) || LOST; } finally { gone(d); }
}
async function asAdminHome(script) {
  const d = temp(), res = path.join(d, 'res.json');
  const c = await elevated(`${text('core.ps1')}
$d = "$env:SystemRoot\\Temp\\plc-${crypto.randomBytes(12).toString('hex')}"; New-Item -ItemType Directory $d | Out-Null
& "$env:SystemRoot\\System32\\icacls.exe" $d /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
$r = Invoke-Club ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(script)}'))) $d ${LIMIT}
Save-Club $r ${q(res)}; Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue; exit 0`);
  try { return c === DECLINED ? { declined: true } : read(res) || LOST; } finally { gone(d); }
}

// Рестарт и изключване: веднага, без опашката и без задачата на Windows; всеки потребител може да рестартира своя компютър. 1190 = вече е насрочено.
const POWER = { restart: '/r', shutdown: '/s' }, turn = async (what) => { const c = await run(path.join(SYS, 'shutdown.exe'), [POWER[what], '/f', '/t', '60', '/c', 'Pupikes-Club: ' + what]); return { code: c === 1190 ? 0 : c, log: c && c !== 1190 ? 'shutdown.exe ' + c : '' }; };

module.exports = ({ home, code, pub, send, log = () => {}, file, confirm, trusted = () => false, base = BASE, start = () => run(path.join(SYS, 'schtasks.exe'), ['/run', '/tn', TASK]), lift = asAdminHome, tools = null, poll = 2000, pick = 180000, power = turn, holdMs = 300000 }) => {
  // st.todo: { job → съобщението, както е дошло }, st.out: неприети резултати, st.done: приключени номера
  const st = Object.assign({ todo: {}, going: null, out: {}, done: [] }, read(file) || {}); let busy = false;
  const save = () => { try { fs.writeFileSync(file + '.tmp', JSON.stringify(st)); fs.renameSync(file + '.tmp', file); } catch (e) { log('команди, запис: ' + e.message); } };
  const setupOk = () => { const j = read(path.join(base, 'runner.json')); return !!(j && j.code === code && j.ver === VER && j.mod === mod().mod && (!home || Number(j.until) > Date.now())); };      // вкъщи разрешението е със срок
  const mod = () => { const std = (s) => Buffer.from(s, 'base64url').toString('base64'); return { mod: std(pub.n), exp: std(pub.e) }; };
  const say = (job, r) => { if (r.state !== 'run') { st.out[job] = r; save(); } send({ type: 'run-result', job, ...r }); };
  const verdict = (r) => (r.declined ? { state: 'refused', log: '' } : { state: r.late ? 'fail' : r.code === 0 ? 'done' : r.code === 3010 || r.code === 1641 ? 'reboot' : 'fail', code: r.code, log: (r.late ? 'TIMEOUT ' + LIMIT + ' min\n' : r.code && ![3010, 1641].includes(r.code) ? 'exit ' + r.code + '\n' : '') + (r.log || '') });
  function finish(job, r) { delete st.todo[job]; if (st.going === job) st.going = null; st.done = [...st.done.filter((x) => x !== job), job].slice(-300); say(job, r); log('команда ' + job + ': ' + r.state); }

  async function runner(job, m, again) {
    const res = path.join(base, 'out', job + '.json'); let was = read(res); if (was) return was;
    if (!setupOk()) return { code: 1, log: 'NO PERMISSION' };
    try { fs.writeFileSync(path.join(base, 'in', job + '.json'), JSON.stringify({ p: m.p, sig: m.sig })); } catch (e) { return { code: 1, log: 'in: ' + e.message }; }
    const c = await start(); if (c !== 0) { try { fs.unlinkSync(path.join(base, 'in', job + '.json')); } catch {} return { code: 1, log: 'task: ' + c }; }
    // Задачата на Windows взима файла веднага. Остане ли си там, не е тръгнала: казва се грешка, а не „изпълнява се“ с часове.
    // Времето се мери с брояч, а не с часовника: командата може да го свери и той да скочи с часове.
    const tick = () => performance.now(), file = path.join(base, 'in', job + '.json'), t0 = tick(); let taken = !!again;
    let step = '';
    for (const end = t0 + (LIMIT + 10) * 60000; tick() < end;) { if ((was = read(res))) return was;
      try { const s = fs.readFileSync(path.join(base, 'out', job + '.txt'), 'utf8').trim(); if (s !== step && /^(DOWNLOAD \d+ \d+ \d+ \d+|INSTALL)$/.test(s)) { step = s; send({ type: 'run-result', job, state: 'run', log: s }); } } catch {}      // докъде е свалянето; има го само при „Инсталирай“
      if (!taken) { if (!fs.existsSync(file)) taken = true; else if (tick() - t0 > pick) { try { fs.unlinkSync(file); return { code: 1, log: 'NOT STARTED' }; } catch { taken = true; } } }
      await new Promise((r) => setTimeout(r, poll)); } return { code: 1, late: true, log: '' };
  }
  // Насрочен е рестарт: следващата команда чака компютъра да се върне, за да не бъде прекъсната инсталация по средата. Отменен ли е рестартът, продължава след 5 минути.
  let hold = false; const holdOn = () => { hold = true; setTimeout(() => { hold = false; work(); }, holdMs).unref(); };
  async function work() {
    if (busy || hold) return; busy = true;
    try {
      for (let job; !hold && (job = Object.keys(st.todo)[0]);) {
        const m = st.todo[job], again = st.going === job, r = RS.open(pub, code, m), office = !home;
        if (again && r.job && ['update', 'ai', 'work', 'files'].includes(r.job.tool) && !((st.more = st.more || {})[job] >= 2)) st.more = { [job]: (st.more[job] || 0) + 1 };      // обновяването е безопасно да продължи: вече сменените програми се прескачат, а моделът на ИИ се сваля оттам, докъдето е стигнал
        else if (again && !(office && r.job && r.job.as === 'admin')) { finish(job, verdict(LOST)); continue; }        // програмата е спряла по средата: не се пуска втори път сама
        if (r.error && !again) { finish(job, { state: 'fail', code: 1, log: { sign: 'BAD SIGNATURE', other: 'OTHER COMPUTER', clock: 'CLOCK' }[r.error] }); continue; }
        if (home) { const yes = await confirm(r.job); if (yes === null) return void setTimeout(work, 60000).unref(); if (!yes) { finish(job, { state: 'refused', log: '' }); continue; } }      // null: в момента е отворен друг въпрос
        st.going = job; save(); say(job, { state: 'run' }); let x;
        try { x = r.job && r.job.tool ? (tools && tools[r.job.tool] ? await tools[r.job.tool](String(r.job.auth || ''), r.job, (log) => send({ type: 'run-result', job, state: 'run', log })) : { code: 1, log: 'OLD VERSION' }) : r.job && r.job.as === 'user' ? await asUser(r.job.script) : home && !(trusted() && setupOk()) ? await lift(r.job.script) : await runner(job, m, again); } catch (e) { x = { code: 1, log: e.message }; }
        finish(job, verdict(x));
      }
    } finally { busy = false; }
  }
  // Връща true, ако командата е рестарт или изключване и вече е поета. Заседналата команда отпред остава и продължава след рестарта.
  const now = new Set();
  function urgent(job, m) {
    if (now.has(job)) return true; const r = RS.open(pub, code, m); if (r.error || !r.job || !Object.hasOwn(POWER, String(r.job.power))) return false; now.add(job);
    (async () => {
      try { if (home) { let yes; while ((yes = await confirm(r.job)) === null) await new Promise((ok) => setTimeout(ok, 60000).unref()); if (!yes) return finish(job, { state: 'refused', log: '' }); }
        send({ type: 'run-result', job, state: 'run' }); const x = await power(r.job.power); if (x.code === 0) holdOn(); finish(job, verdict(x)); } catch (e) { finish(job, verdict({ code: 1, log: e.message })); } finally { now.delete(job); }
    })(); return true;
  }
  if (Object.keys(st.todo).length) setTimeout(work, 3000);
  return {
    can: () => ({ v: 1, admin: home || setupOk() }), ready: () => home || setupOk(), busy: () => busy,
    online() { for (const [job, r] of Object.entries(st.out)) send({ type: 'run-result', job, ...r }); },
    onMsg(m) {
      if (m.type === 'run-ok') { if (st.out[m.job] && st.out[m.job].state === m.state) { delete st.out[m.job]; save(); } return true; }
      if (m.type !== 'run') return false; const job = String(m.job || ''); if (!RS.JOB.test(job)) return true;
      if (st.out[job]) say(job, st.out[job]); else if (st.done.includes(job)) send({ type: 'run-result', job, state: 'fail', log: 'ALREADY RUN' }); else if (st.going === job) { st.todo[job] = { p: m.p, sig: m.sig }; send({ type: 'run-result', job, state: 'run' }); }
      else if (!urgent(job, m)) { st.todo[job] = { p: m.p, sig: m.sig }; save(); work(); } return true;
    },
    // Едно „Да“ на компютър в залата. Връща true, ако вече е разрешено.
    async setup(until) {
      const json = JSON.stringify({ ver: VER, code, ...mod(), ...(home && { until }) }), files = ['core.ps1', 'runner.ps1'].map((n) => `${q(n)}=${q(bom(text(n)).toString('base64'))}`).join(';');
      const c = await elevated(`$Base = ${q(base)}; $Files = @{${files}}; $Json = ${q(json)}\n${text('setup.ps1')}`); log('разрешение за команди: ' + (setupOk() ? 'да' : 'не (' + c + ')')); return setupOk();
    },
  };
};
module.exports.asUser = asUser; module.exports.BASE = BASE;
// При деинсталиране на Client-office: маха задачата и папката ѝ.
module.exports.remove = async () => { if (fs.existsSync(path.join(BASE, 'runner.json'))) await elevated(`Unregister-ScheduledTask -TaskName '${TASK}' -Confirm:$false -ErrorAction SilentlyContinue\nRemove-Item -LiteralPath ${q(BASE)} -Recurse -Force -ErrorAction SilentlyContinue\nexit 0`); };
