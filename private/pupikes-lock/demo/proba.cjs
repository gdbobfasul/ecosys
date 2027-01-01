// Version: 1.0252
/* Проба на Pupikes-Club-Manager: истинската програма на администратора с ИЗМИСЛЕН клуб.
   Данните са във временна папка и започват наново при всяко пускане; слуша само на този компютър;
   нищо не заключва, не инсталира и не пипа истинските данни. Пускане: start-proba.cmd */
'use strict';
const { app } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = path.join(os.tmpdir(), 'pupikes-club-proba'); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} fs.mkdirSync(path.join(dir, 'Pupikes-Lock'), { recursive: true });
app.commandLine.appendSwitch('lang', 'bg'); process.env.PL_BACKUP = path.join(dir, 'kopia');      // копията на пробата също са временни
app.setPath('appData', dir); app.setPath('userData', path.join(dir, 'Pupikes-Lock'));

const ENV = (() => { try { return fs.readFileSync(path.join(__dirname, '../../configs/.env'), 'utf8'); } catch { return ''; } })(), pass = (k, d) => ((ENV.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1] || '').trim() || d;
const ADMIN = pass('CLUB_ADMIN_PASS', '111111'), MOD = pass('CLUB_MOD_PASS', '222222');   // истинските са само в .env, не в git
if (!pass('CLUB_ADMIN_PASS')) { process.env.PL_SECRETS = path.join(dir, '.env'); fs.writeFileSync(process.env.PL_SECRETS, `CLUB_ADMIN_PASS=${ADMIN}\nCLUB_MOD_PASS=${MOD}\n`); }      // без истински .env: пробни пароли
const M = require('../shared/model.cjs'), T = require('../shared/trainings.cjs'); require('../shared/lan.cjs').announce = () => {};   // пробата не се обажда на истински компютри
const { LockServer } = require('../master/server.cjs'), WebSocket = require('ws');
const PORT = 7791, H = 3600 * 1000, P = LockServer.prototype, realStart = P.start;
const at = (d, h) => { const x = new Date(); x.setHours(h, 0, 0, 0); x.setDate(x.getDate() + d); return x.getTime(); };

// Без истински ИИ и инсталации.
P._ensureAI = () => Promise.resolve({ ok: true, started: false });
P._proposeInstall = P._proposeTorrent = function (t) { M.setTaskStatus(this.store, t.id, 'failed', 'това е проба: нищо не се инсталира'); this.saveStore(); this.onChange('list'); };

