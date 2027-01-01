// Version: 1.0253
/* №1, компютърът на администратора: клиентска програма няма, затова командите за него ги върши самата -admin — със същия код като клиентите
   (логове, команди, инсталиране, скрийншот, Pupikes-Desk, пускане и обновяване на програми, антивирус). За права на администратор Windows пита на този екран. */
'use strict';
const fs = require('fs'), path = require('path');
const ME = 'Pupikes-Club-Manager-admin';
module.exports = ({ server, dir, pub = require('../shared/club-key.json').run, bridge = require('../shared/ai-install-bridge.cjs'), log = (t) => console.log(t), capture, make = {}, version = '' }) => {
  const DESK = require('../client/desk.cjs'), into = (m) => server.fromOwn(m); let kept = false;      // последната снимка записана ли е
  // -admin не е на сайта и се сменя само с инсталатора си, затова я няма в списъка с програмите за обновяване
  const send = (m) => { if (m.type === 'programs') m = { ...m, list: m.list.filter((x) => x.exe !== ME) }; if (m.type === 'shot') { const ok = kept = into(m); setImmediate(() => shots.onMsg({ type: 'shot-ok', id: m.id, ok })); return true; } return into(m); };
  const shots = require('../client/shot.cjs')({ code: 'ADMIN', send, tell: () => {}, log, ...(capture && { capture }) }); shots.online(true);
  const programs = (make.programs || require('../client/programs.cjs'))({ dir, send, log, self: { exe: ME, version, update: async () => { throw new Error('само с инсталатора'); } } });
  // Desk тук е платена, отваря се видимо и достъпът няма срок: компютърът е на администратора
  const until = path.join(dir, 'own-desk.json'), link = DESK({ home: true, code: 'ADMIN', pub, send, file: until, log });
  const desk = { ...link, async asked() { DESK.prepare(undefined, false); fs.writeFileSync(until, JSON.stringify({ until: Date.now() + 3650 * DESK.DAY })); } };
  const tools = { ...(make.tools || require('../client/tools.cjs'))({ dir, log, link: desk, home: true }), update: programs.update, open: programs.open, ai: require('../client/ai.cjs')({ ensure: programs.ensure, log }), shot: async () => { kept = false; const x = await shots.asked(), ok = x === 'ok' && kept; return { code: ok ? 0 : 1, log: ok || x !== 'ok' ? x : 'FAIL' }; } };
  const runs = require('../client/run.cjs')({ home: true, code: 'ADMIN', pub, send, log, file: path.join(dir, 'own-run.json'), confirm: async () => true, tools, ...(make.lift && { lift: make.lift }) });
  async function scan(t) {
    let r; try { r = bridge.verdict(await bridge.scan((t.payload || {}).path || (process.env.SystemDrive || 'C:') + '\\')); } catch (e) { r = { status: 'failed', log: String(e.message || e) }; }
    into({ type: 'task-result', taskId: t.id, ...r });
  }
  server.onOwnRun = (m) => setImmediate(() => { if (m.type === 'programs-ask') return void programs.report(); if (m.type === 'task') { if (m.task.kind === 'scan') scan(m.task); return; } runs.onMsg(m); });
  server.attachOwn({ v: 1, admin: true }); runs.online(); programs.report(); link.look();
  const a = setInterval(() => link.look(), 10000), b = setInterval(() => programs.report(), 30 * 60000); if (a.unref) { a.unref(); b.unref(); }
  return { stop() { clearInterval(a); clearInterval(b); server.onOwnRun = null; } };
};
