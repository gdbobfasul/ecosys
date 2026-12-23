// Version: 1.0252
// sync.js — „Синхронизирай с": обмен между два Pupikes-Authenticator по 10-цифрен номер.
// Сървърът само препраща: данните се шифроват тук (ECDH P-256 → AES-GCM) и той не може да ги прочете.
// Номерът НЕ е тайна, затова първия път двете устройства показват еднакъв 6-цифрен код и хората го
// потвърждават; после ключът на отсрещното устройство се помни и потвърждение не се иска.
// Личният ключ на номера стои в шифрования сейф (session.sync). Без отключен сейф няма връзка.
import { exportVault } from './sync-merge.js';

export const SYNC_URL = 'wss://pupikes.app/authsync/';
const CHUNK = 96 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const STEP_MS = 30000;        // чакане на отговор от устройството
const HUMAN_MS = 120000;      // чакане на човека да потвърди кода

const S = globalThis.crypto.subtle;
const enc = new TextEncoder(), dec = new TextDecoder();
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };

export function b64(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
export function unb64(s) { const r = atob(s); const o = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; }
const rnd = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const sha = (s) => S.digest('SHA-256', enc.encode(s));
const fail = (code) => Object.assign(new Error(code), { code });

export function randomNumber() {
  let s = '';
  while (s.length < 10) { const b = rnd(1)[0]; if (b >= 250) continue; const d = b % 10; if (!s && !d) continue; s += d; }
  return s;
}
export async function newIdentity() {
  const kp = await S.generateKey(EC, true, ['sign', 'verify']);
  return { id: randomNumber(), pub: b64(await S.exportKey('raw', kp.publicKey)), key: await S.exportKey('jwk', kp.privateKey), peers: {} };
}
const signKey = (me) => S.importKey('jwk', me.key, EC, false, ['sign']);
const sign = async (me, s) => b64(await S.sign(SIG, await signKey(me), enc.encode(s)));
async function verify(pub, s, sig) {
  try { return await S.verify(SIG, await S.importKey('raw', unb64(pub), EC, false, ['verify']), unb64(sig), enc.encode(s)); } catch (_) { return false; }
}

// opts: { me, save(), getData(), merge(data) → {added,updated}, onState(state), confirm({id,code,known}) → Promise<bool>, onResult({ok,id,added,updated,error}), url, WebSocket }
export class SyncClient {
  constructor(opts) { Object.assign(this, { url: SYNC_URL, WebSocket: globalThis.WebSocket }, opts); this.ses = null; this.stopped = true; this.online = false; this.tries = 0; }

  start() { if (!this.stopped) return; this.stopped = false; this._connect(); }
  stop() {
    this.stopped = true; clearTimeout(this.retry); clearInterval(this.ping);
    if (this.ses) this._end('stopped');
    const w = this.ws; this.ws = null; this._state(false);
    try { if (w) w.close(); } catch (_) {}
  }
  _state(on) { this.online = on; if (this.onState) this.onState(on ? 'online' : 'offline'); }

  _connect() {
    if (this.stopped) return;
    let ws; try { ws = this.ws = new this.WebSocket(this.url); } catch (_) { return this._again(); }
    let chain = Promise.resolve();   // съобщенията се обработват едно по едно, по реда на идване
    ws.onmessage = (ev) => { chain = chain.then(() => (this.ws === ws ? this._msg(JSON.parse(String(ev.data))) : null)).catch((e) => this._end(e.code || 'bad_message')); };
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; clearInterval(this.ping); if (this.ses) this._end('offline'); this._state(false); this._again(); };
    ws.onerror = () => {};
  }
  _again() { if (this.stopped) return; clearTimeout(this.retry); this.retry = setTimeout(() => this._connect(), Math.min(60000, 2000 * 2 ** this.tries++)); }
  _send(o) { if (!this.ws || this.ws.readyState !== 1) throw fail('offline'); this.ws.send(JSON.stringify(o)); }
  _to(id, data) { this._send({ t: 'to', to: id, data }); }

  async _msg(m) {
    if (m.t === 'challenge') return this._send({ t: 'hello', id: this.me.id, pub: this.me.pub, sig: await sign(this.me, 'hello|' + m.nonce + '|' + this.me.id) });
    if (m.t === 'ready') { this.tries = 0; clearInterval(this.ping); this.ping = setInterval(() => { try { this._send({ t: 'ping' }); } catch (_) {} }, 25000); return this._state(true); }
    if (m.t === 'taken') {   // номерът е зает от друг ключ → нов номер, същият ключ
      this.me.id = randomNumber(); await this.save();
      return this._send({ t: 'hello', id: this.me.id, pub: this.me.pub, sig: await sign(this.me, 'hello|' + m.nonce + '|' + this.me.id) });
    }
    if (m.t === 'unreachable') { if (this.ses && this.ses.id === m.to) this._end('unreachable'); return; }
    if (m.t === 'from' && /^\d{10}$/.test(m.from || '') && m.data) return this._peer(m.from, m.data);
  }

  // ── стъпките между двете устройства ──
  async _fresh(id, starter) {
    const kp = await S.generateKey(DH, false, ['deriveBits']);
    const ses = this.ses = { id, starter, kp, eph: b64(await S.exportKey('raw', kp.publicKey)), nonce: b64(rnd(16)), out: 0, inn: 0, size: 0, parts: [], got: null, sentOk: false, gotOk: false };
    this._wait(STEP_MS); return ses;
  }
  _wait(ms) { clearTimeout(this.timer); const ses = this.ses; this.timer = setTimeout(() => { if (this.ses === ses) this._end('timeout', true); }, ms); }
  _hello(ses) { return { pub: this.me.pub, eph: ses.eph, nonce: ses.nonce }; }

  async syncWith(id) {
    if (this.ses) throw fail('busy');
    if (!/^\d{10}$/.test(id)) throw fail('bad_number');
    if (id === this.me.id) throw fail('self');
    if (!this.online) throw fail('offline');
    const ses = await this._fresh(id, true);
    // Първо само отпечатък на ключовете (commit): никой по пътя не може да нагласи 6-цифрения код.
    this._to(id, { s: 'req', commit: b64(await sha(JSON.stringify(this._hello(ses)))) });
  }

  async _peer(from, d) {
    const cur = this.ses;
    if (d.s === 'req') {
      if (cur) return this._to(from, { s: 'no', why: 'busy' });
      const ses = await this._fresh(from, false); ses.commit = String(d.commit);
      return this._to(from, { s: 'ans', h: this._hello(ses) });
    }
    if (!cur || cur.id !== from) return;
    if (d.s === 'no') return this._end(['busy', 'refused', 'timeout', 'code'].includes(d.why) ? d.why : 'refused');
    if (d.s === 'ans' && cur.starter && !cur.keys) {
      const h = this._hello(cur);
      await this._keys(d.h);
      this._to(from, { s: 'open', h, sig: await sign(this.me, 'sync|1|' + cur.tr) });
      return;
    }
    if (d.s === 'open' && !cur.starter && !cur.keys) {
      if (b64(await sha(JSON.stringify({ pub: d.h.pub, eph: d.h.eph, nonce: d.h.nonce }))) !== cur.commit) throw fail('code');
      await this._keys(d.h);
      if (!(await verify(cur.peer, 'sync|1|' + cur.tr, d.sig))) throw fail('code');
      this._to(from, { s: 'sig', sig: await sign(this.me, 'sync|2|' + cur.tr) });
      this._ask(cur); return;
    }
    if (d.s === 'sig' && cur.starter && cur.keys && !cur.proved) {
      if (!(await verify(cur.peer, 'sync|2|' + cur.tr, d.sig))) throw fail('code');
      this._ask(cur); return;
    }
    if (d.s === 'x' && cur.keys && cur.proved) return this._open(cur, d);
  }

  async _keys(h) {
    const ses = this.ses;
    const a = ses.starter ? this._hello(ses) : h, b = ses.starter ? h : this._hello(ses);
    const [ia, ib] = ses.starter ? [this.me.id, ses.id] : [ses.id, this.me.id];
    ses.peer = String(h.pub);
    ses.tr = b64(await sha(JSON.stringify([ia, a.pub, a.eph, a.nonce, ib, b.pub, b.eph, b.nonce])));
    const bits = await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', unb64(h.eph), DH, false, []) }, ses.kp.privateKey, 256);
    const base = await S.importKey('raw', bits, 'HKDF', false, ['deriveKey', 'deriveBits']);
    const hk = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: unb64(ses.tr), info: enc.encode(info) });
    const key = (info) => S.deriveKey(hk(info), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const [ab, ba] = [await key('a>b'), await key('b>a')];
    ses.keys = ses.starter ? { out: ab, inn: ba } : { out: ba, inn: ab };
    const c = new DataView(await S.deriveBits(hk('code'), base, 32)).getUint32(0) % 1000000;
    ses.code = String(c).padStart(6, '0');
  }

  _ask(ses) {
    ses.proved = true; this._wait(HUMAN_MS);
    const known = (this.me.peers || {})[ses.id];
    const trusted = !!known && known.pub === ses.peer;
    // Познат номер с ДРУГ ключ (преинсталирано или чуждо устройство) → пак се пита, с предупреждение.
    const p = trusted ? Promise.resolve(true) : Promise.resolve(this.confirm({ id: ses.id, code: ses.code, changed: !!known }));
    p.then(async (yes) => {
      if (this.ses !== ses) return;
      if (!yes) return this._end('refused', true);
      ses.sentOk = true; await this._seal(ses, { ok: 1 }); await this._data(ses);
    }).catch((e) => { if (this.ses === ses) this._end(e.code || 'failed', true); });
  }

  static iv(n) { const v = new Uint8Array(12); new DataView(v.buffer).setUint32(8, n); return v; }
  async _sealBytes(ses, kind, bytes) {
    const n = ses.out++;
    const c = await S.encrypt({ name: 'AES-GCM', iv: SyncClient.iv(n), additionalData: enc.encode(kind) }, ses.keys.out, bytes);
    this._to(ses.id, { s: 'x', k: kind, n, c: b64(c) });
  }
  _seal(ses, o) { return this._sealBytes(ses, 'm', enc.encode(JSON.stringify(o))); }

  async _open(ses, d) {
    if (d.n !== ses.inn) throw fail('bad_message');
    const kind = d.k === 'd' || d.k === 'e' ? d.k : 'm';
    let p; try { p = await S.decrypt({ name: 'AES-GCM', iv: SyncClient.iv(ses.inn), additionalData: enc.encode(kind) }, ses.keys.inn, unb64(d.c)); } catch (_) { throw fail('bad_message'); }
    ses.inn++;
    if (kind === 'm') {
      const m = JSON.parse(dec.decode(p));
      if (m.ok) { ses.gotOk = true; return this._data(ses); }
      if (m.done) { ses.peerDone = true; return this._finish(ses); }
      return;
    }
    if (!ses.sentOk) throw fail('bad_message');      // данни преди моето съгласие не се приемат
    ses.size += p.byteLength; if (ses.size > MAX_TOTAL) throw fail('too_big');
    ses.parts.push(new Uint8Array(p)); this._wait(STEP_MS);
    if (kind !== 'e') return;
    const all = new Uint8Array(ses.size); let o = 0; for (const x of ses.parts) { all.set(x, o); o += x.length; }
    ses.parts = [];
    ses.got = await this.merge(JSON.parse(dec.decode(all)));
    this.me.peers = this.me.peers || {};
    this.me.peers[ses.id] = { ...(this.me.peers[ses.id] || {}), pub: ses.peer, at: Date.now() };
    await this.save();
    await this._seal(ses, { done: 1 });
    this._finish(ses);
  }

  async _data(ses) {                                  // чак когато И ДВЕТЕ страни са съгласни
    if (!ses.sentOk || !ses.gotOk || ses.sending) return;
    ses.sending = true; this._wait(STEP_MS);
    const bytes = enc.encode(JSON.stringify(exportVault(this.getData())));
    for (let i = 0; ; i += CHUNK) {
      while (this.ws && this.ws.bufferedAmount > 1e6) await new Promise((r) => setTimeout(r, 50));
      if (this.ses !== ses) return;
      const last = i + CHUNK >= bytes.length;
      await this._sealBytes(ses, last ? 'e' : 'd', bytes.subarray(i, i + CHUNK));
      this._wait(STEP_MS);
      if (last) return;
    }
  }
  _finish(ses) {
    if (!ses.got || !ses.peerDone || this.ses !== ses) return;
    clearTimeout(this.timer); this.ses = null;
    if (this.onResult) this.onResult({ ok: true, id: ses.id, ...ses.got });
  }
  _end(error, tell) {
    const ses = this.ses; if (!ses) return;
    clearTimeout(this.timer); this.ses = null;
    if (tell || error === 'code' || error === 'bad_message') try { this._to(ses.id, { s: 'no', why: error }); } catch (_) {}
    // got = данните от другото устройство вече са записани тук, само потвърждението не е дошло
    if (this.onResult) this.onResult({ ok: false, id: ses.id, error, got: ses.got });
  }
}
