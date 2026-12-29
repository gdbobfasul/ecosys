// Version: 1.0253
/* -admin на телефона. Телефонът минава през същия мост като домашните компютри, но е сдвоен с QR код и не участва в проверката
   против кражба: не се представя за -admin (bridge-hello/guard) и не влиза в списъка с компютри.
   Всичко е шифровано от край до край (ключът е само в QR кода, на телефона и тук); мостът вижда само шум. После се иска и паролата.
   Екраните идват оттук (ui): сменен -admin = сменен телефон, без ново APK.
     телефон → {type:'hello',want:'home',phone,n}   тук → {type:'phone',n}   после и двамата {type:'p',b}; b = AES-256-GCM, поредният номер е iv */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PAIR_MS = 10 * 60000, STAY = 12 * 3600000, b64 = (b) => Buffer.from(b).toString('base64url');
const derive = (key, cn, sn, who) => Buffer.from(crypto.hkdfSync('sha256', key, Buffer.from(cn + '|' + sn), 'pupikes-phone-' + who, 32));
const iv = (n) => { const b = Buffer.alloc(12); b.writeUIntBE(n, 6, 6); return b; };
const seal = (key, n, buf) => { const c = crypto.createCipheriv('aes-256-gcm', key, iv(n)); return Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]).toString('base64'); };
const open = (key, n, s) => { const b = Buffer.from(String(s), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key, iv(n)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(0, -16)), d.final()]); };
const UI = ['index.html', 'login.html', 'style.css', 'i18n.js', 'qr.js', 'app.js', 'login.js', 'phone.css', 'phone.js', 'phone-api.js'];

