// Version: 1.0252
// Кой компютър е свой и кой чужд. Проверява сървърът (relay/hub.cjs): чистата инсталация на чужд компютър не знае нищо,
// затова пита него. Същата връзка носи и данните за контакт, и деинсталирането на Client-home.
'use strict';
const os = require('os'), crypto = require('crypto');
const WebSocket = require('ws');
const RELAY = 'wss://take.offbitch.com/lock/';
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const macs = (a) => (Array.isArray(a) ? [...new Set(a.map((x) => String(x).toUpperCase()))].filter((x) => MAC.test(x) && x !== '00:00:00:00:00:00').slice(0, 8) : []);
function machine() {
  const all = []; try { const n = os.networkInterfaces(); for (const k in n) for (const a of n[k] || []) if (!a.internal) all.push(a.mac); } catch {}
  return { host: os.hostname(), macs: macs(all) };
}
const clean = (m) => ({ host: String((m && m.host) || '').slice(0, 80), macs: macs(m && m.macs) });
// Същият компютър = същото име или поне една същата мрежова карта (търпи смяна на част от хардуера).
const same = (a, b) => !!(a && b && ((a.host && a.host === b.host) || (a.macs || []).some((x) => (b.macs || []).includes(x))));
// Два адреса от един дом/клуб: еднакъв IPv4 или една и съща /64 мрежа при IPv6.
function sameNet(a, b) {
  const n = (x) => String(x || '').replace(/^::ffff:/, ''); a = n(a); b = n(b); if (!a || !b) return true;       // не знаем адреса на клуба → не обвиняваме
  if (a.includes(':') !== b.includes(':')) return true;
  if (!a.includes(':')) return a === b;
  const p = (x) => { const [l, r = ''] = x.split('::'), L = l.split(':').filter(Boolean), R = r.split(':').filter(Boolean); return [...L, ...Array(Math.max(0, 8 - L.length - R.length)).fill('0'), ...R].slice(0, 4).map((h) => parseInt(h, 16)).join(':'); };
  return p(a) === p(b);
}
// Кодът за деинсталиране на Client-home е паролата на курсиста. На компютъра стои само отпечатък, с който не може да се влезе.
const verifier = (key) => crypto.createHash('sha256').update('uninstall|' + key).digest('hex');
const goneProof = (key, code, ts) => crypto.createHmac('sha256', Buffer.from(key, 'hex')).update('uninstall|' + code + '|' + ts).digest('hex');
// Въпрос към сървъра. Връща { result, contact(текст), close() } или null, ако няма връзка или сървърът е стар.
function askHub(url, msg, ms = 8000) {
  return new Promise((resolve) => {
    let ws, done = false; const end = (v) => { if (done) return; done = true; clearTimeout(t); if (!v) try { ws.terminate(); } catch {} resolve(v); }, t = setTimeout(() => end(null), ms);
    try { ws = new WebSocket(url, { handshakeTimeout: ms }); } catch { return end(null); }
    ws.on('open', () => ws.send(JSON.stringify({ ...msg, type: 'guard' })));
    ws.on('message', (b) => { let m; try { m = JSON.parse(b); } catch { return; } if (m.type === 'guard') end({ result: m.result, close: () => ws.close(), contact: (text) => new Promise((r) => { if (ws.readyState !== 1) return r(false); ws.send(JSON.stringify({ type: 'contact', text }), () => setTimeout(() => { ws.close(); r(true); }, 500)); }) }); });
    ws.on('error', () => end(null)); ws.on('close', () => end(null));
  });
}
module.exports = { RELAY, macs, machine, clean, same, sameNet, verifier, goneProof, askHub };
