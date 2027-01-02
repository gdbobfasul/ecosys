// Version: 1.0253
/* Обученията и инсталациите ги прави Pupikes-Install-n-Learn. Клиентската програма само го пуска, държи го пуснат и
   пренася съобщенията между него и програмата на администратора: Install-n-Learn ⇄ (само на този компютър) ⇄ клиентът ⇄ администраторът.
   Уроците идват разбъркани и подписани (shared/seal.cjs), клиентът не ги разчита. За работа без интернет ги пази шифровани с ключа на този
   Windows потребител (learn-courses.bin): копиран на друг компютър, файлът е безполезен.
   Клиентът само брои колко време е отворен урокът (learn-time.json) и го праща на администратора.
   Pupikes-Manager слага двете програми една до друга; ако Install-n-Learn липсва (дадена е само тази програма), след половин минута
   се тегли от pupikes.app и се слага тихо (get-learn.cjs); уроците и инсталациите чакат него.
   В залата затвореният Install-n-Learn се пуска пак сам. На домашен компютър и до -admin (own) остава затворен, докато човекът не го отвори
   или не дойде нова инсталация или примерен урок. */
'use strict';
const { app, safeStorage } = require('electron');
const { spawn, execFile } = require('child_process'), crypto = require('crypto'), fs = require('fs'), path = require('path'), WebSocket = require('ws');
const EXE = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs/pupikes-install-n-learn/Pupikes-Install-n-Learn.exe') : '';
const DOWN = new Set(['login-challenge', 'login-ok', 'login-fail', 'course-data', 'courses']), UP = new Set(['login', 'login-proof', 'logout', 'train-answer', 'task-result', 'lang']);

const getLearn = require('./get-learn.cjs'), auth = () => { try { return fs.readFileSync(path.join(__dirname, '../shared/pupikes-updater/update-auth.txt'), 'utf8').trim(); } catch { return ''; } };

