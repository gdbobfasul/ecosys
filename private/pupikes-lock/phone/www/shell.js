// Version: 1.0253
/* Обвивката на телефона: сдвояване с QR, шифрована връзка до -admin през моста и показване на екраните, които идват от него.
   Описание на връзката: master/phones.cjs. Самите екрани: master/renderer (+ phone.css, phone.js, phone-api.js). */
'use strict';
(() => {
  const $ = (id) => document.getElementById(id), LK = 'pl.lang', enc = new TextEncoder(), dec = new TextDecoder();
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const norm = (l) => (PT.d[l] ? l : /^zh/i.test(l) ? 'zh-Hant' : PT.d[String(l).slice(0, 2)] ? String(l).slice(0, 2) : 'en'), cur = () => norm(localStorage.getItem(LK) || navigator.language), t = (k) => PT.d[cur()][PT.keys.indexOf(k)];
  const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), to64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); };
  const rnd = (n) => to64(crypto.getRandomValues(new Uint8Array(n)));
  let link = load('ph.link'), ws = null, S = null, token = null, seq = 0, chain = Promise.resolve(), rx = Promise.resolve(), role = null, shown = null, tries = 0, timer = null, state = 'wait', stream = null;
  const wait = new Map(), cache = new Map(), subs = {}, emit = (k, d) => (subs[k] || []).forEach((f) => { try { f(d); } catch {} });

  // ── връзката ──
  const key = async (raw, cn, sn, who) => crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(cn + '|' + sn), info: enc.encode('pupikes-phone-' + who) }, await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']), 256), 'AES-GCM', false, [who === 'p' ? 'encrypt' : 'decrypt']);
  const iv = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setUint32(8, n); return b; };
  const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const send = (o) => { const s = S; chain = chain.then(async () => { if (!s || s !== S || !ws || ws.readyState !== 1) return; const b = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv(s.out++) }, s.kp, enc.encode(JSON.stringify(o))); if (s === S) ws.send(JSON.stringify({ type: 'p', b: to64(new Uint8Array(b)) })); }).catch(() => {}); };
  function connect() {
    clearTimeout(timer); if (!link) return; if (ws) { ws.onclose = ws.onmessage = null; ws.close(); } S = null; const me = ws = new WebSocket(link.url), cn = rnd(18);
    me.onopen = () => me.send(JSON.stringify({ type: 'hello', want: 'home', phone: link.id, n: cn }));
    me.onmessage = (e) => { rx = rx.then(async () => {
      if (me !== ws) return; const m = JSON.parse(e.data);
      if (m.type === 'away') { S = null; set('away'); return; }
      if (m.type === 'phone') { if (m.gone) { set('gone'); return; } const raw = un64(link.key), k = { kp: await key(raw, cn, m.n, 'p'), ka: await key(raw, cn, m.n, 'a'), out: 0, in: 0 }; S = k; begin(); return; }
      if (m.type !== 'p' || !S) return; const s = S, o = JSON.parse(dec.decode(await inflate(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv(s.in++) }, s.ka, un64(m.b))))); if (s === S) got(o);
    }).catch(() => { if (me === ws && me.readyState === 1) me.close(); }); };
    me.onclose = () => { if (me !== ws) return; S = null; if (state === 'on') set('wait'); drop(); if (state !== 'gone') timer = setTimeout(connect, Math.min(15000, 1500 * ++tries)); };
  }
  const drop = () => { for (const [i, w] of wait) if (!w.get) { wait.delete(i); w.ok({ ok: false, error: 'net' }); } };      // питанията се повтарят след връзката; действията — никога сами
  function got(o) {
    if (o.ev) return emit(o.ev, o.d); const w = wait.get(o.i); if (!w) return; wait.delete(o.i);
    if (o.same) return w.ok(cache.get(w.k).r); if (w.get && o.h) cache.set(w.k, { h: o.h, r: o.r, at: Date.now() }); w.ok(o.r);
  }
  const raw = (c, q) => new Promise((ok) => { const i = ++seq; wait.set(i, { ok }); send({ i, c, q }); });
  async function begin() {
    drop(); const r = await raw('hi', { name: phoneName(), token }); if (!r) return;
    if (r.paired) { link = { url: link.url, ...r.paired }; save('ph.link', link); return connect(); }
    if (r.error) return; let ui = load('ph.ui'); if (!ui || ui.hash !== r.ui) { ui = await raw('ui'); if (!ui || !ui.files) return; try { save('ph.ui', ui); } catch {} shown = null; }
    tries = 0; role = r.role; if (!role) token = null; set('on'); page(ui, role ? 'index.html' : 'login.html'); for (const [i, w] of wait) if (w.get) send(w.msg(i));
  }
  const phoneName = () => { const m = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(navigator.userAgent); return m ? m[1] : 'Android'; };

  // ── екраните ──
  function page(ui, name) {
    if (shown === name) return; shown = name; const F = ui.files, js = (s) => '<script>' + s.replace(/<\/script/gi, '<\\/script') + '<\/script>', main = name === 'index.html';
    let h = F[name].replace(/<link rel="stylesheet"[^>]*>/, () => '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>' + F['style.css'] + '\n' + F['phone.css'] + '</style>' + js(F['phone-api.js'])).replace(/<script src="([\w-]+\.js)"><\/script>/g, (_m, f) => js(F[f]));
    if (main) h = h.replace('</body>', () => js(F['phone.js']) + '</body>'); else h = h.replace('class="login"', 'class="login phone"');
    for (const k in subs) delete subs[k]; $('app').srcdoc = h;
  }
  function get(c, q) {
    const k = c + JSON.stringify(q || {}), old = cache.get(k); if (old && Date.now() - old.at < 2500) return Promise.resolve(old.r);
    for (const w of wait.values()) if (w.k === k) return w.p; const i = ++seq, w = { k, get: true, msg: (n) => ({ i: n, c, q, h: (cache.get(k) || {}).h }) }; w.p = new Promise((ok) => { w.ok = (r) => { const x = cache.get(k); if (x) x.at = Date.now(); ok(r); }; }); wait.set(i, w); send(w.msg(i)); return w.p;
  }
  const act = async (c, q) => { if (!S) return { ok: false, error: 'net' }; const r = await raw(c, q); for (const x of cache.values()) x.at = 0; return r; };
  window.PHONE = {
    get, ask: act, on: (k, f) => (subs[k] = subs[k] || []).push(f), save: (url, name) => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); },
    login: async (p) => { const r = await act('login', p) || { ok: false }; if (r.ok) { token = r.token; role = r.role; cache.clear(); page(load('ph.ui'), 'index.html'); } return r; },
    logout: async () => { token = null; role = null; cache.clear(); await act('logout'); page(load('ph.ui'), 'login.html'); }
  };
  window.phoneBack = () => { if (stream) { stop(); return true; } const f = $('app').contentWindow; return state === 'on' && f && f.phoneBack ? f.phoneBack() : false; };

  // ── първият екран ──
  function set(s) {
    state = s; const seen = !!shown && s !== 'gone' && !!link; $('app').style.display = (s === 'on' || seen) ? 'block' : 'none'; $('home').style.display = (s === 'on' || seen) ? 'none' : 'flex'; $('bar').hidden = s === 'on' || !seen; draw();
  }
  function draw() {
    document.documentElement.lang = cur(); document.documentElement.dir = cur() === 'ar' ? 'rtl' : 'ltr'; for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
    const fresh = !link || state === 'gone'; $('need').hidden = $('scan').hidden = !fresh; $('again').hidden = fresh; const m = state === 'gone' ? t('gone') : link ? t(state === 'away' ? 'away' : 'wait') : ''; if (!stream) $('msg').textContent = m; $('bar').textContent = m; $('scan').textContent = t(stream ? 'stop' : 'scan');
  }
  const stop = () => { if (stream) stream.getTracks().forEach((x) => x.stop()); stream = null; $('video').hidden = true; draw(); };
  function pair(txt) { const p = String(txt).split('|'); if (p[0] !== 'PCM1' || p.length !== 4 || !/^wss?:\/\//.test(p[1])) return false; stop(); link = { url: p[1], id: p[2], key: p[3] }; token = null; shown = null; tries = 0; set('wait'); connect(); return true; }
  $('scan').onclick = async () => {
    if (stream) return stop(); try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); } catch { $('msg').textContent = t('cam'); return; }
    const v = $('video'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); v.hidden = false; v.srcObject = stream; await v.play(); draw(); $('msg').textContent = '';
    const look = () => { if (!stream) return; if (v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; x.drawImage(v, 0, 0); const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (r && r.data) { if (pair(r.data)) return; $('msg').textContent = t('bad'); } } setTimeout(look, 150); }; look();
  };
  $('again').onclick = () => { if (ws) { ws.onclose = null; ws.close(); ws = null; } clearTimeout(timer); link = null; shown = null; localStorage.removeItem('ph.link'); set('wait'); };
  $('lang').innerHTML = Object.entries(PT.names).map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join(''); $('lang').value = cur(); $('lang').onchange = () => { localStorage.setItem(LK, $('lang').value); draw(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) return S && send({ c: 'sleep', q: true }); tries = 0; if (link && (!ws || ws.readyState > 1)) connect(); else if (S) send({ c: 'sleep', q: false }); });
  window.__pair = pair; set('wait'); connect();
})();
