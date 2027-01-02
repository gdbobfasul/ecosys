// Version: 1.0252
// Домашните компютри през интернет: програмата на администратора сама се връзва към моста (relay/hub.cjs) и всеки
// домашен компютър оттам става обикновена връзка за LockServer (ws.__remote). Без парола в .env мостът е изключен.
'use strict';
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { RELAY } = require('../shared/guard.cjs');

class Remote extends EventEmitter {
  constructor(out) { super(); this.readyState = 1; this.__remote = true; this._out = out; this.on('error', () => {}); }
  send(s) { if (this.readyState === 1) this._out('msg', JSON.parse(s)); }
  close() { if (this.readyState === 1) { this._out('close'); this.end(); } }
  end() { if (this.readyState !== 1) return; this.readyState = 3; this.emit('close'); }
}

function cloud(server, { password, url = RELAY, onState = () => {}, retry = 5000, fp = null, onEvent = () => {}, onPhone = null } = {}) {
  const mails = new Map(); let mailN = 0, state = '', stopped = false, ws = null, timer = null, beat = null; const set = (s) => { if (s !== state) { state = s; onState(s); } };
  function connect() {
    const pass = password(); if (!pass) { set('no-password'); timer = setTimeout(connect, 30000); return; }
    const homes = new Map(), me = ws = new WebSocket(url, { handshakeTimeout: 8000 }); let wait = retry, dead = false, told = '';
    const send = (o) => { if (me.readyState === 1) me.send(JSON.stringify(o)); };
    const club = () => { const l = server.clubNets ? server.clubNets() : [], k = JSON.stringify(l); if (k !== told) { told = k; send({ t: 'club', peers: l }); } };      // адресите на залата
    me.on('open', () => { send({ type: 'bridge-hello', password: pass, fp }); beat = setInterval(() => { if (dead) return me.terminate(); dead = true; me.ping(); if (state === 'on') club(); }, 30000); });
    me.on('pong', () => { dead = false; });
    me.on('message', (b) => {
      dead = false; let m; try { m = JSON.parse(b); } catch { return; }
      if (m.t === 'ready') { server.netPeer = m.peer || null; told = ''; club(); set('on'); }
      else if (m.t === 'event' && m.ev) { try { onEvent(m.ev); } catch (e) { console.error('събитие:', e.message); } send({ t: 'event-ok', id: m.ev.id }); }
      else if (m.t === 'mailed') { const f = mails.get(m.n); if (f) f(m.ok); }
      else if (m.t === 'denied') { set('denied'); wait = 5 * 60000; }        // грешна парола: рядко, за да не се блокира адресът
      else if (m.t === 'replaced') wait = 60000;                            // програмата е пусната и на друго място
      else if (m.t === 'open') { const r = new Remote((t, x) => send({ t, id: m.id, m: x })); homes.set(m.id, r); if (m.hello && m.hello.phone) { if (onPhone) onPhone(r, m.hello); else r.close(); return; } server._onConn(r, { socket: { remoteAddress: 'net:' + m.peer }, headers: {} }); r.emit('message', JSON.stringify(m.hello)); }
      else if (m.t === 'msg' && homes.has(m.id)) homes.get(m.id).emit('message', JSON.stringify(m.m));
      else if (m.t === 'close' && homes.has(m.id)) { homes.get(m.id).end(); homes.delete(m.id); }
    });
    me.on('error', () => {});
    me.on('close', () => { clearInterval(beat); for (const r of homes.values()) r.end(); if (state !== 'denied') set('off'); if (!stopped) timer = setTimeout(connect, wait); });
  }
  connect();
  // Писмо през сървъра. true = тръгнало; false = няма връзка или сървърът не е успял.
  const mail = (kind, info) => new Promise((resolve) => {
    if (state !== 'on' || !ws || ws.readyState !== 1) return resolve(false);
    const n = ++mailN, end = (v) => { clearTimeout(t); mails.delete(n); resolve(v); }, t = setTimeout(() => end(false), 20000); mails.set(n, end); ws.send(JSON.stringify({ t: 'mail', n, kind, info }));
  });
  return { mail, state: () => state, stop() { stopped = true; clearTimeout(timer); clearInterval(beat); if (ws) ws.close(); } };
}
module.exports = { cloud, Remote };