class Phones {
  /** call(канал, въпрос, { role, phone }) → отговор; access = shared/access.cjs на тази програма */
  constructor({ file, url, access, call, dir = path.join(__dirname, 'renderer'), now = Date.now, log = () => {} }) {
    Object.assign(this, { file, url, access, call, dir, now, log }); this.live = new Set(); this.tokens = new Map(); this.pend = null; this.gate = new Map(); this.d = {};
    try { this.d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  }
  _save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d)); fs.renameSync(this.file + '.tmp', this.file); }
  list() { return Object.entries(this.d).map(([id, p]) => ({ id, name: p.name, at: p.at, seen: p.seen, online: [...this.live].some((s) => s.id === id && s.ok) })); }
  pair() { this.pend = { id: b64(crypto.randomBytes(9)), key: b64(crypto.randomBytes(32)), until: this.now() + PAIR_MS }; return ['PCM1', this.url, this.pend.id, this.pend.key].join('|'); }
  unpair() { this.pend = null; }
  remove(id) { delete this.d[id]; this._save(); for (const [t, x] of this.tokens) if (x.id === id) this.tokens.delete(t); for (const s of [...this.live]) if (s.id === id) s.ws.close(); }
  ui() { if (!this._ui) { const files = Object.fromEntries(UI.map((f) => [f, fs.readFileSync(path.join(this.dir, f), 'utf8')])); this._ui = { hash: crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 20), files }; } return this._ui; }

  take(ws, hello) {
    const id = String(hello.phone), cn = String(hello.n || ''), wait = this.pend && this.pend.id === id && this.now() < this.pend.until ? this.pend : null, rec = this.d[id] || wait;
    if (!rec || cn.length < 16) { ws.send(JSON.stringify({ type: 'phone', gone: true })); return ws.close(); }
    const sn = b64(crypto.randomBytes(18)), key = Buffer.from(rec.key, 'base64url'), s = { ws, id, wait, ok: false, role: null, in: derive(key, cn, sn, 'p'), out: derive(key, cn, sn, 'a'), nIn: 0, nOut: 0, sent: new Map(), on: true };
    this.live.add(s); ws.on('close', () => { this.live.delete(s); clearTimeout(s.t); });
    ws.on('message', (b) => { let m; try { m = JSON.parse(b); } catch { return; } if (!m || m.type !== 'p') return; let q; try { q = JSON.parse(open(s.in, s.nIn, m.b).toString('utf8')); } catch { if (s.ok) ws.close(); return; } s.nIn++; Promise.resolve(this._on(s, q)).catch((e) => this.log('телефон: ' + e.message)); });
    ws.send(JSON.stringify({ type: 'phone', n: sn }));
  }
  _out(s, o) { if (s.ws.readyState === 1) s.ws.send(JSON.stringify({ type: 'p', b: seal(s.out, s.nOut++, zlib.deflateSync(Buffer.from(JSON.stringify(o)))) })); }

  async _on(s, m) {
    if (!s.ok) {                                                             // първото четливо съобщение доказва ключа
      if (m.c !== 'hi') return s.ws.close(); const name = String((m.q || {}).name || '').slice(0, 60) || 'Android';
      if (s.wait) {                                                          // QR кодът важи за един телефон: веднага получава собствен ключ
        if (this.pend !== s.wait) return s.ws.close(); this.pend = null; const id = b64(crypto.randomBytes(9)), key = b64(crypto.randomBytes(32));
        this.d[id] = { key, name, at: this.now(), seen: this.now() }; this._save(); this._out(s, { i: m.i, r: { paired: { id, key } } }); return;
      }
      s.ok = true; Object.assign(this.d[s.id], { name, seen: this.now() }); this._save();
      const t = this.tokens.get(String(m.q.token)); if (t && t.id === s.id && t.until > this.now()) { s.role = t.role; s.token = m.q.token; }
      return this._out(s, { i: m.i, r: { ui: this.ui().hash, role: s.role } });
    }
    if (!this.d[s.id]) return s.ws.close();
    if (m.c === 'sleep') { s.on = !m.q; return; }
    const r = await this._answer(s, m.c, m.q === undefined ? {} : m.q); if (m.i === undefined) return;
    const txt = JSON.stringify(r === undefined ? null : r), h = crypto.createHash('sha1').update(txt).digest('base64url').slice(0, 12);      // същият отговор не се праща пак
    if (m.h === h) return this._out(s, { i: m.i, same: 1 }); this._out(s, { i: m.i, h, r: r === undefined ? null : r });
  }
  _gate(id) { if (!this.gate.has(id)) this.gate.set(id, Object.assign(Object.create(this.access), { bad: 0, until: 0, role: null })); return this.gate.get(id); }      // своя роля и свой брояч на грешните пароли
  _answer(s, c, q) {
    if (c === 'ui') return this.ui();
    if (c === 'access') return { ...this.access.state(), first: false, role: s.role };
    if (c === 'login') { const g = this._gate(s.id), r = g.login(q); s.role = g.role; g.role = null; if (r.ok) { s.token = b64(crypto.randomBytes(24)); this.tokens.set(s.token, { id: s.id, role: s.role, until: this.now() + STAY }); return { ...r, token: s.token }; } return r; }
    if (c === 'logout') { this.tokens.delete(s.token); s.role = null; return { ok: true }; }
    if (!s.role) return null;
    if (c === 'set-access') { const g = this._gate(s.id); g.role = s.role; const r = g.set(q || {}); g.role = null; return r; }
    return this.call(c, q, { role: s.role, phone: true });
  }
  /** Списъкът с компютрите: най-много веднъж на 2 секунди и само на телефон с отворена програма. */
  push(ev, make) { for (const s of this.live) { if (!s.role || !s.on || s.t) continue; s.t = setTimeout(() => { s.t = null; if (!s.role || !s.on) return; const d = make(), t = JSON.stringify(d); if (s.sent.get(ev) === t) return; s.sent.set(ev, t); this._out(s, { ev, d }); }, 2000); if (s.t.unref) s.t.unref(); } }
}

/** Раздава APK-то на телефона в мрежата на клуба, докато е отворено прозорчето: http://<този компютър>:<порт>/<таен път>/… */
function share(file, name) {
  const http = require('http'), dgram = require('dgram'), secret = b64(crypto.randomBytes(9)), at = '/' + secret + '/' + name;
  return new Promise((ok, no) => {
    const srv = http.createServer((req, res) => { if (req.url !== at) { res.writeHead(404); return res.end(); } const b = fs.readFileSync(file); res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': b.length, 'content-disposition': 'attachment; filename="' + name + '"' }); res.end(req.method === 'HEAD' ? undefined : b); });
    srv.on('error', no); srv.listen(0, () => { const u = dgram.createSocket('udp4'), end = (ip) => { try { u.close(); } catch {} ok({ url: 'http://' + ip + ':' + srv.address().port + at, stop: () => srv.close() }); };      // адресът, с който този компютър излиза навън = мрежата на клуба
      u.on('error', () => end('127.0.0.1')); u.connect(53, '8.8.8.8', () => end(u.address().address)); });
  });
}
module.exports = { Phones, share, derive, seal, open, UI };
