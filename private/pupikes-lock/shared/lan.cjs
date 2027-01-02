/* Pupikes-Club-Manager — намиране в мрежата на клуба, без вписване на адреси.
   Клиентът пита „кой е администраторът?" (UDP до всички в мрежата), програмата на администратора отговаря.
   При първото свързване всеки компютър получава СВОЙ ключ (id + key). След това приема само отговор, подписан
   с него — чужд лаптоп в мрежата не може да се представи за администратор и да отключва. */
'use strict';
const dgram = require('dgram'), crypto = require('crypto'), os = require('os');
const PORT = 7711;
const sign = (key, nonce, port) => crypto.createHmac('sha256', String(key)).update(nonce + '|' + port).digest('hex');
// Офис компютър през интернет доказва с ключа си, че е той.
const proof = (key, nonce, code) => crypto.createHmac('sha256', String(key)).update('net|' + nonce + '|' + code).digest('hex');
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };

// Администратор: отговаря на питащите. computers() → регистърът с компютрите.
function announce({ computers, wsPort = PORT, udpPort = PORT, host, onError }) {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: false });
  s.on('error', (e) => { try { s.close(); } catch {} if (onError) onError(e); });
  s.on('message', (buf, from) => {
    let m; try { m = JSON.parse(buf); } catch { return; }
    if (!m || m.q !== 'pupikes-club' || typeof m.nonce !== 'string' || m.nonce.length > 64) return;
    const r = { a: 'pupikes-club', nonce: m.nonce, port: wsPort };
    if (m.id) { const c = Object.values(computers()).find((x) => x.pair && x.pair.id === m.id); if (!c) return; r.sig = sign(c.pair.key, m.nonce, wsPort); }
    s.send(JSON.stringify(r), from.port, from.address);
  });
  s.bind(udpPort, host);
  return s;
}

// Адресите „до всички" на всяка мрежа (само 255.255.255.255 излиза през една-единствена карта).
function broadcasts(ifs = os.networkInterfaces()) {
  const out = new Set(['255.255.255.255', '127.0.0.1']);
  for (const k in ifs) for (const a of ifs[k] || []) if (a.family === 'IPv4' && !a.internal) {
    const m = a.netmask.split('.'); out.add(a.address.split('.').map((x, i) => (Number(x) | (~Number(m[i]) & 255))).join('.'));
  }
  return [...out];
}

// Клиент: връща 'ws://адрес:порт' или null. pair = {id,key} от първото свързване (или null преди него).
function find({ pair, udpPort = PORT, timeout = 1500, targets } = {}) {
  return new Promise((resolve) => {
    const nonce = crypto.randomBytes(12).toString('hex'), s = dgram.createSocket('udp4'); let done = false;
    const end = (v) => { if (done) return; done = true; clearTimeout(t); clearInterval(again); try { s.close(); } catch {} resolve(v); };
    const t = setTimeout(() => end(null), timeout); let again = null;
    s.on('error', () => end(null));
    s.on('message', (buf, from) => {
      let m; try { m = JSON.parse(buf); } catch { return; }
      if (!m || m.a !== 'pupikes-club' || m.nonce !== nonce || !(Number.isInteger(m.port) && m.port > 0 && m.port < 65536)) return;
      if (pair && !same(m.sig || '', sign(pair.key, nonce, m.port))) return;
      end('ws://' + from.address + ':' + m.port);
    });
    s.bind(0, () => {
      try { s.setBroadcast(true); } catch {}
      const ask = JSON.stringify({ q: 'pupikes-club', nonce, id: pair ? pair.id : undefined });
      const send = () => { for (const a of targets || broadcasts()) s.send(ask, udpPort, a, () => {}); };
      send(); again = setInterval(send, 500);
    });
  });
}
const newPair = () => ({ id: crypto.randomBytes(8).toString('hex'), key: crypto.randomBytes(24).toString('hex') });
module.exports = { announce, find, proof, same, broadcasts, newPair, PORT };
