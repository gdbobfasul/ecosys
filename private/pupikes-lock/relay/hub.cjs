// Version: 1.0252
/* Мост през интернет: домашният компютър (Client-home) и програмата на администратора се срещат тук.
   Администраторът се връзва сам, с паролата на оператора от private/configs/.env. Сървърът не решава нищо за домашните
   компютри: само препраща съобщенията, а всички данни остават при администратора. Останалите връзки си ги поема LockServer.
     администратор ⇄ мост: {t:'open',id,peer,hello} {t:'msg',id,m} {t:'close',id} */
'use strict';
const MAX = 2000, PER_IP = 60, MAX_BYTES = 6 * 1024 * 1024;
const say = (ws, o) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); } catch {} };

class Hub {
  constructor(server) {
    this.homes = new Map(); this.admin = null; this.n = 0;
    const old = server._onConn.bind(server);
    server._onConn = (ws, req) => {
      ws.on('error', () => {});
      ws.once('message', (buf, bin) => {                                  // първото съобщение казва кой е
        let m = null; try { m = JSON.parse(buf); } catch {}
        if (m && m.type === 'bridge-hello') return this._admin(ws, server._checkControl(m.password, server._peer(req)));
        if (m && m.type === 'hello' && m.want === 'home') return this._home(ws, server._peer(req), m);
        old(ws, req); ws.emit('message', buf, bin);
      });
    };
    this.timer = setInterval(() => this._beat(), 30000); if (this.timer.unref) this.timer.unref();
  }
  _beat() {                                                              // паднала мрежа не винаги затваря връзката
    for (const ws of [this.admin, ...[...this.homes.values()].map((h) => h.ws)]) if (ws) { if (ws.__dead) { ws.terminate(); continue; } ws.__dead = true; try { ws.ping(); } catch {} }
  }
  _alive(ws) { for (const e of ['pong', 'message']) ws.on(e, () => { ws.__dead = false; }); }
  _admin(ws, error) {
    if (error) { say(ws, { t: 'denied', error }); ws.close(); return; }
    if (this.admin) { say(this.admin, { t: 'replaced' }); this.admin.close(); }
    this.admin = ws; this._alive(ws); say(ws, { t: 'ready' });
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf); } catch { return; } const h = m && this.homes.get(m.id); if (!h || this.admin !== ws) return;
      if (m.t === 'msg') say(h.ws, m.m); else if (m.t === 'close') h.ws.close();
    });
    ws.on('close', () => { if (this.admin !== ws) return; this.admin = null; for (const h of this.homes.values()) say(h.ws, { type: 'away' }); });
    for (const [id, h] of this.homes) say(ws, { t: 'open', id, peer: h.peer, hello: h.hello });
  }
  _home(ws, peer, hello) {
    if (this.homes.size >= MAX || [...this.homes.values()].filter((h) => h.peer === peer).length >= PER_IP) return ws.close();
    const id = ++this.n, h = { ws, peer, hello }; this.homes.set(id, h); this._alive(ws);
    ws.on('close', () => { this.homes.delete(id); say(this.admin, { t: 'close', id }); });
    ws.on('message', (buf) => {
      if (buf.length > MAX_BYTES) return ws.close();
      let m; try { m = JSON.parse(buf); } catch { return; } if (!m || typeof m !== 'object') return;
      if (m.type === 'status') for (const k of ['status', 'remainingSec', 'disks']) if (m[k] !== undefined) h.hello = { ...h.hello, [k]: m[k] };   // при връщане на администратора се праща последното състояние
      say(this.admin, { t: 'msg', id, m });
    });
    if (this.admin) say(this.admin, { t: 'open', id, peer, hello }); else say(ws, { type: 'away' });
  }
}
module.exports = { Hub };
