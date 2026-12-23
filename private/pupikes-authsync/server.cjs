#!/usr/bin/env node
// Version: 1.0252
// Pupikes-Authenticator — препращач за „Синхронизирай с". Свързва две устройства по 10-цифрен номер.
// Данните минават шифровани от край до край: тук няма ключ за тях, не се записват и не се логват.
// На диска стои само: номер → отпечатък на публичния му ключ (за да не може друг да се представи с него).
//   AUTHSYNC_PORT (7714) · AUTHSYNC_DATA (./data/numbers.json)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const MAX_FRAME = 256 * 1024;            // едно съобщение
const MAX_BYTES_MIN = 160 * 1024 * 1024; // на връзка за минута
const MAX_NEW_PER_HOUR = 30;             // нови номера от един адрес
const MAX_REQ_MIN = 12;                  // заявки към чужди номера от един адрес (срещу обхождане на номера)
const MAX_CONN_IP = 60;

function start({ port, dataFile, host = '127.0.0.1' }) {
  let known = {}; try { known = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch (_) {}
  let saveT = null;
  const flush = () => { clearTimeout(saveT); saveT = null; try { const t = dataFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(known)); fs.renameSync(t, dataFile); } catch (e) { console.error('запис:', e.message); } };
  const save = () => { if (!saveT) saveT = setTimeout(flush, 500); };

  const live = new Map();                 // номер → ws
  const hits = new Map();                 // „вид|адрес" → [n, до кога]
  const limit = (k, max, ms) => { const now = Date.now(); let h = hits.get(k); if (!h || h[1] < now) hits.set(k, h = [0, now + ms]); return ++h[0] > max; };
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h[1] < now) hits.delete(k); }, 60000);
  const conns = new Map();

  const server = http.createServer((q, r) => { r.writeHead(q.url === '/health' ? 200 : 404); r.end(q.url === '/health' ? 'ok' : ''); });
  const wss = new WebSocketServer({ server, maxPayload: MAX_FRAME });
  const send = (ws, o) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(o)); } catch (_) {} };
  const challenge = (ws) => (ws._nonce = crypto.randomBytes(24).toString('base64'));

  function goodSig(m, nonce) {
    try {
      const raw = Buffer.from(m.pub, 'base64'); if (raw.length !== 65 || raw[0] !== 4) return false;
      const key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
      return crypto.verify('sha256', Buffer.from('hello|' + nonce + '|' + m.id), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(m.sig, 'base64'));
    } catch (_) { return false; }
  }

  wss.on('connection', (ws, req) => {
    // nginx добавя истинския адрес ПОСЛЕДЕН; предните стойности ги пише клиентът
    const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '?';
    conns.set(ip, (conns.get(ip) || 0) + 1);
    ws.on('close', () => { const c = conns.get(ip) - 1; if (c > 0) conns.set(ip, c); else conns.delete(ip); if (ws._id && live.get(ws._id) === ws) live.delete(ws._id); });
    ws.on('error', () => {});
    if (conns.get(ip) > MAX_CONN_IP) return ws.close(1013);
    ws._alive = true; ws.on('pong', () => { ws._alive = true; });
    const authT = setTimeout(() => { if (!ws._id) ws.close(1008); }, 15000); ws.on('close', () => clearTimeout(authT));
    let bytes = 0, windowEnd = 0;
    send(ws, { t: 'challenge', nonce: challenge(ws) });

    ws.on('message', (buf) => {
      const now = Date.now(); if (now > windowEnd) { windowEnd = now + 60000; bytes = 0; }
      bytes += buf.length; if (bytes > MAX_BYTES_MIN) return ws.close(1008);
      let m; try { m = JSON.parse(buf.toString()); } catch (_) { return ws.close(1007); }
      if (!m || typeof m !== 'object') return;
      ws._alive = true;
      if (m.t === 'ping') return;
      if (m.t === 'hello' && !ws._id) {
        if (!/^\d{10}$/.test(String(m.id)) || !goodSig(m, ws._nonce)) return ws.close(1008);
        const fp = crypto.createHash('sha256').update(m.pub).digest('base64');
        if (known[m.id] && known[m.id] !== fp) return send(ws, { t: 'taken', nonce: challenge(ws) });
        if (!known[m.id]) { if (limit('new|' + ip, MAX_NEW_PER_HOUR, 3600000)) return ws.close(1013); known[m.id] = fp; save(); }
        const old = live.get(m.id); if (old && old !== ws) { old._id = null; old.close(4000); }
        ws._id = m.id; live.set(m.id, ws); return send(ws, { t: 'ready' });
      }
      if (m.t === 'to' && ws._id && m.data) {
        if (m.data.s === 'req' && limit('req|' + ip, MAX_REQ_MIN, 60000)) return send(ws, { t: 'unreachable', to: m.to });
        const dst = live.get(String(m.to));
        // един и същ отговор за „няма такъв номер" и „не е на линия"
        if (!dst) return send(ws, { t: 'unreachable', to: m.to });
        if (dst.bufferedAmount > 32 * 1024 * 1024) return ws.close(1013);
        send(dst, { t: 'from', from: ws._id, data: m.data });
      }
    });
  });
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws._alive) { ws.terminate(); continue; } ws._alive = false; try { ws.ping(); } catch (_) {} } }, 40000);

  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, host, () => ok({ port: server.address().port, known, stop: () => { clearInterval(beat); clearInterval(sweep); if (saveT) flush(); for (const w of wss.clients) w.terminate(); wss.close(); server.close(); } }));
  });
}

if (require.main === module) {
  const dataFile = process.env.AUTHSYNC_DATA || path.join(__dirname, 'data', 'numbers.json');
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  start({ port: Number(process.env.AUTHSYNC_PORT || 7714), dataFile }).then((s) => {
    console.log('Pupikes authsync слуша на :' + s.port);
    for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { s.stop(); process.exit(0); });
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { start };
