// Version: 1.0252
/* Мост през интернет: домашният компютър (Client-home) и програмата на администратора се срещат тук.
   Администраторът се връзва сам, с паролата на оператора от private/configs/.env. Сървърът не решава нищо за домашните
   компютри: само препраща съобщенията, а всички данни остават при администратора. Останалите връзки си ги поема LockServer.
     администратор ⇄ мост: {t:'open',id,peer,hello} {t:'msg',id,m} {t:'close',id} {t:'event',ev} {t:'event-ok',id}
   Мостът пази и границите: помни на кой компютър е администраторът и от кой адрес е клубът. Чужд -admin и чужд -office
   получават отказ, а собственикът — писмо. Каквото стане, докато администраторът е спрян, го чака тук (file). */
'use strict';
const fs = require('fs'), G = require('../shared/guard.cjs'), NMAIL = require('../shared/notify-mail.cjs');
const HOUR = 3600000;
const MAX = 2000, PER_IP = 60, MAX_BYTES = 6 * 1024 * 1024;
const say = (ws, o) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); } catch {} };

class Hub {
  constructor(server, { file = null, mail = (kind, info) => NMAIL.intrusion(null, kind, info) } = {}) {
    this.homes = new Map(); this.admin = null; this.n = 0; this.file = file; this.mail = mail; this.seen = new Map(); this.d = { fp: null, peer: null, events: [], next: 1 };
    try { Object.assign(this.d, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch {}
    const old = server._onConn.bind(server);
    server._onConn = (ws, req) => {
      ws.on('error', () => {});
      ws.once('message', (buf, bin) => {                                  // първото съобщение казва кой е
        let m = null; try { m = JSON.parse(buf); } catch {}
        if (m && m.type === 'bridge-hello') return this._admin(ws, server._checkControl(m.password, server._peer(req)), m, server._peer(req));
        if (m && m.type === 'guard') return this._guard(ws, server._peer(req), m);
        if (m && m.type === 'hello' && m.want === 'office' && this._away(server._peer(req))) return this._deny(ws, 'office-foreign', this._info(m, server._peer(req)), { type: 'denied', reason: 'foreign' });
        // Офис компютър, чийто администратор е в друга мрежа. Ключа му проверява администраторът; без ключ се приема само от адрес на клуба.
        if (m && m.type === 'office-net') return !m.net && this._away(server._peer(req)) ? this._deny(ws, 'office-foreign', this._info(m, server._peer(req)), { type: 'denied', reason: 'foreign' }) : this._home(ws, server._peer(req), { ...m, type: 'hello', want: 'office' });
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
  _save() { if (!this.file) return; try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('мост, запис:', e.message); } }
  _away(peer) { return !!this.d.peer && ![this.d.peer, ...(this.d.was || []), ...(this.d.clubs || [])].some((x) => G.sameNet(peer, x)); }      // адресът на администратора сега, предишните му и тези на залата
  _info(m, peer) { return { code: String(m.code || '-').slice(0, 40), peer, ...G.clean(m) }; }
  // Не повече от n пъти на час за един и същи ключ.
  _few(key, n) { const now = Date.now(); for (const [k, v] of this.seen) if (v.at < now - HOUR) this.seen.delete(k); const v = this.seen.get(key) || { at: now, n: 0 }; if (v.n >= n || this.seen.size > 5000) return false; v.n++; this.seen.set(key, v); return true; }
  _event(ev) { this.d.events.push({ ...ev, id: this.d.next++, at: Date.now() }); if (this.d.events.length > 500) this.d.events.shift(); this._save(); say(this.admin, { t: 'event', ev: this.d.events[this.d.events.length - 1] }); }
  async _report(kind, info) { let r = null; try { r = await this.mail(kind, info); } catch {} this._event({ kind, info, mailed: !!(r && r.ok) }); }
  // Отказ: един запис на час, после връзката чака 10 минути човекът да остави данни за контакт.
  _deny(ws, kind, info, reply) {
    ws.on('error', () => {}); say(ws, reply); if (this._few(kind + '|' + info.peer + '|' + info.code, 1)) this._report(kind, info);
    const t = setTimeout(() => ws.close(), 600000); if (t.unref) t.unref(); ws.on('close', () => clearTimeout(t));
    ws.on('message', (b) => { if (b.length > 8000) return ws.close(); let m; try { m = JSON.parse(b); } catch { return; } if (m && m.type === 'contact' && typeof m.text === 'string' && this._few('contact|' + info.peer, 5)) this._report(kind, { ...info, contact: m.text.slice(0, 2000) }); });
  }
  _guard(ws, peer, m) {
    const info = this._info(m, peer), answer = (result) => { say(ws, { type: 'guard', result }); };
    if (m.what === 'admin') {
      if (!this.d.fp) return answer('free'); if (G.same(this.d.fp, info)) return answer('same');
      return this._deny(ws, 'admin-foreign', info, { type: 'guard', result: 'foreign' });
    }
    if (m.what === 'office') return this._away(peer) ? this._deny(ws, 'office-foreign', info, { type: 'guard', result: 'foreign' }) : answer('ok');
    if (m.what === 'uninstalled' && typeof m.user === 'string' && /^[0-9a-f]{64}$/.test(m.proof || '') && Number.isFinite(m.ts) && this._few('gone|' + peer, 10)) { this._event({ kind: 'uninstalled', info: { ...info, user: m.user.slice(0, 60), ts: m.ts, proof: m.proof } }); return answer('ok'); }   // паролата я проверява администраторът
    ws.close();
  }
  _admin(ws, error, hello, peer) {
    if (error) { say(ws, { t: 'denied', error }); ws.close(); return; }
    if (this.admin) { say(this.admin, { t: 'replaced' }); this.admin.close(); }
    this.admin = ws; this._alive(ws); say(ws, { t: 'ready', peer });
    if (hello && hello.fp) { this.d.fp = G.clean(hello.fp); if (this.d.peer && this.d.peer !== peer) this.d.was = [this.d.peer, ...(this.d.was || []).filter((x) => x !== peer && x !== this.d.peer)].slice(0, 5); this.d.peer = peer; this._save(); }                 // с паролата на оператора: това е компютърът на администратора
    for (const ev of this.d.events) say(ws, { t: 'event', ev });
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf); } catch { return; } if (m && m.t === 'event-ok') { this.d.events = this.d.events.filter((e) => e.id !== m.id); this._save(); return; } 
      if (m && m.t === 'club' && Array.isArray(m.peers)) { this.d.clubs = m.peers.filter((x) => require('net').isIP(x)).slice(0, 10); this._save(); return; }
      if (m && m.t === 'mail' && this.admin === ws) { const n = m.n, info = m.info && typeof m.info === 'object' ? m.info : {}; Promise.resolve(this._few('mail', 60) ? this.mail(String(m.kind), info) : null).then((r) => say(ws, { t: 'mailed', n, ok: !!(r && r.ok) }), () => say(ws, { t: 'mailed', n, ok: false })); return; }      // пощата приема само адреса на сървъра
      const h = m && this.homes.get(m.id); if (!h || this.admin !== ws) return;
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
