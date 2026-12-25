// Version: 1.0252
/* 1000 курсисти наведнъж, на 15 езика и всички курсове: админският компютър да не блокира, повторното пускане да не тегли нищо. Пусни: node test/load.test.cjs [брой] */
'use strict';
const assert = require('assert'), crypto = require('crypto'), WebSocket = require('ws'), { LockServer } = require('../master/server.cjs'), LL = require('../shared/lesson-langs.cjs'), S = require('../shared/seal.cjs'), C = require('../shared/courses.cjs');
const N = Number(process.argv[2]) || 1000, k = crypto.generateKeyPairSync('ed25519'), key = k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), pub = k.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KIND = [['programming', 'y2'], ['programming', 'm3'], ['programming', 'm6'], ['english', 'm3'], ['english', 'y1'], ['italian', 'm3'], ['bulgarian', 'm3'], ['typing', 'm1'], ['ai', 'm1']], start = C.addDays(C.dateKey(new Date()), 1);
(async () => {
  const store = { computers: {}, groups: KIND.map(([course, period], i) => ({ id: i + 1, course, period, start, from: '10:00', to: '11:00', go: true })), groupSeq: 9, enrollments: [], enrollSeq: N };
  for (let i = 0; i < N; i++) { const g = store.groups[i % 9], code = 'PK-' + String(i).padStart(4, '0') + '-AAAA'; store.computers[code] = { code, seq: i + 10, name: '', host: '', kind: 'home', slot: null }; store.enrollments.push({ id: i + 1, name: 'К' + i, user: 'u' + i, course: g.course, period: g.period, place: 'home', group: g.id, slot: null, code, ts: 1, endTs: null, paid: 1, groupStart: start, from: '10:00', to: '11:00', go: true }); }
  const o = new LockServer({ store, lessons: false, places: true, signKey: () => key }).start(0, '127.0.0.1'); await new Promise((r) => o.wss.once('listening', r)); const url = 'ws://127.0.0.1:' + o.wss.address().port;
  let lag = 0, at = Date.now(); const lags = [], beat = setInterval(() => { const l = Date.now() - at - 20; lags.push(l); lag = Math.max(lag, l); at = Date.now(); }, 20); beat.unref();
  const run = async (vers) => { let got = 0, bytes = 0, sample = null; const T = Date.now(), cpu = process.cpuUsage(), V = {}, all = [];
    const go = (i) => { const code = 'PK-' + String(i).padStart(4, '0') + '-AAAA', ws = all[i] = new WebSocket(url); ws.on('error', () => setTimeout(() => go(i), 300)); ws.on('open', () => { ws.send(JSON.stringify({ type: 'hello', learn: 1, code, want: 'home', host: 'x' })); ws.send(JSON.stringify({ type: 'have', owner: null, lang: LL.CODES[i % 15], vers: vers ? vers[i] : {} })); });
      ws.on('message', (b) => { if (b.length < 4000 && !String(b).startsWith('{"type":"course-data"')) return; const m = JSON.parse(b); if (m.type !== 'course-data') return; got++; bytes += b.length; V[i] = { [m.enrollment.id]: m.ver }; if (i === 16) sample = m; }); };      // отказана връзка: пак след малко, като истинския клиент
    for (let i = 0; i < N; i++) { go(i); if (i % 50 === 49) await wait(5); }
    const until = Date.now() + 50000; while (Date.now() < until && (vers ? all.some((w) => w.readyState !== 1) || Date.now() - T < 3000 : got < N)) await wait(50); const sec = (Date.now() - T) / 1000, c = process.cpuUsage(cpu); if (vers) await wait(500);
    for (const w of all) w.terminate(); await wait(300); return { got, mb: bytes / 1e6, sec, cpu: (c.user + c.system) / 1e6 / sec, V, sample }; };
  let bad = 0; const check = (n, ok) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n); if (!ok) bad++; };
  const a = await run(null), l1 = lag, avg = lags.reduce((x, y) => x + y, 0) / lags.length; lag = 0;
  check(`${N} души наведнъж: получиха ${a.got}, ${a.mb.toFixed(1)} MB общо (${(a.mb * 1000 / N).toFixed(0)} KB на човек), за ${a.sec.toFixed(1)} сек`, a.got === N && a.mb / N < 0.25);
  check(`екранът не блокира: най-дълго забавяне ${l1} ms, средно ${avg.toFixed(0)} ms`, l1 < 1500 && avg < 60);
  const d = S.openCourse(pub, 'PK-0016-AAAA', a.sample); check('урокът е на избрания език, с материал само за следващите седмици', d.lang === LL.base(LL.CODES[1]) && d.course.lessons[0].ex && d.course.lessons.length < 20 && d.group.entries.some((e) => e.i == null && !e.lesson));
  const b = await run(a.V); check(`второ пускане: изпратени уроци ${b.got}`, b.got === 0);
  o.stop(); console.log(`\n== Общо: ${4 - bad} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
