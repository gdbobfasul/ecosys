// Version: 1.0253
/* Команди до местния ИИ на този компютър (само в залата). Работната папка е на диска, избран в -admin: <диск>\Pupikes-AI
     komandi\<номер>.json    чакащите команди, изпълняват се една след друга; готовите отиват в komandi\gotovi
     danni\<номер>\          с какво да работи
     rezultati\<номер>\      каквото е събрал; връща се при администратора и тогава се чисти
     botove\<име>.cmd        ботовете като програми с параметри
     programa-<версия>\      скриптовете, Python и ботовете
   Всичко идва направо от компютъра на администратора; отпечатъците са в подписаната команда. След рестарт продължава оттам, докъдето е стигнал. */
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process'), BOX = require('../shared/box.cjs'), { APP, MIN } = require('./ai.cjs');
const ID = /^\d{1,9}$/, SHA = /^[0-9a-f]{64}$/, DISK = /^[A-Z]:$/, NAME = 'Pupikes-AI';
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, wipe = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
const go = (exe, W, prog, id) => new Promise((ok, no) => { const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|NODE_OPTIONS$|PL_|ELECTRON_NO)/i.test(k)) delete env[k]; const p = spawn(exe, [path.join(W, prog, 'deploy-scripts', 'ii-zadacha.mjs'), W, id], { cwd: W, env, detached: true, stdio: 'ignore', windowsHide: true }); p.once('error', no); p.once('spawn', () => { p.unref(); ok(); }); });

