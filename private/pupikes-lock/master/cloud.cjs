// Version: 1.0252
// Домашните компютри през интернет: програмата на администратора сама се връзва към моста (relay/hub.cjs) и всеки
// домашен компютър оттам става обикновена връзка за LockServer (ws.__remote). Без парола в .env мостът е изключен.
'use strict';
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const RELAY = 'wss://take.offbitch.com/lock/';

class Remote extends EventEmitter {
  constructor(out) { super(); this.readyState = 1; this.__remote = true; this._out = out; this.on('error', () => {}); }
  send(s) { if (this.readyState === 1) this._out('msg', JSON.parse(s)); }
  close() { if (this.readyState === 1) { this._out('close'); this.end(); } }
  end() { if (this.readyState !== 1) return; this.readyState = 3; this.emit('close'); }
}

function cloud(server, { password, url = RELAY, onState = () => {}, retry = 5000 } = {}) {
  let state = '', stopped = false, ws = null, timer = null, beat = null; const set = (s) => { if (s !== state) { state = s; onState(s); } };
  function connect() {
    const pass = password(); if (!pass) { set('no-password'); timer = setTimeout(connect, 30000); return; }
    const homes = new Map(), me = ws = new WebSocket(url, { handshakeTimeout: 8000 }); let wait = retry, dead = false;
    const send = (o) => { if (me.readyState === 1) me.send(JSON.stringify(o)); };
    me.on('open', () => { send({ type: 'bridge-hello', password: pass }); beat = setInterval(() => { if (dead) return me.terminate(); dead = true; me.ping(); }, 30000); });
    me.on('pong', () => { dead = false; });
    me.on('message', (b) => {
      dead = false; let m; try { m = JSON.parse(b); } catch { return; }
      if (m.t === 'ready') set('on');
      else if (m.t === 'denied') { set('denied'); wait = 5 * 60000; }        // грешна парола: рядко, за да не се блокира адресът
      else if (m.t === 'replaced') wait = 60000;                            // програмата е пусната и на друго място
      else if (m.t === 'open') { const r = new Remote((t, x) => send({ t, id: m.id, m: x })); homes.set(m.id, r); server._onConn(r, { socket: { remoteAddress: 'net:' + m.peer }, headers: {} }); r.emit('message', JSON.stringify(m.hello)); }
      else if (m.t === 'msg' && homes.has(m.id)) homes.get(m.id).emit('message', JSON.stringify(m.m));
      else if (m.t === 'close' && homes.has(m.id)) { homes.get(m.id).end(); homes.delete(m.id); }
    });
    me.on('error', () => {});
    me.on('close', () => { clearInterval(beat); for (const r of homes.values()) r.end(); if (state !== 'denied') set('off'); if (!stopped) timer = setTimeout(connect, wait); });
  }
  connect();
  return { state: () => state, stop() { stopped = true; clearTimeout(timer); clearInterval(beat); if (ws) ws.close(); } };
}
module.exports = { cloud, Remote };
