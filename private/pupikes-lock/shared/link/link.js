// Version: 1.0253
/* Прехвърляне като в Pupikes-SendTo: същият сървър само запознава двата компютъра, а файлът минава направо между тях (WebRTC).
   host е компютърът на администратора: чака под дълъг таен код. guest е другият: идва с кода от подписаната команда. */
'use strict';
const TURN = { username: 'pupikes', credential: 'PupikesTurn2026' }, H = 'take.offbitch.com';
const ICE = { iceServers: [{ urls: 'stun:' + H + ':3478' }, { urls: 'turn:' + H + ':3478?transport=udp', ...TURN }, { urls: 'turn:' + H + ':3478?transport=tcp', ...TURN }, { urls: 'turns:' + H + ':5349?transport=tcp', ...TURN }] };
const CH = 64 * 1024, HIGH = 8 << 20, me = 'r' + crypto.randomUUID();
(async () => {
  const { host, code, data, url } = await link.opt(), peers = new Map(); let ws, over = false, timer;
  const say = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }, sig = (to, d) => say({ type: 'signal', to, data: d });
  const knock = () => { if (!host && !over && !peers.size) sig(code, { kind: 'ready' }); };
  const drop = (id) => { const p = peers.get(id); if (!p) return; peers.delete(id); clearTimeout(p.t); clearInterval(p.w); try { p.pc.close(); } catch {} if (!host) { clearTimeout(timer); timer = setTimeout(knock, 5000); } };
  async function send(id, p) {
    const c = p.ch; c.bufferedAmountLowThreshold = 1 << 20; c.send(JSON.stringify({ f: 'meta', size: data.byteLength }));
    for (let o = 0; o < data.byteLength; o += CH) {
      if (c.bufferedAmount > HIGH) await new Promise((r) => { c.onbufferedamountlow = r; }); if (c.readyState !== 'open') return; c.send(data.slice(o, o + CH)); link.step(Math.min(o + CH, data.byteLength) - Math.min(c.bufferedAmount, o), data.byteLength);
    }
    c.send(JSON.stringify({ f: 'end' }));
  }
  function wire(id, p, c) {
    p.ch = c; c.binaryType = 'arraybuffer'; let parts = [], got = 0, size = 0;
    c.onopen = () => { clearTimeout(p.t); if (data) send(id, p).catch(() => drop(id)); }; c.onclose = () => drop(id);
    c.onmessage = async (e) => {
      p.at = Date.now(); if (typeof e.data !== 'string') { got += e.data.byteLength; if (!size || got > size) return drop(id); parts.push(e.data); link.step(got, size); return; }
      const m = JSON.parse(e.data); if (m.f === 'meta') { parts = []; got = 0; size = Number(m.size) || 0; if (size > 6e8) drop(id); }
      else if (m.f === 'end') { const ok = got === size && await link.got(await new Blob(parts).arrayBuffer()); parts = []; c.send(JSON.stringify({ f: ok ? 'ok' : 'bad' })); if (!host) { over = !!ok; setTimeout(() => (ok ? link.sent() : link.bad('sha256')), 1500); } }
      else if (m.f === 'ok') { if (!host) over = true; link.sent(); if (host) drop(id); } else if (m.f === 'bad') { link.bad('sha256'); drop(id); }
    };
  }
  function peer(id) {
    drop(id); const pc = new RTCPeerConnection(ICE), p = { pc, ice: [], at: Date.now() }; peers.set(id, p); p.t = setTimeout(() => drop(id), 45000);
    p.w = setInterval(() => { if (['failed', 'closed'].includes(pc.connectionState)) drop(id); }, 3000);
    pc.onicecandidate = (e) => { if (e.candidate) sig(id, { kind: 'ice', candidate: e.candidate.toJSON() }); }; pc.ondatachannel = (e) => wire(id, p, e.channel); return p;
  }
  const known = async (p, sdp) => { await p.pc.setRemoteDescription(sdp); p.set = true; for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); };
  async function on(m) {
    if (m.type === 'error') { if (!host && !over) { clearTimeout(timer); timer = setTimeout(knock, 5000); } return; }
    if (m.type === 'hello-ok') return knock(); if (m.type !== 'signal' || !m.data) return; const id = m.from, d = m.data; let p = peers.get(id);
    if (host && d.kind === 'ready') { p = peer(id); wire(id, p, p.pc.createDataChannel('file')); await p.pc.setLocalDescription(await p.pc.createOffer()); sig(id, { kind: 'offer', sdp: p.pc.localDescription.toJSON() }); }
    else if (!host && id === code && d.kind === 'offer') { p = peer(id); await known(p, d.sdp); await p.pc.setLocalDescription(await p.pc.createAnswer()); sig(id, { kind: 'answer', sdp: p.pc.localDescription.toJSON() }); }
    else if (p && host && d.kind === 'answer') await known(p, d.sdp); else if (p && d.kind === 'ice') { if (p.set) await p.pc.addIceCandidate(d.candidate).catch(() => {}); else p.ice.push(d.candidate); }
  }
  (function connect() { ws = new WebSocket(url); ws.onopen = () => say({ type: 'hello', id: host ? code : me }); ws.onclose = () => setTimeout(connect, 5000); ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } on(m).catch(() => {}); }; })();
  setInterval(() => { say({ type: 'ping' }); knock(); }, 25000);
})();