module.exports = ({ dir, send, ensure, link = require('../shared/link/index.cjs'), log = () => {}, start = go, every = 20000, now = Date.now, url, rootOf = (disk) => disk + '\\' + NAME }) => {
  const file = path.join(dir, 'ai-work.json'), st = Object.assign({ roots: [], exe: '' }, json(file)), seen = new Map(), tries = new Map(); let last = 0, busy = false, loading = '';
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(st)); fs.renameSync(file + '.tmp', file); }, ids = (d) => { try { return fs.readdirSync(d).map((x) => x.replace(/\.json$/, '')).filter((x) => ID.test(x)).sort((a, b) => a - b); } catch { return []; } };
  const cmdOf = (W, id) => json(path.join(W, 'komandi', id + '.json')), stateOf = (W, id) => json(path.join(W, 'rezultati', id, 'sastoyanie.json')), waiting = () => st.roots.flatMap((W) => ids(path.join(W, 'komandi')).map((id) => ({ W, id }))).sort((a, b) => a.id - b.id), whereIs = (id) => st.roots.find((W) => cmdOf(W, id) || fs.existsSync(path.join(W, 'rezultati', id)));
  function tell(force) {
    if (force) seen.clear(); const all = new Map(waiting().map((x) => [x.id, x.W])); for (const W of st.roots) for (const id of ids(path.join(W, 'rezultati'))) all.set(id, W);
    for (const [id, W] of all) { const s = { id, ...(stateOf(W, id) || { s: 'wait' }) }, k = JSON.stringify({ ...s, at: 0 }); if (seen.get(id) !== k) { seen.set(id, k); send({ type: 'ai-work', work: s }); } }
  }
  const finish = (W, id) => { const to = path.join(W, 'komandi', 'gotovi'); fs.mkdirSync(to, { recursive: true }); fs.renameSync(path.join(W, 'komandi', id + '.json'), path.join(to, id + '.json')); };
  // Първата чакаща команда се изпълнява; свърши ли, тръгва следващата
  async function look() {
    if (busy) return; busy = true; try {
      for (const { W, id } of waiting()) {
        if (id === loading) continue; const z = cmdOf(W, id), s = stateOf(W, id); if (!z) { finish(W, id); continue; } if (s && s.s !== 'run') { finish(W, id); continue; }
        if (s && alive(s.pid) && now() - s.at < 10 * 60000) { tries.delete(id); break; } const n = tries.get(id) || 0; if (n && now() - last < 60000) break;
        if (fs.existsSync(path.join(W, 'rezultati', id, 'stop')) || n >= 20) { fs.mkdirSync(path.join(W, 'rezultati', id), { recursive: true }); fs.writeFileSync(path.join(W, 'rezultati', id, 'sastoyanie.json'), JSON.stringify({ done: [], ...s, s: n >= 20 ? 'fail' : 'stop' })); finish(W, id); continue; }
        tries.set(id, n + 1); last = now(); try { await start(st.exe, W, z.programa, id); log('ИИ, команда ' + id + ': пусната'); } catch (e) { log('ИИ, команда ' + id + ': ' + e.message); } break;
      } tell();
    } finally { busy = false; }
  }
  const meter = (note) => { const t0 = now(); let t = 0; return (a, b) => { if (now() - t < 2000) return; t = now(); const mb = (x) => Math.round(x / 1048576), sec = (t - t0) / 1000; note(`DOWNLOAD ${mb(a)} ${mb(b)} ${Math.floor(100 * a / Math.max(1, b))} ${a && sec ? Math.round((b - a) / (a / sec)) : 0}`); }; };
  // Ботовете като програми: search-bot.cmd --query "…" --out rezultat.json
  function bots(W, prog) {
    const from = path.join(W, prog, 'botove'), to = path.join(W, 'botove'); wipe(to); fs.mkdirSync(to, { recursive: true });
    for (const d of fs.existsSync(from) ? fs.readdirSync(from) : []) { const b = json(path.join(from, d, 'bot.json')); if (!b || !/^[\w-]+$/.test(b.name) || !Array.isArray(b.run)) continue; const node = b.run[0] === 'node'; fs.writeFileSync(path.join(to, b.name + '.cmd'), `@echo off\r\nsetlocal\r\nchcp 65001 >nul\r\nset "PYTHONUTF8=1"\r\n${node ? 'set "ELECTRON_RUN_AS_NODE=1"\r\n' : ''}"${node ? st.exe : path.join(W, prog, 'python', 'python.exe')}" "${path.join(from, d, b.run[1])}" %*\r\n`); }
  }
  async function begin(w, auth, note) {
    if (!DISK.test(w.disk) || !SHA.test((w.kit || {}).sha) || !SHA.test((w.box || {}).sha)) throw new Error('непозната команда'); const p = await ensure(APP, MIN, auth, note), W = rootOf(w.disk), prog = 'programa-' + w.kit.sha.slice(0, 12); loading = w.id;
    try {
      for (const d of ['komandi', 'danni', 'rezultati']) fs.mkdirSync(path.join(W, d), { recursive: true }); st.exe = path.join(p.dir, APP + '.exe'); if (!st.roots.includes(W)) st.roots.push(W); save();
      if (!fs.existsSync(path.join(W, prog, 'gotovo'))) {      // същата версия вече я има тук → не се тегли пак
        const files = await BOX.unpack(await link.guest({ code: w.kit.code, sha: w.kit.sha, note: meter(note), url })); note('INSTALL'); wipe(path.join(W, prog)); BOX.write(path.join(W, prog), files); fs.writeFileSync(path.join(W, prog, 'gotovo'), '');
        const used = new Set([prog, ...waiting().map((x) => (cmdOf(x.W, x.id) || {}).programa)]); for (const d of fs.readdirSync(W)) if (/^programa-[0-9a-f]{12}$/.test(d) && !used.has(d)) try { wipe(path.join(W, d)); } catch {}
      }
      bots(W, prog); const box = await BOX.unpack(await link.guest({ code: w.box.code, sha: w.box.sha, note: meter(note), url })), z = JSON.parse(box.find((f) => f.name === 'komanda.json').data);
      if (String(z.id) !== w.id) throw new Error('непозната команда'); wipe(path.join(W, 'danni', w.id)); wipe(path.join(W, 'rezultati', w.id)); BOX.write(path.join(W, 'danni', w.id), box.filter((f) => f.name !== 'komanda.json'));
      fs.writeFileSync(path.join(W, 'komandi', w.id + '.json'), JSON.stringify({ ...z, programa: prog }, null, 1)); tries.delete(w.id);
    } finally { loading = ''; } setTimeout(() => look().catch(() => {}), 50); return 'OK: ' + W;
  }
  // Резултатът се връща по същия път. Свършената команда се маха оттук, щом администраторът я е получил.
  async function give(w, note) {
    const W = whereIs(w.id); if (!W) throw new Error('няма такава команда тук'); const R = path.join(W, 'rezultati', w.id), s = stateOf(W, w.id) || { s: 'wait' }, keep = (n) => !/\.tmp$/.test(n), done = new Set(s.done || []);
    const files = [...BOX.read(path.join(R, 'uroci-kopie'), 'uroci-kopie', (n) => keep(n) && (n === 'uroci-kopie/pics/credits.json' || !/^uroci-kopie\/[a-z0-9_]+\/[\w-]+\.json$/.test(n) || done.has(path.posix.basename(n, '.json'))) && !n.startsWith('uroci-kopie/.')), ...BOX.read(path.join(R, 'material'), 'material', keep), ...BOX.read(path.join(R, 'faylove'), 'faylove', (n) => keep(n) && BOX.okName(n)), ...['dnevnik.txt', 'otgovor.json'].filter((n) => fs.existsSync(path.join(R, n))).map((n) => ({ name: n, data: fs.readFileSync(path.join(R, n)) }))];
    await link.guest({ code: w.code, data: await BOX.pack(files), note: meter(note), url });
    if (w.end && !['run', 'wait'].includes(s.s)) { if (cmdOf(W, w.id)) finish(W, w.id); wipe(R); wipe(path.join(W, 'danni', w.id)); seen.delete(w.id); } return 'OK: ' + files.length;
  }
  async function halt(id) {
    const W = whereIs(id); if (!W || !cmdOf(W, id)) return; const R = path.join(W, 'rezultati', id); fs.mkdirSync(R, { recursive: true }); fs.writeFileSync(path.join(R, 'stop'), '');
    await new Promise((r) => setTimeout(r, Math.min(8000, every))); const s = stateOf(W, id); if (!s || (s.s === 'run' && !alive(s.pid))) fs.writeFileSync(path.join(R, 'sastoyanie.json'), JSON.stringify({ done: [], ...s, s: 'stop' })); await look(); tell();
  }
  const timer = setInterval(() => look().catch((e) => log('ИИ, команди: ' + e.message)), every); if (timer.unref) timer.unref();
  return {
    look, online() { tell(true); }, close() { clearInterval(timer); },
    async tool(auth, job, note = () => {}) {
      const w = (job && job.work) || {}; try {
        if (!ID.test(String(w.id))) throw new Error('непозната команда'); if (w.do === 'start') return { code: 0, log: await begin(w, auth, note) }; if (w.do === 'give') return { code: 0, log: await give(w, note) }; if (w.do === 'stop') { await halt(w.id); return { code: 0, log: 'OK' }; }
        throw new Error('непозната команда');
      } catch (e) { return { code: 1, log: 'ERROR: ' + e.message }; }
    }
  };
};
module.exports.NAME = NAME;