// Места №2–6 са свързани, №7 още не е, а последният е нов компютър, който чака да му изберат място.
const PCS = [['МАСА-2', 'Азамат', 2], ['МАСА-3', 'Мария', 1], ['МАСА-4', '', 0], ['МАСА-5', 'Бакыт', 3], ['МАСА-6', '', 0], ['НОВ-КОМПЮТЪР', '', 0]];
function seed(s) {
  PCS.forEach(([name, user], i) => { const code = 'PROBA-' + (i + 1); M.registerComputer(s, { code, host: name }); M.renameComputer(s, code, name); if (i < 5) M.assignComputer(s, code, 'office', i + 2); s.computers[code].user = user || null; });
  const learn = (n, course, period, place, names) => names.slice(0, n).forEach((name, i) => T.enroll(s, { name, user: course + (i + 1), pass: 'проба-' + i, course, period, place }, {}));
  learn(5, 'typing', 'm1', 'club', ['Айбек', 'Салтанат', 'Марат', 'Жылдыз', 'Руслан']); learn(3, 'english', 'y1', 'club', ['Анна', 'Борис', 'Чолпон']); learn(2, 'programming', 'y2', 'club', ['Эрлан', 'Диана']);
  const now = Date.now(), walk = (room, name, people, hours) => { const p = { room, name, people, hours, walkIn: true }, q = M.quoteRoom(s, p, now); if (q.ok) M.bookRoom(s, { ...p, paid: true, amount: q.booking.amount }, now); };
  walk('room3', 'Семейство Петрови', 4, 2); M.startWash(s, { machine: 1, name: 'Гүлнара', minutes: 120 }, now - 40 * 60000); M.recordPayment(s, { item: 'laundry', amount: 150, name: 'Гүлнара' });
  M.recordPayment(s, { item: 'printer', amount: 390, name: 'Анна — цветно × 13' });
  M.startJob(s, { worker: 1, name: 'Канат', phone: '0555 123456', what: 'pc:windows', device: 'лаптоп HP, бавен', minutes: 180, amount: 500 }, now - 50 * 60000); M.startJob(s, { worker: 1, name: 'Лена', what: 'app:heavy', device: 'Photoshop', minutes: 120, amount: 1000 }, now);
  const wash = (machine, d, h, minutes, name, half) => { const w = { room: 'wash', machine, fromTs: at(d, h), minutes, name }, q = M.quoteRoom(s, w, now); if (q.ok) M.bookRoom(s, { ...w, paid: true, amount: q.booking.amount, deposit: half ? Math.ceil(q.booking.amount / 2) : undefined }, now); };
  wash(1, 0, 18, 120, 'Анна', true); wash(2, 0, 17, 90, 'Борис'); wash(1, 1, 10, 120, 'Чолпон', true); wash(2, 1, 12, 180, 'Марат');
  s.feasts = [new Date(at(5, 12)).toLocaleDateString('sv')];                 // измислен празник след 5 дни
  const book = (room, d, h, hours, name, people, slot, pack) => {
    const p = { room, slot, name, people, fromTs: at(d, h), hours, pack }, now = Math.min(Date.now(), p.fromTs - H), q = M.quoteRoom(s, p, now);   // миналите часове са записани навреме
    if (q.ok) M.bookRoom(s, { ...p, paid: true, amount: q.booking.amount }, now);
  };
  for (const [d, h, n, name, slot] of [[0, 10, 2, 'Нурлан', 1], [0, 10, 3, 'Елена', 3], [0, 19, 3, 'Тимур', 1], [0, 18, 2, 'Айгерим', 3], [0, 20, 2, 'Данияр', 5], [0, 21, 1, 'Олег', 6], [1, 10, 2, 'Мария', 2], [1, 14, 4, 'Азамат', 1], [1, 17, 3, 'Нурлан', 4], [2, 12, 5, 'Тимур', 3], [3, 16, 2, 'Елена', 2]]) book('hall', d, h, n, name, 1, slot + 1);
  for (const [d, h, n, name, k, pack] of [[0, 9, 2, 'Семейство Иванови', 4], [0, 19, 3, 'Рожден ден — Айпери', 6], [1, 18, 4, 'Компания на Бакыт', 5, 'evening'], [3, 15, 2, 'Елена', 2], [5, 18, 6, 'Празник — Нурлан', 6, 'holidayEvening']]) book('room3', d, h, n, name, k, null, pack);
  for (const [d, h, n, name, k] of [[0, 10, 1, 'Тимур', 2], [0, 20, 2, 'Данияр', 4], [1, 16, 2, 'Азамат', 2], [2, 19, 3, 'Олег', 3], [4, 17, 2, 'Мария', 1]]) book('ps5', d, h, n, name, k);
}
// Измислен компютър в залата: брои платеното време и изпълнява бутоните на администратора.
function pc(i, hours) {
  const code = 'PROBA-' + (i + 1), ws = new WebSocket('ws://127.0.0.1:' + PORT); let left = hours * H / 1000 - i * 260, status = left > 0 ? 'active' : 'waiting'; if (left < 0) left = 0;
  const say = (type) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type, code, host: PCS[i][0], status, remainingSec: left, disks: [{ drive: 'C:', freeGB: 80, totalGB: 240 }, { drive: 'D:', freeGB: 410, totalGB: 930 }] })); };
  ws.on('open', () => say('hello')); ws.on('error', () => {});
  ws.on('message', (b) => { const m = JSON.parse(b);
    if (m.type === 'grant') { left = (m.add ? left : 0) + (m.sec || m.hours * 3600); status = left > 0 ? 'active' : status; } else if (m.type === 'extend') { left += m.sec; status = 'active'; } else if (m.type === 'lock') status = 'expired'; else if (m.type === 'unlock') status = 'active'; else return;
    say('status'); });
  setInterval(() => { if (status === 'active' && left > 0 && --left === 0) { status = 'expired'; say('status'); } else if (left % 5 === 0) say('status'); }, 1000);
}
P.start = function () { seed(this.store); this.store.computers.ADMIN.user = 'Нурбек'; this.store.computers.ADMIN.until = Date.now() + 75 * 60000; this.saveStore(); const r = realStart.call(this, PORT, '127.0.0.1'); this.wss.on('listening', () => PCS.forEach((x, i) => pc(i, x[2]))); return r; };

app.on('browser-window-created', (_e, w) => { w.on('page-title-updated', (e) => e.preventDefault()); w.maximize();
  w.webContents.once('did-finish-load', () => { w.setTitle('ПРОБА — Pupikes-Club-Manager (измислени данни). Парола: администратор ' + ADMIN + ', модератор ' + MOD); }); });
if (app.requestSingleInstanceLock()) require('../master/main.cjs'); else app.quit();