// Зает файл (EBUSY: точно се обновява или антивирусната го проверява) хвърля веднага, а не като събитие error.
const launch = (exe, args, env, bad) => { try { const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env }); p.on('error', bad); p.unref(); } catch (e) { bad(e); } };
// Пуснат ли е Install-n-Learn (отворен от иконата или след обновяване): тогава трябва само да се свърже с нас.
const isRunning = (cb) => execFile('tasklist', ['/FI', 'IMAGENAME eq ' + path.basename(EXE), '/NH', '/FO', 'CSV'], { windowsHide: true, timeout: 10000 }, (e, out) => cb(!e && String(out).includes('"Pupikes-Install-n-Learn')));
// Докато инсталаторът още слага файловете, програмата не се пуска: на №7 излезе „ffmpeg.dll was not found“. 'none' = няма я, 'part' = не е цяла или току-що е сложена, 'ok'.
const PARTS = ['ffmpeg.dll', 'icudtl.dat', 'resources.pak', 'v8_context_snapshot.bin', 'vulkan-1.dll', 'resources/app.asar'];
// Обикновеното fs на Electron отваря app.asar още при statSync и го държи, докато програмата на клуба работи: инсталаторът не можеше да махне старата версия (код 2). original-fs само гледа.
const plain = process.versions.electron ? require('original-fs') : fs;
function whole(exe, now = Date.now()) {
  if (!exe || !plain.existsSync(exe)) return 'none';
  try { return [exe, ...PARTS.map((f) => path.join(path.dirname(exe), f))].every((f) => now - plain.statSync(f).ctimeMs > 15000) ? 'ok' : 'part'; } catch { return 'part'; }
}
module.exports = function learn({ home, own = false, running = isRunning, code, send, log, tell, t = (k) => k, onResult, start }) {
  let watching = 0;      // докога е режимът „Инсталация и наблюдение“: Install-n-Learn не пита преди инсталиране
  const token = crypto.randomBytes(18).toString('hex'); let ws = null, online = false, wantShow = false, busy = false, told = false, startedAt = 0, lesson = null, last = Date.now();
  const timeFile = path.join(app.getPath('userData'), 'learn-time.json'); let times = {}; try { times = JSON.parse(fs.readFileSync(timeFile, 'utf8')); } catch {}   // 'записване|ден' → { id, date, no, sec, sent }
  const cacheFile = path.join(app.getPath('userData'), 'learn-courses.bin'); let owner = null, lang = 'bg', dirty = false;      // owner: чии са уроците вкъщи
  const courses = new Map(), out = [], jobs = new Map();                  // jobs: одобрени инсталации без отговор
  try { const j = JSON.parse(safeStorage.decryptString(fs.readFileSync(cacheFile))); if (j.code === code) { owner = j.owner; lang = j.lang || lang; for (const m of j.list) courses.set(m.enrollment.id, m); } } catch {}
  const keepCourses = () => { if (!dirty) return; dirty = false; try { fs.writeFileSync(cacheFile, safeStorage.encryptString(JSON.stringify({ code, owner, lang, list: [...courses.values()] }))); } catch {} };
  const down = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  // Администраторът праща само уроците, които тук липсват или са сменени.
  const have = () => send({ type: 'have', owner: home ? owner : null, lang, vers: Object.fromEntries([...courses].map(([id, m]) => [id, m.ver])) });
  const flush = () => { while (online && out.length && send(out[0])) out.shift(); };
  const wss = new WebSocket.WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient: (i) => i.req.url === '/' + token && !i.req.headers.origin });
  wss.on('error', (e) => log('Install-n-Learn: ' + e.message));
  wss.on('connection', (w) => {
    if (ws) ws.close(); ws = w; closed = 0; told = false; log('Install-n-Learn е пуснат');
    down({ type: 'club', home, code }); down({ type: 'watch', until: watching });
    // Install-n-Learn казва кой е влязъл („запомни ме“); на друг човек уроците на предишния не се дават.
    const begin = (who) => {
      if (home && who !== owner) { send({ type: 'logout' }); courses.clear(); owner = who; dirty = true; }
      if (online) down({ type: 'welcome' }); for (const m of courses.values()) down(m);
    };
    for (const m of jobs.values()) down(m); if (wantShow) { wantShow = false; down({ type: 'show' }); }
    w.on('message', (b) => {
      let m; try { m = JSON.parse(b); } catch { return; }
      if (m.type === 'who') return begin(m.user || null);
      if (m.type === 'logout' && home) { courses.clear(); owner = null; dirty = true; }
      if (m.type === 'lang') { if (m.id == null) { if (m.lang === lang) return; lang = String(m.lang); dirty = true; } send(m); return; }
      if (m.type === 'busy') { busy = !!m.on; const l = m.lesson; lesson = l && Number.isInteger(l.id) && /^\d{4}-\d\d-\d\d$/.test(l.date) ? { id: l.id, date: l.date, no: Number(l.no) || null } : null; }
      else if (m.type === 'train-answer' || m.type === 'task-result') { if (m.type === 'task-result') { jobs.delete(m.taskId); onResult(m); } out.push(m); flush(); }
      else if (UP.has(m.type)) send(m);
    });
    w.on('close', () => { if (ws === w) { ws = null; busy = false; lesson = null; if (home || own) closed = Date.now(); } }); w.on('error', () => {});
  });
  // Време за обучение: брои се, докато урокът е на екрана; сън или спрян часовник не се броят. Праща се общото за деня, затова изгубено съобщение не пречи.
  const report = () => { for (const t of Object.values(times)) if (online && t.sec !== t.sent && send({ type: 'train-time', id: t.id, date: t.date, no: t.no, sec: Math.round(t.sec) })) t.sent = t.sec; };
  setInterval(() => {
    const now = Date.now(), d = (now - last) / 1000; last = now; if (!ws || !lesson || d <= 0 || d > 15) return;
    const k = lesson.id + '|' + lesson.date, t = times[k] = times[k] || { ...lesson, sec: 0, sent: 0 }; t.sec += d;
  }, 5000);
  setInterval(() => { report(); const old = Date.now() - 60 * 86400000; for (const k in times) if (times[k].sent === times[k].sec && Date.parse(times[k].date) < old) delete times[k]; try { fs.writeFileSync(timeFile, JSON.stringify(times)); } catch {} keepCourses(); }, 30000);
  const run = start || ((args) => {
    const w = whole(EXE); if (w !== 'ok') return w === 'part' ? 'part' : false;
    const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(PORTABLE_EXECUTABLE_|ELECTRON_|NODE_OPTIONS$|PL_)/i.test(k)) delete env[k];
    launch(EXE, args, env, (e) => log('Install-n-Learn: ' + e.message)); return true;      // зает файл: keep() опитва пак след 25 секунди
  });
  let partAt = 0, goneAt = 0, saidAt = 0, getting = false, tryAt = 0, closed = 0;                            // липсва от кога; тегли ли се; кога е следващият опит
  function fetchIt() {
    if (getting || Date.now() < tryAt || Date.now() - goneAt < 30000) return; getting = true; log('тегля Pupikes-Install-n-Learn');   // половин минута: може Pupikes-Manager точно сега да я слага
    getLearn({ dir: app.getPath('userData'), auth: auth() }).then(() => { log('Pupikes-Install-n-Learn е сложена'); getting = false; goneAt = startedAt = 0; keep(); }, (e) => { log('Pupikes-Install-n-Learn: ' + e.message); getting = false; tryAt = Date.now() + 600000; failJobs(); });
  }
  function failJobs() { for (const id of jobs.keys()) { const r = { type: 'task-result', taskId: id, status: 'failed', log: 'няма Pupikes-Install-n-Learn (сложи го от Pupikes-Manager)' }; jobs.delete(id); onResult(r); out.push(r); } flush(); }
  function keep() {
    if (ws || getting || !wss.address() || Date.now() - startedAt < 25000) return;
    if (closed) { if (Date.now() - closed > 10000) running((on) => { if (on && closed && !ws) { closed = 0; keep(); } }); return; }      // затворен от човека: не го пускаме, само се свързваме, ако пак е отворен
    startedAt = Date.now();
    const r = run(['--hidden', '--club=ws://127.0.0.1:' + wss.address().port + '/' + token]); if (r !== 'part') partAt = 0;
    if (r === 'part') { startedAt = 0; partAt = partAt || Date.now(); if (Date.now() - partAt < 180000) return; }      // след три минути още не е цяла: инсталирането е прекъснато и се слага наново
    else if (r) return;
    if (!told) { told = true; log('Pupikes-Install-n-Learn липсва'); }
    goneAt = goneAt || Date.now(); if (wantShow && Date.now() - saidAt > 600000) { saidAt = Date.now(); tell(t('learn')); }
    fetchIt(); if (!getting && Date.now() < tryAt) failJobs();
  }
  wss.on('listening', keep); setInterval(keep, 5000);
  return {
    // Връща true, ако съобщението е за Install-n-Learn.
    onMsg(m) {
      if (!DOWN.has(m.type)) return false;
      if (m.type === 'course-data') courses.set(m.enrollment.id, m); else if (m.type === 'courses') { for (const id of courses.keys()) if (!m.ids.includes(id)) courses.delete(id); }
      if (m.type === 'login-ok') owner = m.user; dirty = true; down(m); return true;
    },
    // Курсистът влезе другаде ('other') или компютърът е освободен: Install-n-Learn излиза и не се вписва пак сама.
    loggedOut(why) { courses.clear(); owner = null; dirty = true; down({ type: 'login-fail', error: why || 'other' }); },
    online(on) { online = on; if (on) have(); down({ type: on ? 'welcome' : 'away' }); if (on) { flush(); setTimeout(report, 3000); } },
    install(m) { jobs.set(m.id, m); down(m); if (!ws) { closed = startedAt = 0; keep(); } },
    wake() { if (closed) { closed = startedAt = 0; keep(); } },              // нов примерен урок
    watch(until) { watching = until; down({ type: 'watch', until }); },
    open() { if (ws) down({ type: 'show' }); else { wantShow = true; closed = startedAt = 0; keep(); } },
    busy: () => busy || jobs.size > 0,
    missing: () => !ws && !fs.existsSync(EXE)                                 // още я няма на компютъра: тегля се сама
  };
};
module.exports.launch = launch; module.exports.whole = whole;
