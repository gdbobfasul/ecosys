// Version: 1.0253
/* ИИ без ограничения по команда от -admin. Работата я върши Pupikes-AI (club.cjs в нея), без прозорец: { do: 'info' } връща какъв е компютърът
   и кои модели стават за него; { do: 'install', model, drive } инсталира избрания. Няма ли я тук или е стара, първо се слага от сайта. */
'use strict';
const path = require('path'), { spawn } = require('child_process');
const APP = 'Pupikes-AI', MIN = '1.0.15';      // от тази версия нататък разбира командите

/** Пуска скрипт със самия Pupikes-AI.exe вместо Node. line(обект) за всеки ред с JSON. → { code, last } */
function asNode(exe, args, line = () => {}, { cwd, env = {}, raw } = {}) {
  return new Promise((ok, no) => {
    const e = { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' }; for (const k of Object.keys(e)) if (/^(PORTABLE_EXECUTABLE_|NODE_OPTIONS$|PL_|ELECTRON_NO)/i.test(k)) delete e[k];
    const p = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: cwd || path.dirname(exe), env: e }); let buf = '', bad = '', last = null;
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8'); p.stderr.on('data', (t) => { bad = (bad + t).slice(-2000); });
    p.stdout.on('data', (t) => { if (raw) raw(t); buf += t; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { try { last = JSON.parse(buf.slice(0, i)); line(last); } catch {} } });
    p.once('error', no); p.once('close', (code) => ok({ code, last, bad }));
  });
}
module.exports = ({ ensure, log = () => {}, start = asNode, now = Date.now }) => async (auth, job, note = () => {}) => {
  const q = (job && job.ai) || {};
  try {
    const p = await ensure(APP, MIN, auth, note), exe = path.join(p.dir, APP + '.exe'), script = path.join(p.dir, 'resources', 'app.asar', 'club.cjs');
    if (q.do === 'info') { const r = await start(exe, [script, 'info']); if (!r.last || !r.last.ok) throw new Error((r.last && (r.last.detail || r.last.error)) || r.bad || 'код ' + r.code); return { code: 0, log: JSON.stringify(r.last.ok) }; }
    if (q.do !== 'install') throw new Error('непозната задача');
    log('ИИ: слагам ' + q.model); let t0 = 0, a0 = 0, step = '';
    const r = await start(exe, [script, 'install', String(q.model), String(q.drive || '')], (x) => {
      if (!x.step) return; if (x.step !== step || !t0) { step = x.step; t0 = now(); a0 = x.a; }
      const mb = (n) => Math.round(n / 1048576), sec = (now() - t0) / 1000, left = x.a > a0 && sec > 0 ? Math.round((x.b - x.a) / ((x.a - a0) / sec)) : 0;
      note(x.b ? `DOWNLOAD ${mb(x.a)} ${mb(x.b)} ${Math.floor(100 * x.a / x.b)} ${left}` : 'INSTALL');
    });
    if (!r.last || !r.last.ok) throw new Error(r.last ? [r.last.error, r.last.detail].filter(Boolean).join(': ') : r.bad || 'код ' + r.code);
    return { code: 0, log: 'OK: ' + q.model };
  } catch (e) { return { code: 1, log: 'ERROR: ' + APP + ': ' + e.message }; }
};
Object.assign(module.exports, { asNode, APP, MIN });
