/* Pupikes-Club-Manager — сървърът на мастера (чист, без Electron → тестваем headless).
 * Държи регистъра на машините през споделения модел (shared/model.cjs): офис/вкъщи, резервации,
 * бележки, задачи, ценоразпис, счетоводство. Препредава команди и състояние към агентите. */
'use strict';
const DESK = require('../client/desk.cjs');
const crypto = require('crypto');
const os = require('os');
const G = require('../shared/guard.cjs');
const { WebSocketServer } = require('ws');
let LAN = null; try { LAN = require('../shared/lan.cjs'); } catch { LAN = { newPair: () => undefined }; }   // няма го в Pupikes-Install-n-Learn
const M =require('../shared/model.cjs');
const CRS = require('../shared/courses.cjs');
const NOTES = require('./notes.cjs');
const TR = require('../shared/trainings.cjs');
const LOGIN = require('../shared/login.cjs');
const EXR = require('../shared/exercises.cjs'), LL = require('../shared/lesson-langs.cjs'), GRADE = require('../shared/grade.cjs');
const { Commands, PROG } = require('./commands.cjs');
let SEAL = null; try { SEAL = require('../shared/seal.cjs'); } catch {}                    // подпис и разбъркване на уроците за Install-n-Learn
// ИИ-мостът за инсталации работи САМО на сървъра (клиентските машини са без ИИ). Инжектируем за тест.
let DEFAULT_BRIDGE = null; try { DEFAULT_BRIDGE = require('../shared/ai-install-bridge.cjs'); } catch {}
let DEFAULT_AILAUNCH = null; try { DEFAULT_AILAUNCH = require('../shared/ai-launcher.cjs'); } catch {}

// Контролният канал (отдалечен оператор) иска парола. Без парола или с по-къса → каналът е ИЗКЛЮЧЕН.
const MIN_CONTROL_PASSWORD = 12;
const MAX_CONTROL_FAILS = 5;                    // грешни опити от един адрес…
const CONTROL_BLOCK_MS = 15 * 60 * 1000;        // …после адресът чака 15 минути

// Каквото идва от чужд компютър, се чисти, преди да стигне до екрана на администратора.
const CODE = /^PK-[0-9A-F]{4}-[0-9A-F]{4}$/, STATUS = (s) => (['waiting', 'active', 'expired', 'unlocked'].includes(s) ? s : 'waiting'), SEC = (n) => (n != null && Number.isFinite(Number(n)) ? Number(n) : null);
const MACS = (a) => (Array.isArray(a) ? a : []).map(x => String(x || '').trim().toUpperCase()).filter(x => /^[0-9A-F]{2}([:-][0-9A-F]{2}){5}$/.test(x)).slice(0, 8);
const VER = (v) => (typeof v === 'string' && /^\d{1,4}(\.\d{1,5}){1,3}$/.test(v) ? v : '');      // версията на клиента; до 1.0.51 не я казваше
const CANRUN = (r) => (r && r.v === 1 ? { v: 1, admin: r.admin === true, watch: Number(r.watch) > 0 ? Number(r.watch) : 0 } : null);
const DISKS = (a) => (Array.isArray(a) ? a : []).slice(0, 26).filter(d => d && /^[A-Za-z]:$/.test(d.drive)).map(d => ({ drive: d.drive, totalGB: Number(d.totalGB) || 0, freeGB: Number(d.freeGB) || 0 }));

const FAR = (ws) => !!ws.__remote && !ws.__proven;      // през интернет и не е доказан офис компютър
class LockServer {
  constructor({ store, saveStore, media, shots, runKey, siteAuth, onChange, installBridge, aiLauncher, controlPassword, lessons = true, club, places = false, signKey } = {}) {
    this._signKey = signKey || (() => null);  // CLUB_SIGN_KEY от .env
    this._places = places;                  // програмата на администратора: места 1–7, плащания и курсове на клуба
    this._club = club || (() => null);      // Install-n-Learn: данните на клуба (само се четат) — кои компютри има и кога са записани
    this._lessons = lessons;                // false = само кой е платил; уроците ги праща Pupikes-Install-n-Learn
    const pw = String(controlPassword || '');
    this._controlHash = pw.length >= MIN_CONTROL_PASSWORD ? crypto.createHash('sha256').update(pw).digest() : null;
    this._controlFails = new Map();         // адрес -> {n, until}
    this.store = M.ensureStore(store || {});
    this._bridge = installBridge || DEFAULT_BRIDGE;   // ИИ-предложение за безплатен официален инсталатор
    this._ai = aiLauncher || DEFAULT_AILAUNCH;        // авто-старт на избраната Ollama инстанция
    if (places) M.setupPlaces(this.store);
    this._migrateLegacy();                 // стар формат {clients} → {computers}
    this._migrateReservations();
    if (places) TR.tick(this.store);
    if (lessons) TR.tick(this.store);
    this._secret = crypto.randomBytes(16);  // за солта на непознати потребители
    this.saveStore = saveStore || (() => {});
    this._shots = shots || null;            // скрийншотите от компютрите (master/shots.cjs)
    this._media = media || null;            // { put(id, вид, данни), get(id, вид) }: големите неща да не тежат в общия файл
    const userOnChange = onChange || (() => {});
    // Контролните клиенти (операторски GUI по интернет) получават списъка при всяка промяна.
    this.onChange = (kind, data) => { try { userOnChange(kind, data); } catch {} if (kind === 'list') this._pushControllers(); };
    this.live = new Map();                  // code -> {ws, host, online, status, remainingSec, warn}
    if (places) this.live.set('ADMIN', this._ownComputer());
    this._guests = new Map();               // код → връзка, която чака да бъде приета
    this.controllers = new Set();           // ws на операторски контролни връзки
    this.runs = new Commands(this, runKey, siteAuth);  // команди до компютрите (CLUB_RUN_KEY от .env)
    this.wss = null;
  }

  _migrateLegacy() {
    const s = this.store;
    if (s.clients && Object.keys(s.computers).length === 0) {
      for (const [code, c] of Object.entries(s.clients)) {
        s.computers[code] = { code, seq: c.seq, name: c.name || String(c.seq), host: c.host || '', kind: 'unassigned', slot: null };
        s.nextSeq = Math.max(s.nextSeq, c.seq || 0);
      }
      delete s.clients;
    }
    // Записи с фиктивна машина (слот без реална офис машина) → без машина (операторът назначава).
    const real = new Set(M.officeSlots(s));
    if (!this._lessons) for (const e of (s.enrollments || [])) if (e.slot != null && !real.has(Number(e.slot))) e.slot = null;
  }

  // Старите резервации са вписани в дневника още при записването. Тези, чийто час не е минал, минават по новото правило.
  _migrateReservations() {
    const s = this.store, now = Date.now();
    for (const r of s.reservations) {
      if (r.amount != null) continue;
      const i = s.ledger.findIndex(e => e.item === 'reservation' && e.ts === r.fromTs && e.slot === r.slot && e.name === r.name);
      r.amount = i < 0 ? 0 : s.ledger[i].amount; r.posted = i < 0 || r.fromTs + r.hours * M.HOUR_MS <= now;
      if (!r.posted) s.ledger.splice(i, 1);
    }
  }

  start(port, host) {
    this.wss = new WebSocketServer(host ? { port, host } : { port });
    this.wss.on('connection', (ws, req) => this._onConn(ws, req));
    this.wss.on('error', e => this.onChange('error', String(e.message || e)));
    return this;
  }
  stop() { try { this.wss && this.wss.close(); } catch {} }

  // Намира кода на компютъра, назначен на даден офис слот (за адресиране по слот).
  _codeForSlot(slot) {
    slot = Number(slot);
    const c = Object.values(this.store.computers).find(x => x.kind === 'office' && x.slot === slot);
    return c ? c.code : null;
  }

  // Истинският адрес: X-Real-IP се приема САМО от локалния nginx, иначе може да се подправи.
  _peer(req) {
    const a = (req && req.socket && req.socket.remoteAddress) || '';
    const local = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
    return (local && req.headers['x-real-ip']) || a;
  }

  // Проверка на паролата на оператора. Връща null при успех или причината за отказ.
  _checkControl(password, peer) {
    if (!this._controlHash) return 'control-disabled';
    const now = Date.now();
    for (const [k, v] of this._controlFails) if (v.until <= now) this._controlFails.delete(k);
    const f = this._controlFails.get(peer);
    if (f && f.n >= MAX_CONTROL_FAILS) return 'too-many-attempts';
    const given = crypto.createHash('sha256').update(String(password || '')).digest();
    if (crypto.timingSafeEqual(given, this._controlHash)) { this._controlFails.delete(peer); return null; }
    this._controlFails.set(peer, { n: (f ? f.n : 0) + 1, until: now + CONTROL_BLOCK_MS });
    return 'bad-password';
  }

  // Истински компютри по MAC на мрежовите карти (до 8, за доказателство при кражба).
  // Дали даден адрес е в мрежата на администратора (своя подмрежа или локален).
  _sameLan(peer) {
    peer = String(peer || '').replace(/^::ffff:/, '');
    if (!peer || peer === '127.0.0.1' || peer === '::1' || peer.startsWith('net:')) return true;
    const ifs = os.networkInterfaces();
    for (const k in ifs) for (const a of ifs[k] || []) if (a.family === 'IPv4' && !a.internal) {
      const m = a.netmask.split('.').map(Number), ip = a.address.split('.').map(Number), p = peer.split('.').map(Number);
      if (p.length === 4 && ip.every((x, i) => (x & m[i]) === ((p[i] || 0) & m[i]))) return true;
    }
    return false;
  }
  // Един и същи отказан компютър опитва непрекъснато: едно известие на час, а данни за контакт — винаги.
  _report(kind, info) {
    const R = this._reports = this._reports || new Map(), k = kind + '|' + info.code + '|' + (info.user || ''), now = Date.now();
    if (!info.contact) { if (now - (R.get(k) || 0) < 3600000) return; if (R.size > 2000) R.clear(); R.set(k, now); }
    try { if (this.onIntrusion) this.onIntrusion(kind, info); } catch {}
  }
  // Client-home се слага на един компютър: първият вход я връзва за него, деинсталирането с паролата (или администраторът) я освобождава.
  _bound(code) { return Object.entries(this.store.students || {}).filter(([, s]) => s.home && s.home.code === code); }
  _sayBound(code) { this._send(code, { type: 'home-bound', list: this._bound(code).map(([user, s]) => ({ user, salt: s.salt, ver: G.verifier(s.key) })) }); }
  _freeHome(code, why) {
    const his = this._bound(code), c = this.store.computers[code]; for (const [, s] of his) delete s.home;
    if (why === 'uninstalled' && c) c.gone = Date.now();
    const l = this.live.get(code); if (l && l.ws && l.ws.__user) { l.ws.__user = null; this._sendRaw(l.ws, { type: 'kicked', reason: 'freed' }); try { l.ws.close(); } catch {} } else this._sayBound(code);
    this.saveStore(); this.onChange('list'); return { ok: true, n: his.length };
  }
  // Нов код от познат компютър, чийто стар запис е изключен = преинсталиран: пази си номера, името и записванията.
  // Залата се познава по мрежовата карта, домашният — по курсиста, който влиза (или по картата).
  _reinstalled(code, m, ws) {
    const S = this.store, nets = G.macs(m.macs), kind = m.want; if (S.computers[code] || !['office', 'home'].includes(kind) || (kind === 'office' && FAR(ws))) return;
    const was = Object.values(S.computers).filter(c => c.kind === kind && !c.virtual && !c.admin && !(this.live.get(c.code) || {}).online && (G.macs(c.macs).some(x => nets.includes(x)) || (kind === 'home' && ws.__user && c.last === ws.__user)) && !this._bound(c.code).length); if (was.length !== 1) return;
    const { pair, gone, code: old, ...rest } = was[0]; S.computers[code] = { ...rest, code, was: [...(rest.was || []), old].slice(-5), since: Date.now() }; delete S.computers[old]; this.live.delete(old);
    for (const x of [...(S.enrollments || []), ...(S.tasks || [])]) if (x.code === old) x.code = code; this.runs.moved(old, code); if (this._shots) try { this._shots.moved(old, code); } catch {}
  }
  // Събитие от моста на сървъра, случило се и докато тази програма е била спряна.
  hubEvent(ev) {
    if (ev.kind !== 'uninstalled') { if (this.onIntrusion) this.onIntrusion(ev.kind, ev.info, ev); return; }
    const { code, user, ts, proof } = ev.info || {}, s = LOGIN.find(this.store.students, user); if (!s || !s.home || s.home.code !== code || ev.at < s.home.at) return;       // старо събитие след ново вписване не важи
    if (proof === G.goneProof(s.key, code, ts)) this._freeHome(code, 'uninstalled');
  }

  // От кой адрес в интернет е всеки офис компютър. Сам ли е на адрес, различен от този на останалите, 15 минути по-късно собственикът получава писмо.
  _where(code, peer) {
    const S = this.store, W = S.where = S.where || {}; peer = String(peer || '').replace(/^net:/, ''); if (!peer) return; W[code] = { peer, at: Date.now() }; this.saveStore();
    const t = setTimeout(() => { const c = S.computers[code], l = this.live.get(code); if (c && l && l.online && W[code] && W[code].peer === peer && c.away !== peer && this._alone(code)) { c.away = peer; this.saveStore(); this._report('office-foreign', { code, peer, host: c.host || l.host, macs: c.macs || [] }); } }, 900000); if (t.unref) t.unref();
  }
  _seats(ms) { const S = this.store, now = Date.now(); return Object.entries(S.where || {}).filter(([k, w]) => (S.computers[k] || {}).kind === 'office' && (now - w.at < ms || (this.live.get(k) || {}).online)); }
  _alone(code) { const at = this.store.where[code].peer, rest = this._seats(24 * M.HOUR_MS).filter(([k]) => k !== code); return rest.length > 0 && !rest.some(([, w]) => G.sameNet(w.peer, at)) && !(this.netPeer && G.sameNet(this.netPeer, at)); }
  // Адресите на залата (поне два офис компютъра от един адрес през последния месец): по тях сървърът познава нов офис компютър.
  clubNets() { const l = this._seats(30 * 24 * M.HOUR_MS).map(([, w]) => w.peer); return [...new Set(l.filter((p, i) => l.some((q, j) => i !== j && p === q)))].slice(0, 10); }

  _onConn(ws, req) {
    const peer = this._peer(req);
    let code = null, guest = null;          // guest = домашен компютър от интернет, който клубът още не познава: може само да влезе с потребител
    const enter = (m) => {
      // Office само в мрежата на клуба: чужда подмрежа → отказ + известие до собственика (IP, MAC, име, час).
      if (m.want === 'office' && this._places && !ws.__remote && code !== 'ADMIN' && !this._sameLan(peer)) {
        const info = { code, peer, host: String(m.host || '').slice(0, 80), macs: MACS(m.macs) };
        this._report('office-foreign', info); ws.__denied = { kind: 'office-foreign', info };
        this._sendRaw(ws, { type: 'denied', reason: 'foreign' });
        const timer = setTimeout(() => { try { ws.close(); } catch {} }, 600000); if (timer.unref) timer.unref(); return;   // чака по избор контакт от човека, после затваря
      }
      if (this._places) this._reinstalled(code, m, ws);
      const c = M.registerComputer(this.store, { code, host: String(m.host || '').slice(0, 80) }); guest = null; if (this._guests.get(code) === hail) this._guests.delete(code);
      // Програмата сама казва какъв е компютърът: home → домашен, office → офис на първото свободно място (номерът се сменя при администратора). През интернет не се става офис.
      if (m.want === 'home' && c.kind === 'unassigned') M.assignComputer(this.store, code, 'home');
      // Компютърът на самия администратор не става офис сам, за да не се заключи.
      if (m.want === 'office' && this._places && !FAR(ws) && String(m.host || '').toLowerCase() !== require('os').hostname().toLowerCase() && c.kind !== 'office' && !c.admin) { M.assignComputer(this.store, code, 'office'); M.setupPlaces(this.store); }
      c.ver = VER(m.v); if (Array.isArray(m.macs)) c.macs = MACS(m.macs); if (ws.__user) { delete c.gone; if (c.kind === 'home') c.last = ws.__user; }
      if ((m.want === 'home' || m.want === 'office') && c.kind !== 'unassigned') c.declared = true;   // типът е подаден от програмата → не се сменя повече
      const pair = m.pair != null && !c.pair ? (c.pair = LAN.newPair()) : undefined; this.saveStore();   // ключът се дава веднъж, от клиент през мрежата на клуба (през интернет m.pair липсва)
      this.live.set(code, { wait: !!m.learn && !ws.__have, lang: ws.__lang || 'bg', ws, host: String(m.host || c.host || '').slice(0, 80), online: true, status: STATUS(m.status), remainingSec: SEC(m.remainingSec), warn: null, disks: DISKS(m.disks), run: CANRUN(m.run) });
      this._send(code, { type: 'welcome', code, seq: c.seq, name: c.name, kind: c.kind, slot: c.slot, pair });
      if (c.kind === 'home') this._sayBound(code);
      this._pushStateTo(code);            // текущи резервации/задачи/бележка за слота
      if (this._places) this.runs.deliver(code);
      this.onChange('list');
    };
    const hail = () => { if (!guest) return; if (guest.want === 'office') ws.__proven = true; enter(guest); if (ws.__proven) this._where(code, peer); };
    ws.on('message', buf => {
      let m; try { m = JSON.parse(buf); } catch { return; }
      // ── Контролен канал (операторски GUI по интернет) ──
      if (!m || typeof m !== 'object') return;
      if (ws.__denied) { if (m.type === 'contact' && typeof m.text === 'string') { this._report(ws.__denied.kind, { ...ws.__denied.info, contact: String(m.text).slice(0, 2000) }); try { ws.close(); } catch {} } return; }
      if (m.type === 'contact') { if (ws.__twice && typeof m.text === 'string') { this._report('home-reinstall', { ...ws.__twice, contact: m.text.slice(0, 2000) }); ws.__twice = null; } return; }
      if (m.type === 'control-hello') {
        const error = this._checkControl(m.password, peer);
        if (error) { this._sendRaw(ws, { type: 'control-denied', error }); ws.close(); return; }
        this.controllers.add(ws); ws.__control = true; this._sendRaw(ws, { type: 'list', list: this.list() }); return; }
      if (m.type === 'cmd' && ws.__control) { const r = this.cmd(m.cmd || {}); this._sendRaw(ws, { type: 'cmd-result', id: m.id, result: r }); return; }
      if (m.type === 'hello') {
        code = String(m.code || '').trim(); if (!code || code === 'ADMIN') { code = null; return; }   // №1 няма клиентска част
        const known = this.store.computers[code]; ws.__pc = { code, peer, host: String(m.host || '').slice(0, 80), macs: MACS(m.macs) };
        if (ws.__remote && m.want === 'office' && this._places && CODE.test(code)) {      // офис компютър през интернет: познатият доказва ключа си, новият чака администраторът да впише кода му
          const pair = known && known.kind === 'office' && !known.virtual && known.pair; guest = null;
          if (pair && m.net && m.net.id === pair.id) { ws.__prove = { code, key: pair.key, nonce: crypto.randomBytes(24).toString('hex'), m: { ...m, pair: undefined } }; code = null; this._sendRaw(ws, { type: 'prove', nonce: ws.__prove.nonce }); return; }
          if (known) { code = null; ws.close(); return; }
          guest = m; this._guests.set(code, hail); hail.office = true; this._sendRaw(ws, { type: 'welcome', code, guest: true }); return;
        }
        if (ws.__remote) {                  // през интернет: само домашни; непознатият чака вход на курсист или кода му при администратора
          if (m.want !== 'home' || !CODE.test(code) || (known && known.kind === 'office')) { code = null; ws.close(); return; }
          m = { ...m, pair: undefined }; if (!known || known.kind !== 'home') { guest = m; this._guests.set(code, hail); this._sendRaw(ws, { type: 'welcome', code, guest: true }); return; }
        }
        enter(m); if (this._places && m.want === 'office' && code) this._where(code, this.netPeer);
      } else if (m.type === 'proof' && ws.__prove) {
        const p = ws.__prove, c = this.store.computers[p.code]; ws.__prove = null; if (!c || !c.pair || c.pair.key !== p.key || !LAN.same(m.sig || '', LAN.proof(p.key, p.nonce, p.code))) { ws.close(); return; }
        code = p.code; ws.__proven = true; enter(p.m); this._where(code, peer);
      } else if (m.type === 'have' && code) {                // какви уроци пази компютърът и на какъв език ги иска; дотогава не му се пращат
        const v = m.vers && typeof m.vers === 'object' ? m.vers : {}; ws.__have = { owner: m.owner ? LOGIN.norm(m.owner) : null, vers: Object.fromEntries(Object.entries(v).slice(0, 50).filter(([k, x]) => /^\d+$/.test(k) && /^[0-9a-f]{32}$/.test(x))) }; ws.__lang = LL.CODES.includes(m.lang) ? m.lang : 'bg';
        const l = this.live.get(code); if (l && l.ws === ws) { l.wait = false; l.lang = ws.__lang; this._syncEnrolls(code); }
      } else if (guest && (guest.want === 'office' || !['login', 'login-proof'].includes(m.type))) { return;
      } else if (m.type === 'status' && code) {
        const l = this.live.get(code) || { ws, online: true };
        l.online = true; l.status = STATUS(m.status); l.remainingSec = SEC(m.remainingSec); if (m.host) l.host = String(m.host).slice(0, 80); if (m.disks) l.disks = DISKS(m.disks); l.ws = ws;
        this.live.set(code, l); this.onChange('list'); if (this._places) this.runs.deliver(code);
      } else if (m.type === 'run-result' && code && this._places) { this.runs.result(code, m);
      } else if (m.type === 'ai-work' && code && this._places) { if (this.onWork) this.onWork(code, m);
      } else if (m.type === 'programs' && code && this._places) this._takeProgs(code, m);
      else if (m.type === 'desk' && code && this._places) { this._takeDesk(code, m);
      } else if (m.type === 'run-ready' && code) { const l = this.live.get(code); if (l) { l.run = CANRUN(m.run); this.onChange('list'); if (this._places) this.runs.deliver(code); }
      } else if (m.type === 'warn-reserve' && code) {
        const l = this.live.get(code); if (l) { l.warn = { minutesLeft: m.minutesLeft, name: m.name }; this.onChange('list'); }
      } else if (m.type === 'task-result' && code) {
        const t = (this.store.tasks || []).find(x => x.id === Number(m.taskId));
        if (t && (!FAR(ws) || t.code === code)) {
          if (m.proposal && !FAR(ws)) t.payload = Object.assign({}, t.payload, { proposal: m.proposal });
          M.setTaskStatus(this.store, t.id, m.status || (m.ok ? 'done' : 'failed'), m.log);
          this.saveStore(); this.onChange('list');
        }
      } else if ((m.type === 'login' || m.type === 'login-proof' || m.type === 'logout') && code && (this._lessons || this._places)) {
        this._login(ws, m, peer);
        if (ws.__user && guest) enter(guest); else if (this._places && !guest) this._syncEnrolls(code);
      } else if (m.type === 'backup-reply' && code) { if (!FAR(ws) && this.onBackup) this.onBackup(code, m);
      } else if (m.type === 'shot' && code) {               // човекът е натиснал клавишите за скрийншот
        if (!this._shots) return; let ok = false; try { ok = this._shots.put(code, m); } catch (e) { console.error('скрийншот:', e.message); }
        this._sendRaw(ws, { type: 'shot-ok', id: Number(m.id) || 0, ok }); if (ok) this.onChange('list');
      } else if (m.type === 'train-time' && code) {        // колко време е ползван урокът: общо за деня, от всеки компютър отделно
        const e = this.store.enrollments.find(x => x.id === Number(m.id)), c = this.store.computers[code] || {}, sec = Math.min(86400, Math.max(0, Math.floor(Number(m.sec) || 0)));
        const his = e && ((e.code && e.code === code) || (ws.__user && e.user === ws.__user) || (c.kind === 'office' && e.slot != null && Number(e.slot) === c.slot));
        if (!his || !sec || !/^\d{4}-\d\d-\d\d$/.test(m.date || '')) return;
        const T = this.store.trainTime = this.store.trainTime || [], was = T.find(x => x.id === e.id && x.date === m.date && x.code === code);
        if (was) was.sec = Math.max(was.sec, sec); else { T.push({ id: e.id, date: m.date, code, name: e.name, course: e.course, no: Number(m.no) || null, sec }); if (T.length > 5000) T.splice(0, T.length - 5000); }
        this.saveStore();
      } else if (m.type === 'lang' && code) {                // езикът, избран в Install-n-Learn: за компютъра или за един курс
        const l = this.live.get(code), c = this.store.computers[code] || {}; if (!l || !LL.CODES.includes(m.lang)) return;
        const e = m.id != null && this.store.enrollments.find(x => x.id === Number(m.id)), demo = l.demo;
        if (demo && (m.id == null || Number(m.id) === demo.id)) { this._sendDemo(code, m.lang); if (m.id != null) return; }   // примерният урок идва пак, на новия език
        if (e) { if (!((e.code && e.code === code) || (ws.__user && e.user === ws.__user) || (c.kind === 'office' && e.slot != null && Number(e.slot) === c.slot))) return; e.lang = m.lang; this.saveStore(); } else l.lang = ws.__lang = m.lang;
        this._syncEnrolls(code);
      } else if (m.type === 'train-answer' && code) {
        if (this._demos && this._demos.has(Number(m.id))) return;      // примерен урок: нищо не се записва
        const own = this.store.enrollments.find(x => x.id === Number(m.id)), pc = this.store.computers[code] || {}, his = own && ((own.code && own.code === code) || (ws.__user && own.user === ws.__user) || (pc.kind === 'office' && own.slot != null && Number(own.slot) === pc.slot)) ? own : null;
        const res = Array.isArray(m.given) ? his && this._score(his, String(m.dateKey), m.given, LL.CODES.includes(m.lang) ? m.lang : 'bg') : null; if (Array.isArray(m.given) && !res) return;
        const rec = M.recordAnswer(this.store, { enroll: his ? his.id : null, score: res && res.score, exam: res && res.exam, audio: typeof m.audio === 'string' && m.audio.length < 2e6 && /^data:audio\/webm;base64,[A-Za-z0-9+/=]+$/.test(m.audio) ? m.audio : null, code, name: ws.__user ? (LOGIN.find(this.store.students, ws.__user) || {}).name : this._seatName(code, m), course: m.course, groupStart: m.groupStart, dateKey: m.dateKey, lessonNo: res ? res.no : m.lessonNo, taskId: m.taskId, text: res ? res.text : String(m.text || '').slice(0, 20000), drawing: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(m.drawing || '') ? m.drawing : null });
        if (this._media) for (const k of ['drawing', 'audio']) if (rec[k]) { this._media.put(rec.id, k, rec[k]); (rec.media = rec.media || []).push(k); rec[k] = null; }
        this.saveStore(); if (rec.score) this._syncEnrolls(code);
        this.onChange('train-answer', rec);
        this.onChange('list');
      }
    });
    ws.on('close', () => {
      this.controllers.delete(ws);
      if (code && this._guests.get(code) === hail) this._guests.delete(code);
      if (code) { const l = this.live.get(code); if (l && l.ws === ws) { l.online = false; l.status = 'offline'; } this.onChange('list'); }
    });
    ws.on('error', () => {});
  }

  // Вход на курсист: име → случайно число → доказателство за паролата. След 5 грешки този потребител чака 15 минути.
  _login(ws, m, peer) {
    const S = this.store, user = LOGIN.norm(m.user), key = 'user|' + peer + '|' + user, now = Date.now();
    if (m.type === 'logout') { ws.__user = null; ws.__have = null; this.onChange('list'); return; }
    for (const [k, v] of this._controlFails) if (v.until <= now) this._controlFails.delete(k);
    const f = this._controlFails.get(key);
    if (f && f.n >= MAX_CONTROL_FAILS) return this._sendRaw(ws, { type: 'login-fail', error: 'wait' });
    if (m.type === 'login') { ws.__try = { user, nonce: LOGIN.nonce() }; return this._sendRaw(ws, { type: 'login-challenge', salt: LOGIN.saltOf(S.students, user, this._secret), nonce: ws.__try.nonce }); }
    const t = ws.__try; ws.__try = null;
    if (!t || !LOGIN.check(S.students, t.user, t.nonce, m.proof)) {
      const k = 'user|' + peer + '|' + (t ? t.user : ''), was = this._controlFails.get(k);
      this._controlFails.set(k, { n: (was ? was.n : 0) + 1, until: now + CONTROL_BLOCK_MS });
      return this._sendRaw(ws, { type: 'login-fail', error: 'bad' });
    }
    const pc = ws.__pc, st = LOGIN.find(S.students, t.user), known = pc && S.computers[pc.code];
    if (this._places && pc && (!known || known.kind === 'home')) {
      if (st.home && st.home.code !== pc.code) {
        ws.__twice = { ...pc, user: t.user, first: (st.home.host || '?') + ' (' + st.home.code + ')' }; this._report('home-reinstall', ws.__twice);
        this._sendRaw(ws, { type: 'login-fail', error: 'bound' }); return this._sendRaw(ws, { type: 'denied', reason: 'reinstall' });
      }
      if (!st.home) st.home = { code: pc.code, host: pc.host, at: now }; if (known) { delete known.gone; known.last = t.user; } this.saveStore(); setImmediate(() => this._sayBound(pc.code));
    }
    for (const l of this.live.values()) if (l.ws && l.ws !== ws && l.ws.__user === t.user) { l.ws.__user = null; this._sendRaw(l.ws, { type: 'kicked' }); try { l.ws.close(); } catch {} }   // един курсист — само на един компютър
    ws.__user = t.user; setImmediate(() => this.onChange('list'));
    this._sendRaw(ws, { type: 'login-ok', user: t.user, name: LOGIN.find(S.students, t.user).name });
    if (this._lessons) for (const e of S.enrollments) if (e.user === t.user) this._sendRaw(ws, TR.courseData(S, e));   // в клуба ги праща _syncEnrolls
  }
  // Къде да отиде един курс: при всеки, влязъл с този потребител. Старите записи (без потребител) — по кода на компютъра.
  _toStudent(e, msg) {
    if (!msg) return;
    if (!e.user) { const c = e.code || (e.slot != null ? this._codeForSlot(e.slot) : null); if (c) this._send(c, msg); return; }
    for (const l of this.live.values()) if (l.ws && l.ws.__user === e.user) this._sendRaw(l.ws, msg);
  }
  _refreshGroup(id) { if (this._lessons) for (const e of this.store.enrollments) if (e.group === id) this._toStudent(e, TR.courseData(this.store, e)); }
  // Местата в залата и записаните часове — от клуба на същия компютър; ако го няма, от своите компютри.
  _hall() {
    const c = this._club(), own = M.officeSlots(this.store), S = c && c.computers ? c : this.store;
    return { seats: c && c.computers ? M.officeSlots({ computers: c.computers }) : own, booked: S.reservations || [] };
  }
  // Един курс, една програма, която го променя: по номера се знае чия е (виж CLUB_ID). Другата само го чете.
  _mine(id) { return (Number(id) >= M.CLUB_ID) === this._places; }
  // Install-n-Learn: курсистите, платили в клуба, получават уроците си тук.
  _importClub() {
    if (!this._lessons || Date.now() < (this._clubAt || 0) + 3000) return; this._clubAt = Date.now();
    const C = this._club(); if (!C || !C.computers || !C.computers.ADMIN) return;
    const S = this.store, his = (a) => (a || []).filter(x => x.id >= M.CLUB_ID), list = his(C.enrollments).map(e => ({ ...e, code: null })), json = JSON.stringify([list, his(C.groups)]);
    if (LOGIN.merge(S.students, C.students)) this.saveStore();
    if (json === this._clubJson) return; this._clubJson = json;
    const ids = new Set([...S.enrollments, ...list].map(e => e.group));
    for (const e of S.enrollments) if (!this._mine(e.id) && !list.some(x => x.id === e.id)) this._toStudent(e, { type: 'enroll-remove', id: e.id });
    S.enrollments = [...S.enrollments.filter(e => this._mine(e.id)), ...list];
    S.groups = [...S.groups.filter(g => this._mine(g.id)), ...JSON.parse(JSON.stringify(his(C.groups)))];
    this.saveStore(); for (const g of S.groups) if (ids.has(g.id)) this._refreshGroup(g.id);
  }
  // Клиентът няма уроци и календари: дните и часът на курса идват оттук, за да не заключи по време на урок.
  _withDates(e) { const g = this.store.groups.find(x => x.id === e.group) || {}, start = g.start || e.groupStart, cal = !e.dates && start && CRS.calendar(e.course, e.period, start, this.store.holidays), t = e.from ? [e.from, e.to] : g.from ? [g.from, g.to] : CRS.courseTime(e.course) || []; return { ...e, from: t[0], to: t[1], dates: e.dates || (cal ? cal.dates : []) }; }
  _approved(code, t) { const m = { type: 'task-approved', id: t.id, proposal: (t.payload || {}).proposal || null, licenseKey: (t.payload || {}).licenseKey || null }, k = this._signKey(); this._send(code, k ? SEAL.signJob(k, code, m) : m); }
  // Отговор от място в залата: чий е се вижда по записването.
  _seatName(code, m) { const c = this.store.computers[code] || {}, e = this.store.enrollments.find(x => x.course === m.course && (!m.groupStart || x.groupStart === m.groupStart) && ((x.code && x.code === code) || (c.kind === 'office' && x.slot != null && Number(x.slot) === c.slot))); return e ? e.name : null; }
  // Клубът: всеки компютър знае своите курсисти (да не се заключи в часа им) и получава уроците им: в залата по място, вкъщи по влезлия курсист.
  // Материал за около три седмици: миналата, тази и следващите две. Прозорецът се мести веднъж седмично, всеки ден за една седма от хората.
  _window(id) { const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000); return Math.floor((day + id % 7) / 7) * 7 - id % 7; }
  _lessonsOf(e, lang, date) {
    const w = this._window(e.id), day = (n) => new Date((w + n) * 86400000).toISOString().slice(0, 10), from = day(-7), to = day(21), g = this.store.groups.find(x => x.id === e.group) || {}, first = g.start && g.start > from ? CRS.addDays(g.start, 14) : to;
    const d = TR.courseData(this.store, e, LL.data(lang)), four = d && !date && d.group.entries.filter((x) => x.date < day(0)).slice(-4)[0], since = four && four.date < from ? four.date : from;      // и при празници стигат 4 учебни дни назад
    return EXR.attach(d, lang, date ? (x) => x === date : (x) => x >= since && x <= (first > to ? first : to));
  }
  // Опашка: уроците се подготвят един по един и заемат най-много половината от едно ядро; екранът и плащанията не чакат.
  _queueLessons(code, e, key) { this._jobs = this._jobs || new Map(); this._jobs.set(code + '|' + e.id, { code, e, key }); if (!this._working) { this._working = true; setImmediate(() => this._work()); } }
  _work() {
    const next = this._jobs.entries().next(); if (next.done) { this._working = false; return; } const [k, { code, e, key }] = next.value; this._jobs.delete(k); const t = Date.now();
    try {
      const l = this.live.get(code);
      if (l && l.online && !l.wait && l.enrolls && l.enrolls[e.id] === key) {                     // междувременно излязъл или сменен: не се праща
        const d = this._lessonsOf(e, e.lang || l.lang), sign = this._signKey(), x = d && (sign ? SEAL.sealCourse(sign, code, d) : d);
        if (x) { x.ver = crypto.createHash('md5').update(JSON.stringify(x)).digest('hex'); if (!this._hasIt(l, e, x.ver)) { if (l.ws && l.ws.__have) l.ws.__have.vers[e.id] = x.ver; this._send(code, x); } }
      }
    } catch (err) { this.onChange('error', err); }
    setTimeout(() => this._work(), Math.min(200, Date.now() - t));
  }
  // Клиентът пази уроците си: праща се само каквото е сменено (урок, език, плащане). Вкъщи — само ако са на същия курсист.
  _hasIt(l, e, ver) { const h = l.ws && l.ws.__have; return !!(h && h.vers && h.vers[e.id] === ver && (!h.owner || h.owner === l.ws.__user)); }
  _marks(id) { return (this.store.answers || []).filter(a => a.enroll === id && (a.score || a.grade != null)).slice(-12).map(a => ({ no: a.lessonNo, percent: a.score ? a.score.percent : null, grade: a.grade != null ? a.grade : null, note: a.note || '' })); }
  // Отговорите се проверяват тук наново, по ключа на администратора: сметнатото от чуждия компютър не се взима.
  _score(e, date, given, lang) {
    const d = this._lessonsOf(e, lang, date), l = d && CRS.lessonOn({ entries: d.group.entries, lessons: d.course.lessons }, date), ex = l && l.lesson && l.lesson.ex; if (!ex || !ex.length) return null;
    const cut = (s) => String(s == null ? '' : s).slice(0, 5000), g = ex.map((_x, i) => { const v = given[i]; return v == null ? null : typeof v === 'object' ? { text: cut(v.text), sec: Number(v.sec) || 0, skip: v.skip === true } : cut(v); }), r = GRADE.score(ex, g);
    return { exam: l.lesson.type === 'exam', no: l.no, score: { percent: r.percent, right: r.right, total: r.total, skipped: r.skipped, cpm: r.cpm, acc: r.acc, wrong: ex.map((x, i) => (r.ok[i] === false ? { q: x.q + (x.type === 'order' || x.type === 'dict' ? ': ' + x.a : ''), a: x.a, v: g[i] && g[i].text != null ? g[i].text : g[i] } : null)).filter(Boolean).slice(0, 40) }, text: ex.map((x, i) => (x.type === 'free' && g[i] ? x.q + '\n' + g[i] : '')).filter(Boolean).join('\n\n') };
  }
  // Примерен урок: избран урок от избран курс се отваря веднага на компютър в залата. Без избран номер — първият с упражнения.
  // Няма записване, плащане и график; отговорите не се пазят. След три часа се маха от списъка на компютъра.
  _demo(code, { course, period, no }) {
    const l = this.live.get(code), old = l && l.demo; if (old) { clearTimeout(old.timer); l.demo = null; }
    const id = this._demoId = Math.max((this._demoId || 0) + 1, Math.floor(Date.now() / 1000)); (this._demos = this._demos || new Set()).add(id);
    const r = this._sendDemo(code, (l && l.lang) || 'bg', { id, course: String(course || ''), period, no: Number(no) || 0 }); if (!r.ok) return r;
    if (l.status === 'waiting' || l.status === 'expired') this._send(code, { type: 'unlock' });
    l.demo.timer = setTimeout(() => { const n = this.live.get(code); if (n) n.demo = null; if (n && n.online) this._sendCourses(code, n); }, this._demoMs || 3 * 3600000); l.demo.timer.unref();
    return r;
  }
  _sendCourses(code, n) { this._send(code, { type: 'courses', ids: Object.keys(n.enrolls || {}).map(Number).concat(n.demo ? [n.demo.id] : []), marks: n.marks ? JSON.parse(n.marks) : {} }); }
  // Всички дни на курса, както ги вижда курсистът (уроци, практикуми, преговори, изпити): номерът е „Урок #…“ на екрана му.
  _demoCourse(course, period, lang, slot, id) {
    const all = CRS.PERIODS[course] || [], p = all.includes(period) ? period : all.slice(-1)[0]; if (!p) return null;
    const g = { id, course, period: p, start: CRS.nextStart(), from: '00:00', to: '23:59', go: true }, e = { id, name: '', course, period: p, place: 'club', slot, group: id, groupStart: CRS.dateKey(new Date()), endTs: null };
    const d = TR.courseData({ groups: [g], enrollments: [e], holidays: this.store.holidays }, e, LL.data(lang)); if (!d) return d;
    // Урок, който още не е написан: показва събраното от ИИ (само тук, не при курсистите)
    const key = CRS.contentKey(course, p), dir = process.env.PL_NOTES; if (dir) d.course = { ...d.course, lessons: d.course.lessons.map((l) => { const n = l.full || !l.id ? null : NOTES.notes(dir, key, l.id); return n ? { ...l, title: '📝 ' + l.title, slides: n.slides } : l; }) };
    return d;
  }
  // Отметки на курсовете: 1 = всеки ден в него (уроци, съботи, недели, изпити) е написан докрай, със снимките; 2 = всеки ден е и проверен. Един ден без отметка = курсът е без отметка.
  demoDone() { return { ok: true, marks: Object.fromEntries(Object.entries(CRS.PERIODS).flatMap(([course, all]) => all.map((period) => [course, period])).map(([course, period]) => { const r = this.demoList({ course, period, lang: 'bg' }); return [course + '|' + period, r.ok && r.list.length ? Math.min(...r.list.map((x) => x.mark)) : 0]; }).filter((x) => x[1])) }; }
  demoList({ course, period, lang }) { const d = this._demoCourse(String(course || ''), period, LL.CODES.includes(lang) ? lang : 'bg', 1, 1); if (!d) return { ok: false, error: 'bad-enrollment' };
    // mark 1 = написан докрай: целият текст (в дългите курсове и удължен) и всички снимки. mark 2 = освен това прочетен и поправен изцяло: списъкът е в private/uroci-arhiv/gotovi-uroci.json. Събота/неделя е готова, щом са готови частите ѝ към всички уроци от седмицата.
    let ok = new Set(); try { ok = new Set(JSON.parse(require('fs').readFileSync(process.env.PL_FINAL, 'utf8'))); } catch {}
    const byNo = new Map(d.course.lessons.map((l) => [l.n, l])), end = { practice: '-sat', review: '-sun' };
    const week = (l) => (l.sources || []).map((n) => byNo.get(n)).filter((y) => y && y.type !== 'exam');
    const seen = (l) => !!this.sitePics && this.sitePics.all(String(course), l.slides || []);      // и всички снимки вече да могат да се изтеглят
    const final = (x, l) => seen(l) && (l.type === 'exam' ? ok.has(l.id) : !!l.full) && (x.kind === 'core' ? ok.has(l.id) : ok.has(l.id) || !!end[l.type] && week(l).length > 0 && week(l).every((y) => ok.has(y.id + end[l.type])));
    const long = /^programming(_m6)?$/.test(CRS.contentKey(course, d.group.period)), whole = (x, l) => seen(l) && (l.type === 'exam' || (!!l.full && (!long || x.kind !== 'core' || l.slides.filter((s) => !s.blocks.some((b) => b.more)).length <= 1)));
    return { ok: true, list: d.group.entries.map((x) => { const l = x.kind === 'core' ? d.course.lessons[x.i] : x.lesson; return { no: x.no, title: l.title, full: !!l.full, mark: final(x, l) ? 2 : whole(x, l) ? 1 : 0 }; }) }; }
  _sendDemo(code, lang, fresh) {
    const { id, course, period, no } = fresh || this.live.get(code).demo, c = this.store.computers[code], l = this.live.get(code), sign = this._signKey(), today = CRS.dateKey(new Date());
    if (!c || c.kind !== 'office' || !CRS.PERIODS[course]) return { ok: false, error: 'not-office' };
    if (!l || !l.online) return { ok: false, error: 'offline' };
    const all = this._demoCourse(course, period, lang, c.slot, id), pick = all && (no ? all.group.entries.filter((x) => x.no === no) : all.group.entries.filter((x) => x.kind === 'core').slice(0, 8)); if (!pick || !pick.length) return { ok: false, error: 'bad-enrollment' };
    const days = new Set(pick.map((x) => x.date)), d = EXR.attach(all, lang, (x) => days.has(x)), of = (x) => (x.kind === 'core' ? d.course.lessons[x.i] : x.lesson), ready = d.group.entries.filter((x) => days.has(x.date)), x = ready.find((y) => (of(y).ex || []).length) || ready[0];
    d.course.lessons = [of(x)]; d.group.start = today; d.group.entries = [{ ...x, i: 0, date: today }];
    if (fresh) { l.demo = { id, course, period, no }; this._sendCourses(code, l); }                      // предишният примерен урок си отива
    this._send(code, sign ? SEAL.sealCourse(sign, code, d) : d);
    return { ok: true, id };
  }
  // Съобщение от Install-n-Learn на самия администраторски компютър: важи само смяната на езика на примерния урок.
  ownLang(m) {
    const l = this.live.get('ADMIN'); if (!l || !LL.CODES.includes(m.lang)) return; if (m.id == null) l.lang = m.lang;
    if (l.demo && (m.id == null || Number(m.id) === l.demo.id)) this._sendDemo('ADMIN', m.lang);
  }
  _syncEnrolls(only) {
    if (!this._places) return;
    for (const [code, l] of this.live) {
      const c = this.store.computers[code]; if (!c || !l.online || l.wait || (only && only !== code)) continue;
      const was = l.enrolls || {}, now = {}, marks = {};
      const user = l.ws && l.ws.__user;
      for (const e of this.store.enrollments) if ((e.code && e.code === code) || (user && e.user === user) || (c.kind === 'office' && e.slot != null && Number(e.slot) === c.slot)) {
        if (user && e.user === user) marks[e.id] = this._marks(e.id);
        now[e.id] = JSON.stringify([e, this.store.groups.find(g => g.id === e.group), this.store.holidays, e.lang || l.lang, this._window(e.id)]); if (was[e.id] !== now[e.id]) { this._send(code, { type: 'enroll', enrollment: this._withDates(e) }); this._queueLessons(code, e, now[e.id]); }
      }
      for (const id in was) if (!now[id]) this._send(code, { type: 'enroll-remove', id: Number(id) });
      if (Object.keys(was).join() !== Object.keys(now).join() || !l.enrolls || !l.synced || l.marks !== JSON.stringify(marks)) this._send(code, { type: 'courses', ids: Object.keys(now).map(Number).concat(l.demo ? [l.demo.id] : []), marks });   // които ги няма тук, клиентът маха
      l.enrolls = now; l.synced = true; l.marks = JSON.stringify(marks);
    }
  }
  // Не взимаме пари за час, който компютърът не може да даде.
  _cannotSell(code, h, user) {
    const l = this.live.get(code), c = this.store.computers[code], t = Date.now(); if (!l || !l.online) return { ok: false, error: 'offline' };
    if (c && c.admin && c.busy && !this._stay(code).sec) return { ok: false, error: 'work' };          // на №1 сега се върши офис работа
    const from = t + this._stay(code, user).sec * 1000; if (this._places && c && c.kind === 'office' && (t < new Date(t).setHours(M.openHour('hall'), 0, 0, 0) || from + h * M.HOUR_MS > new Date(t).setHours(M.ROOM_CLOSE, 0, 0, 0))) return { ok: false, error: 'closed' };
    const x = c && c.kind === 'office' && this._taken(c.slot, from, from + h * M.HOUR_MS, user); return x ? { ok: false, error: 'taken', at: x.fromTs, name: x.name, course: x.course || null } : null;
  }
  // „Инсталирай“: докъде е последното инсталиране, какво има на компютъра и какво е търсено за него
  _instState(code) { const c = this.store.computers[code], p = this.runs.lastOf(code, 'pcinfo'); return c ? { ok: true, last: this.runs.instOf(code), good: this.runs.lastGood(), pw: this.runs.powerOf(code), hw: c.hw ? c.hw.at : 0, rev: !!(c.hw && /^H\|rev\|2/m.test(c.hw.log)), cr: (this.runs.crashText(code) || {}).at || 0, read: p && { s: p.s, at: p.at }, finds: c.finds || [] } : { ok: false, error: 'no-such-computer' }; }
  quickOf(code) { const c = this.store.computers[code], cr = c && this.runs.crashText(code); return c && c.hw ? require('./quick.cjs').quick(c.hw.log, cr ? cr.log : '') : null; }
  // Последните 40 търсения остават при компютъра; повторено търсене отива най-отгоре
  _instFind(code, x) {
    const c = this.store.computers[code], s = (v, n) => String(v == null ? '' : v).replace(/[\x00-\x1f]/g, ' ').trim().slice(0, n); if (!c || !x || !['find', 'nvidia', 'winget', 'web'].includes(x.kind)) return { ok: false, error: 'empty' };
    const f = { kind: x.kind, at: Date.now() }; for (const [k, n] of [['q', 200], ['id', 120], ['title', 120], ['k', 20], ['x', 160]]) if (s(x[k], n)) f[k] = s(x[k], n);
    const same = (a) => JSON.stringify([a.kind, a.q, a.id, a.kind === 'nvidia' ? '' : a.k]); c.finds = [f, ...(c.finds || []).filter((a) => same(a) !== same(f))].slice(0, 40); this.saveStore(); return { ok: true };
  }
  _takeProgs(code, m) { const c = this.store.computers[code]; if (c && Array.isArray(m.list)) { c.progs = m.list.slice(0, 100).filter((x) => x && typeof x.exe === 'string' && PROG.test(x.exe)).map((x) => ({ exe: x.exe, v: VER(x.v) })); this.saveStore(); this.runs.firewall(code); this.runs.deskWin(code); this.onChange('list'); } }
  // Данните за Pupikes-Desk: пазят се заключени, както са дошли
  _takeDesk(code, m) {
      const c = this.store.computers[code]; if (!c) return; if (m.box === null) { if (!c.desk) return; delete c.desk; } else if (typeof m.box === 'string' && m.box.length < 4000 && /^[\w+/=.]+$/.test(m.box)) c.desk = { box: m.box, at: Date.now(), ...(c.kind === 'home' && { until: Math.min(Number(m.until) || 0, Date.now() + 169 * 3600000) }) }; else return;
      this.saveStore(); this.onChange('list');
  }
  // Командите за №1 ги върши самата -admin (master/own-run.cjs); отговорите ѝ идват тук.
  attachOwn(run) {
    const l = this.live.get('ADMIN'); if (!l) return; l.run = CANRUN(run);
    for (const t of this.store.tasks || []) if (t.kind === 'scan' && t.status === 'pending' && t.slot === (this.store.computers.ADMIN || {}).slot && !t.code) M.setTaskStatus(this.store, t.id, 'failed', 'INTERRUPTED');
    this.runs.deliver('ADMIN'); this.onChange('list');
  }
  fromOwn(m) {
    if (m.type === 'run-result') this.runs.result('ADMIN', m); else if (m.type === 'programs') this._takeProgs('ADMIN', m); else if (m.type === 'desk') this._takeDesk('ADMIN', m);
    else if (m.type === 'task-result') { M.setTaskStatus(this.store, m.taskId, m.status, m.log); this.saveStore(); this.onChange('list'); }
    else if (m.type === 'shot') { let ok = false; try { ok = !!this._shots && this._shots.put('ADMIN', m); } catch (e) { console.error('скрийншот:', e.message); } if (ok) this.onChange('list'); return ok; }
    return true;
  }
  // №1: клиентска част няма, платеното време го брои самата програма (c.until, пази се и след рестарт). Не се заключва.
  _ownComputer() {
    const self = this, c = () => self.store.computers.ADMIN || {}, sec = () => Math.max(0, Math.ceil(((c().until || 0) - Date.now()) / 1000));
    return { online: true, host: '', disks: [], set status(_v) {}, set remainingSec(_v) {}, get remainingSec() { return sec(); },
      get status() { return sec() ? 'active' : Date.now() - (c().until || 0) < 30 * 60000 ? 'expired' : 'waiting'; },   // половин час след края още може да се удължи
      ws: { readyState: 1, close() {}, send(x) {
        const m = JSON.parse(x), now = Date.now(), from = Math.max(now, c().until || 0);
        if (m.type === 'courses' || m.type === 'course-data') { if (self.onOwnLesson) self.onOwnLesson(m, !!self.live.get('ADMIN').demo); return; }      // примерният урок на този компютър
        if (['run', 'run-ok', 'programs-ask', 'task'].includes(m.type)) { if (self.onOwnRun) self.onOwnRun(m); return; }
        if (m.type === 'grant') c().until = (m.add ? from : now) + (m.sec || m.hours * 3600) * 1000; else if (m.type === 'extend') c().until = from + m.sec * 1000; else if (m.type === 'lock') { c().until = 0; c().user = null; } else return;
        self.saveStore();
      } } };
  }
  // Колко неизтекло платено време има човекът на компютъра (остатък или собственото му записване за този час).
  // На заключен компютър остатъкът е на същия човек; друг, който купува, започва отначало.
  _stay(code, user) {
    const c = this.store.computers[code] || {}, l = this.live.get(code) || {}, now = Date.now(), same = !user || user === 'неизвестен' || user === c.user;
    const left = l.remainingSec > 0 && (l.status === 'active' || (l.status === 'expired' && same)) ? l.remainingSec : 0;
    const b = c.kind === 'office' ? this.store.reservations.find(r => r.slot === c.slot && (same ? !c.user || r.name === c.user || l.status !== 'active' : r.name === user) && M.overlaps(r, now, now + 1)) || null : null;
    return { left, booking: b, sec: Math.max(left, b ? Math.floor((b.fromTs + b.hours * M.HOUR_MS - now) / 1000) : 0) };
  }
  // Какво може да се плати за компютър (code) или стая сега, или от избран час: само каквото се побира до следващия човек и до затваряне.
  _offers({ code, room, slot, people, name, fromTs } = {}) {
    const S = this.store, now = Date.now(), H = M.HOUR_MS; name = String(name || '').trim();
    const min = (t) => Math.ceil(t / 60000) * 60000, start = Math.max(min(now), new Date(now).setHours(M.openHour(room || 'hall'), 0, 0, 0)), later = (r, s, from) => { const b = (r === 'hall' ? S.reservations.filter(x => x.slot === s) : S.roomBookings.filter(x => x.room === r)).filter(x => x.fromTs >= from).sort((a, c) => a.fromTs - c.fromTs)[0]; return b ? { name: b.name, fromTs: b.fromTs, due: b.due || 0 } : null; };
    if (fromTs) return { ok: true, mode: 'book', busy: null, next: later(room, slot, fromTs), ...M.offers(S, { room, slot, people, from: Number(fromTs) }) };
    if (room === 'room3' || room === 'ps5') {
      const cur = M.currentIn(S, room, now), from = cur ? Math.max(M.freeFrom(S, room, now), start) : Math.max(M.freeFrom(S, room, now), new Date(now).setHours(M.openHour(room), 0, 0, 0));
      return { ok: true, mode: 'room', busy: cur ? { name: cur.name, until: cur.fromTs + cur.hours * H } : null, next: later(room, null, from), ...M.offers(S, { room, people, from, now: true }) };
    }
    const c = S.computers[code], l = this.live.get(code); if (!c || !l || !l.online) return { ok: false, error: 'offline' };
    const st = this._stay(code), who = st.booking && !st.left ? st.booking.name : c.user, busy = st.sec ? { name: who || '', until: now + st.sec * 1000 } : null;
    if (c.admin && c.busy && !st.sec) return { ok: false, error: 'work' };
    if (c.kind !== 'office') return { ok: true, mode: 'now', busy, next: null, ...M.offers(S, { room: 'hall', from: now + st.sec * 1000, limitless: true }) };
    let from = now + st.sec * 1000, mode = 'now', x; const same = !name || !who || name === who;
    if (st.sec && !same) { from = min(from) + 60000; mode = 'after'; }                       // друг човек: негов ред е след сегашния
    if (mode === 'after' || !st.sec) for (let i = 0; i < 50 && (x = this._taken(c.slot, from, from + 1, name)); i++) { from = min(x.fromTs + x.hours * H); mode = 'after'; }
    if (from < start && !st.sec) { from = start; mode = from > now + 60000 ? 'after' : 'now'; }
    if (mode === 'now' && !st.sec) from = now;
    return { ok: true, mode, slot: c.slot, busy, next: later('hall', c.slot, from), ...M.offers(S, { room: 'hall', slot: c.slot, from, name: mode === 'now' ? name || who : null, now: true }) };
  }
  // Може ли още време: докога е свободно, колко безплатно остава (модератор: общо 30 минути за престоя) и цените.
  _extendInfo({ code, room } = {}, by) {
    const S = this.store, now = Date.now(), pl = M.currentPricelist(S); let max, used, name, price, b = null;
    if (room) {
      b = room !== 'hall' && M.currentIn(S, room, now); if (!b) return { ok: false, error: 'nobody' };
      max = M.gapAfter(S, room, b); used = b.freeMin || 0; name = b.name; price = (h) => M.roomPrice(pl, { ...b, fromTs: b.fromTs + b.hours * M.HOUR_MS, hours: h });
    } else {
      const c = S.computers[code], l = this.live.get(code); if (!c || !l || !l.online) return { ok: false, error: 'offline' };
      const st = this._stay(code); if (st.left <= 0 && st.booking) b = st.booking; else if (!['active', 'expired'].includes(l.status) || !(l.remainingSec >= 0)) return { ok: false, error: 'nobody' };
      name = b ? b.name : c.user; used = (b ? b.freeMin : c.freeMin) || 0; price = (h) => M.timePrice(pl, h); max = 600;
      if (c.kind === 'office') { const from = now + st.sec * 1000; max = Math.floor((M.freeUntil(S, 'hall', c.slot, from, name) - from) / 60000); }
    }
    const prices = {}; for (let h = 1; h <= Math.min(12, Math.floor(max / 60)); h++) prices[h] = price(h);
    return { ok: true, name: name || '', max, free: Math.min(max, by === 'mod' ? Math.max(0, 30 - used) : 240), prices, booking: b };
  }
  _extend(p, by) {
    const S = this.store, i = this._extendInfo(p, by); if (!i.ok) return i;
    const h = Number(p.hours) || 0, min = Number(p.min) || 0, reason = String(p.reason || '').trim().slice(0, 200), b = i.booking, c = p.room ? null : S.computers[p.code];
    if (h) {
      if (!i.prices[h]) return { ok: false, error: 'busy' };
      if (p.paid !== true || Number(p.sum) !== i.prices[h]) return { ok: false, error: 'not-paid' };
      if (c) return this.cmd({ action: 'buyTime', code: p.code, hours: h, name: i.name }, by);
      b.hours += h; b.amount += i.prices[h];
    } else {
      if (!Number.isInteger(min) || min < 1 || min > i.free) return { ok: false, error: 'too-long' };
      if (by === 'mod' && reason.length < 3) return { ok: false, error: 'reason' };
      const own = b || c; own.freeMin = (own.freeMin || 0) + min;
      if (b) b.hours += min / 60; else { const l = this.live.get(p.code); this._send(p.code, { type: 'extend', sec: min * 60 }); l.remainingSec += min * 60; }
      (S.extra = S.extra || []).push({ ts: Date.now(), by, slot: c ? c.slot : null, room: p.room || null, name: i.name, min, reason }); S.extra = S.extra.slice(-2000);
    }
    if (b && b.slot != null) this._sendReservations(b.slot);
    this.saveStore(); this.onChange('list'); return { ok: true };
  }
  // Администраторът вижда и поправя времето, името и платеното на човека, който е на компютъра сега. Ако е по записване, се поправя то.
  _sitting(code) {
    const S = this.store, c = S.computers[code], l = this.live.get(code); if (!c || !l || !l.online) return { ok: false, error: 'offline' };
    const st = this._stay(code), now = Date.now(); if (st.booking && st.left <= 0) return { ok: true, booking: { ...st.booking, room: 'hall' } };
    if (!['active', 'expired'].includes(l.status) || !(l.remainingSec >= 0)) return { ok: false, error: 'nobody' };
    const own = this._stayPaid(c); return { ok: true, name: c.user || '', until: now + l.remainingSec * 1000, paid: own.reduce((n, e) => n + e.amount, 0) };
  }
  // Плащанията на сегашния престой; paidFrom = откога е човекът (buyTime). По-старите престои нямат такова: гледа се чие време още тече.
  _stayPaid(c) { const now = Date.now(); return (this.store.ledger || []).filter(e => e.item === 'time' && (c.slot != null ? e.slot === c.slot : e.slot == null && e.name === c.user) && (c.paidFrom ? e.ts >= c.paidFrom : e.name === c.user && e.from && e.from + e.hours * M.HOUR_MS > now)); }
  _editSitting(code, { name, until, paid } = {}) {
    const S = this.store, i = this._sitting(code), now = Date.now(); if (!i.ok || i.booking) return i.ok ? { ok: false, error: 'booking' } : i;
    const c = S.computers[code], l = this.live.get(code); name = String(name || '').trim().slice(0, 80); until = Number(until); paid = Number(paid);
    if (!name || !Number.isInteger(paid) || paid < 0 || paid > 1e6) return { ok: false, error: 'bad-sum' };
    const moved = Math.abs(until - i.until) >= 60000, sec = Math.round((until - now) / 1000); if (moved && !(sec >= 60 && sec <= 24 * 3600)) return { ok: false, error: 'bad-time' };
    if (moved && until > i.until && c.kind === 'office' && this._taken(c.slot, Math.max(now, i.until), until, i.name)) return { ok: false, error: 'busy' };
    const diff = paid - i.paid; c.paidFrom = c.paidFrom || Math.min(now, ...this._stayPaid(c).map(e => e.ts)); c.user = name;
    if (diff) M.recordPayment(S, { item: 'time', amount: diff, slot: c.slot, name }).edit = true;
    if (moved) { this._send(code, { type: 'grant', hours: 0, sec, add: false }); l.remainingSec = sec; l.status = 'active'; }
    this._edited({ code, slot: c.slot, was: { name: i.name, until: i.until, paid: i.paid }, now: { name, until: moved ? until : i.until, paid } }); return { ok: true };
  }
  _edited(x) { const S = this.store; (S.edits = S.edits || []).push({ ts: Date.now(), ...x }); S.edits = S.edits.slice(-1000); this.saveStore(); this.onChange('list'); }
  printed() { return { prices: { ...M.DEFAULT_PRICELIST.printer, ...M.currentPricelist(this.store).printer }, list: (this.store.ledger || []).filter(x => x.item === 'printer').slice(-30).reverse() }; }
  service() { return M.serviceState(this.store); }
  // Кое заема компютъра в [from, to): чуждо записване или обучение.
  _taken(slot, from, to, user) {
    return [...this.store.reservations.filter(r => r.slot === Number(slot) && r.name !== user && M.overlaps(r, from, to)), ...M.trainingsOn(this.store, slot, from, to)].sort((a, b) => a.fromTs - b.fromTs)[0] || null;
  }
  _afterTraining(r, id) { for (const s of Object.values(this.store.students || {})) if (s.home) this._sayBound(s.home.code);        // новата парола е и нов код за деинсталиране
    this._syncEnrolls(); this.saveStore(); if (id != null) this._refreshGroup(id); this.onChange('list'); return r; }

  _codeForTask(t) { return t.code || this._codeForSlot(t.slot); }

  _send(code, msg) { const l = code && this.live.get(code); try { if (l && l.ws && l.ws.readyState === 1) l.ws.send(JSON.stringify(msg)); } catch {} }
  // Офис компютрите, които сега са включени в мрежата на клуба (за копията на данните).
  officeOnline() { return [...this.live].filter(([code, l]) => code !== 'ADMIN' && l.online && l.ws && l.ws.readyState === 1 && !FAR(l.ws) && (this.store.computers[code] || {}).kind === 'office').map(([code, l]) => { const c = this.store.computers[code]; return { code, name: '№' + c.slot + ' ' + (c.name || l.host || code) }; }); }
  _sendRaw(ws, msg) { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); } catch {} }
  _pushControllers() { for (const ws of this.controllers) this._sendRaw(ws, { type: 'list', list: this.list() }); }

  // Изпраща на агента релевантното състояние (активна/предстояща резервация, чакащи задачи, бележка).
  _pushStateTo(code) {
    const c = this.store.computers[code]; if (!c) return;
    const now = Date.now(); if (this._places) { const l = this.live.get(code); if (l) { l.enrolls = {}; l.synced = false; } this._syncEnrolls(code); }
    // Записи/уроци за ТОЗИ клиент (по код — офис ИЛИ домашен) + по офис слот (легаси/авто-офис).
    else for (const e of (this.store.enrollments || []).filter(e => e.code === code || (c.kind === 'office' && e.slot === c.slot)))
      { this._send(code, { type: 'enroll', enrollment: e }); if (this._lessons && !e.user) this._send(code, TR.courseData(this.store, e)); }
    for (const t of M.tasksForComputer(this.store, c, ['approved'])) if (t.code && t.kind === 'install') this._approved(code, t);
    if (c.kind !== 'office') return;            // останалото (резервации/бележки/задачи по място) е офис-специфично
    this._sendReservations(c.slot);
    const act = M.activeReservation(this.store, c.slot, now);
    const up = M.upcomingReservation(this.store, c.slot, now, 4 * M.HOUR_MS);
    if (act) this._send(code, { type: 'reserve', reservation: act });
    if (up) this._send(code, { type: 'reserve', reservation: up });
    for (const t of M.tasksForSlot(this.store, c.slot, ['pending', 'approved'])) {
      if (t.kind === 'install') {
        // Инсталациите чакат одобрение на оператора; клиентът получава само одобрената команда.
        if (t.status === 'approved') this._approved(code, t);
      } else {
        this._send(code, { type: 'task', task: t });
      }
    }
    const today = new Date(now); const dk = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const note = M.getNote(this.store, dk, c.slot);
    if (note) this._send(code, { type: 'note', date: dk, text: note });
  }

  // ИИ-предложение за инсталация — РАБОТИ НА СЪРВЪРА (клиентските машини са без локален ИИ).
  // Пита ИИ-моста за официален безплатен инсталатор, записва предложението в задачата и обновява
  // списъка (операторът го вижда и одобрява). При липса на мост/ИИ → задачата се маркира failed.
  _proposeInstall(task) {
    const p = task.payload || {};
    if (!this._bridge || typeof this._bridge.propose !== 'function') {
      M.setTaskStatus(this.store, task.id, 'failed', 'няма ИИ-мост на сървъра'); this.saveStore(); this.onChange('list'); return;
    }
    const ai = this.store.ai || {};   // {mode, model, ollamaUrl} — кой ИИ да ползва (виж docs/AI.md)
    // Авто-старт на избрания ИИ (ако не върви), после питаме за предложение (с папка D:+версия).
    Promise.resolve().then(() => this._ensureAI()).then(() => this._bridge.propose(p.app, { source: p.source, model: ai.model, ollamaUrl: ai.ollamaUrl, wantApp: p.app, dir: p.dir, version: p.version })).then(prop => {
      if (!(prop && prop.ok) && /^ai-unavailable/.test((prop && prop.error) || '') && /^[A-Za-z0-9][\w-]*(\.[\w+-]+)+$/.test(p.app || ''))   // без ИИ: точното име от winget (VideoLAN.VLC) стига
        prop = { ok: true, status: 'pending', proposal: { app: p.app, method: 'winget', id: p.app, isFree: true, source: 'winget', dir: p.dir, version: p.version || null, command: 'winget install -e --id ' + p.app + ' --silent --accept-package-agreements --accept-source-agreements' + (p.version ? ' --version "' + String(p.version).replace(/[^\w.+-]/g, '') + '"' : '') + (p.dir ? ' --location "' + String(p.dir).replace(/"/g, '') + '"' : '') } };
      if (this._places && task.code && prop && prop.ok && !['winget', 'choco'].includes((prop.proposal || {}).method)) prop = { ok: false, status: 'failed', reasons: ['вкъщи: само winget/choco'] };
      if (prop && !prop.ok && prop.error) prop.reasons = [...(prop.reasons || []), prop.error];
      const cfg = this.appInstall(); const proposal = (prop && prop.proposal) || null;
      if (proposal) { proposal.avScan = (p.avScan != null ? p.avScan : cfg.avScan); proposal.minFreeGB = cfg.minFreeGB; }   // антивирус(вкл/изкл, по задача) + мин. място
      task.payload = Object.assign({}, task.payload, { proposal });
      M.setTaskStatus(this.store, task.id, (prop && prop.status) || (prop && prop.ok ? 'pending' : 'failed'), ((prop && prop.reasons) || []).join(','));
      this.saveStore(); this.onChange('list');
    }).catch(e => {
      M.setTaskStatus(this.store, task.id, 'failed', String((e && e.message) || e)); this.saveStore(); this.onChange('list');
    });
  }

  // Операторски легитимен торент (magnet) → предложение без ИИ (ИИ не избира торенти сам).
  _proposeTorrent(task) {
    const p = task.payload || {};
    const cfg = this.appInstall();
    task.payload = Object.assign({}, p, { proposal: { app: p.app, method: 'torrent', magnet: p.magnet, url: p.magnet, command: '', isFree: true, source: 'operator-magnet', dir: p.dir, version: p.version || null, avScan: (p.avScan != null ? p.avScan : cfg.avScan), minFreeGB: cfg.minFreeGB } });
    M.setTaskStatus(this.store, task.id, 'pending', 'оператор-подаден magnet (легитимно безплатно съдържание; антивирус скан при сваляне)');
    this.saveStore(); this.onChange('list');
  }

  // Конфигурация за инсталиране на приложения (папка по подр. + мин. свободно).
  appInstall() {
    const a = this.store.appInstall || {};
    return { dir: a.dir || 'D:\\Apps', minFreeGB: a.minFreeGB != null ? a.minFreeGB : 2, avScan: a.avScan !== false };
  }

  // Последните 300; рисунките и записите на глас са в отделни файлове, зареждат се за първите 60.
  answers() {
    return (this.store.answers || []).slice().sort((a, b) => b.ts - a.ts).slice(0, 300).map((a, i) => (a.media && this._media && i < 60 ? { ...a, ...Object.fromEntries(a.media.map(k => [k, this._media.get(a.id, k)])) } : a));
  }

  // Време за обучение по човек и ден (сборът от всичките му компютри), най-новото е първо.
  trainTime() {
    const by = {}; for (const t of this.store.trainTime || []) { const x = by[t.id + '|' + t.date] = by[t.id + '|' + t.date] || { name: t.name, course: t.course, date: t.date, no: t.no, sec: 0 }; x.sec += t.sec; }
    return Object.values(by).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  }

  // Текущо избраният сървърен ИИ (за UI бутона „ИИ"). Връща {mode, model, ollamaUrl}.
  aiConfig() {
    const ai = this.store.ai || {};
    return { mode: ai.mode || null, model: ai.model || null, ollamaUrl: ai.ollamaUrl || null };
  }

  // Грижи се избраната Ollama инстанция да върви (пуска я при нужда). Безопасно при липсващ launcher.
  _ensureAI() {
    const ai = this.store.ai || {};
    if (!this._ai || typeof this._ai.ensureOllama !== 'function' || !ai.ollamaUrl) return Promise.resolve({ ok: true, started: false });
    return this._ai.ensureOllama({ ollamaUrl: ai.ollamaUrl, modelsDir: ai.modelsDir, exePath: ai.exePath });
  }

  // Номер и пароли на Pupikes-Desk за администратора. Вкъщи важат, колкото човекът е разрешил.
  _deskOn(c) { return !!(c && c.desk && (c.kind !== 'home' || c.desk.until > Date.now())); }
  _crashOf(code) { const t = this.runs.lastOf(code, 'crash'); return t && { s: t.s, at: t.at }; }      // без текста: списъкът се праща често
  deskOf(code) { const c = this.store.computers[code]; if (!this._deskOn(c)) return null; const o = DESK.unlock(this.runs.key(), code, c.desk.box); return o && { ...o, at: c.desk.at, until: c.kind === 'home' ? c.desk.until : null }; }
  list() {
    const now = Date.now();
    const freed = M.releaseEndedOffice(this.store, now);   // приключили курсове → офис компютри свободни
    if (this._lessons) { const was = JSON.stringify(this.store.groups); if (TR.tick(this.store, now)) { this.saveStore(); for (const g of this.store.groups) if (!was.includes(JSON.stringify(g))) this._refreshGroup(g.id); } }
    this._importClub();
    const today = new Date(now).toDateString(); if (this._places && this._day !== today) { if (this._day) setImmediate(() => this._syncEnrolls()); this._day = today; }
    if (this._places && TR.tick(this.store, now)) { this._syncEnrolls(); this.saveStore(); }
    if (freed.length) this.saveStore();
    this._postRooms();
    return Object.values(this.store.computers).map(c => {
      const l = this.live.get(c.code) || {}, own = c.admin && this._places ? this._stay(c.code) : null;
      const tasks = M.tasksForComputer(this.store, c, ['pending', 'approved', 'running']);
      const all = M.tasksForComputer(this.store, c, ['done', 'failed', 'rejected']), ended = all.filter(t => ((t.kind === 'install' || t.kind === 'maintenance') && t.at > now - 15 * 60 * 1000) || (t.kind === 'scan' && t.at > now - 12 * M.HOUR_MS && t === all.filter(x => x.kind === 'scan').pop()));
      const res = c.kind === 'office' ? (this.store.reservations || []).filter(r => r.slot === c.slot && r.fromTs + r.hours * M.HOUR_MS > now) : [];
      const who = c.kind === 'home' && l.online && l.ws && l.ws.__user || null, person = who && LOGIN.find(this.store.students, who);      // вкъщи: кой курсист е влязъл с потребителя и паролата си
      const students = c.kind === 'office' ? (this.store.enrollments || []).filter(e => e.slot === c.slot) : who ? (this.store.enrollments || []).filter(e => e.user === who) : [];
      return {
        code: c.code, seq: c.seq, name: c.name, host: l.host || c.host || '', kind: c.kind, slot: c.slot, ver: c.ver == null ? null : c.ver, shot: this._places ? this.runs.shotState(c.code) : null, watch: c.kind === 'home' && l.online && l.run && l.run.watch || 0, progs: c.progs || null, desk: this._places && this._deskOn(c) ? c.desk.at : null, deskRun: this._places ? this.runs.lastOf(c.code, 'desk') : null, crash: this._places ? this._crashOf(c.code) : null, upd: this._places && c.progs ? this.runs.updates(c.code) : null, opn: this._places && c.progs ? this.runs.updates(c.code, 'open') : null,
        user: (own && own.booking && !own.left ? own.booking.name : c.user) || null, admin: !!c.admin, busy: !!c.busy, virtual: !!c.virtual, fixed: this._places && M.isFixed(c),
        online: !!l.online, status: c.admin ? (own && own.sec ? 'active' : own && l.status === 'expired' ? 'over' : 'admin') : c.virtual ? 'empty' : l.online ? (l.status || 'waiting') : 'offline',
        remainingSec: own ? own.sec : (l.remainingSec == null ? null : l.remainingSec),
        warn: l.warn || null, bound: c.kind === 'home' ? this._bound(c.code).map(([u, s]) => s.name || u) : [], gone: c.gone || null, login: who, student: person ? person.name || who : null,
        disks: l.disks || [], shots: this._shots ? this._shots.count(c.code) : 0,
        tasks: tasks.map(t => ({ id: t.id, kind: t.kind, status: t.status, app: (t.payload || {}).app || null, proposal: (t.payload || {}).proposal || null, mode: (t.payload || {}).mode || null, dir: (t.payload || {}).dir || null, version: (t.payload || {}).version || null, hasLicense: !!(t.payload || {}).licenseKey })),
        ended: ended.map(t => ({ id: t.id, kind: t.kind, status: t.status, app: (t.payload || {}).app || null, log: t.log || '' })),
        reservations: res.map(r => ({ id: r.id, name: r.name, fromTs: r.fromTs, hours: r.hours, due: r.due || 0 })),
        students: students.map(e => ({ id: e.id, name: e.name, course: e.course, period: e.period, groupStart: e.groupStart, code: e.code, endTs: e.endTs, due: e.due || 0 })),
      };
    }).sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
  }

  enrollments() {
    return (this.store.enrollments || []).map(e => ({ id: e.id, name: e.name, course: e.course, period: e.period, slot: e.slot, code: e.code, place: e.place, user: e.user || null, group: e.group, groupStart: e.groupStart, ts: e.ts, endTs: e.endTs, due: e.due || 0, paid: e.paid }));
  }

  groups() {
    const S = this.store, of = (id) => S.groups.find(g => g.id === id);
    return TR.groups(S).map(g => ({ ...g, foreign: !this._mine(g.id), next: TR.nextDates(S, of(g.id)), busy: this._places ? TR.conflicts(S, of(g.id)) : [] }));
  }

  pricelist() { return { current: M.currentPricelist(this.store), default: M.DEFAULT_PRICELIST }; }

  // Всички предстоящи записвания на компютъра наведнъж: така той знае и за далечните часове, и за отменените.
  _sendReservations(slot) {
    const code = this._codeForSlot(slot), now = Date.now(); if (!code || code === 'ADMIN') { code = null; return; }   // №1 няма клиентска част
    const l = this.live.get(code); if (l) l.warn = null;
    this._send(code, { type: 'reservations', list: this.store.reservations.filter(r => r.slot === Number(slot) && r.fromTs + r.hours * M.HOUR_MS > now) });
  }
  // Докога е платен компютърът от човека, който е на него в момента (0 = свободен).
  _usedUntil(slot) {
    const l = this.live.get(this._codeForSlot(Number(slot)));
    return l && l.online && l.status === 'active' && l.remainingSec > 0 ? Date.now() + l.remainingSec * 1000 : 0;
  }
  _postRooms() {
    const S = this.store, gone = M.lapseUnpaid(S), left = this._places ? [...TR.lapseUnpaid(S), ...M.lapseJobs(S)] : [], w = M.startBooked(S), done = M.postEndedRooms(S).length;
    if (left.length) this._syncEnrolls();
    if (gone.length || left.length || w || done) this.saveStore();
    for (const slot of new Set(gone.filter(b => b.slot != null).map(b => b.slot))) this._sendReservations(slot);
  }   // минал час → в счетоводството
  // Органайзер: записванията, които засягат [from, to); за залата — и обученията, и заетите в момента компютри.
  rooms({ from, to } = {}) {
    this._postRooms(); from = Number(from); to = Number(to);
    const S = this.store, inside = b => M.overlaps(b, from, to), hall = S.reservations.filter(inside).map(b => ({ ...b, room: 'hall' }));
    const slots = [...new Set([...M.officeSlots(S, true), ...hall.map(b => b.slot)])].sort((a, b) => a - b);
    for (const slot of M.officeSlots(S, true)) {
      for (const d = new Date(from); d.getTime() < to; d.setDate(d.getDate() + 1)) for (const t of M.trainingsOn(S, slot, d.getTime(), d.getTime() + 24 * M.HOUR_MS)) hall.push({ ...t, room: 'hall' });
      const until = this._usedUntil(slot), h = new Date(); h.setMinutes(0, 0, 0);
      const now = { kind: 'now', room: 'hall', slot, name: (S.computers[this._codeForSlot(slot)] || {}).user || '', fromTs: h.getTime(), hours: Math.ceil((until - h.getTime()) / M.HOUR_MS) };
      if (until && inside(now) && !hall.some(b => b.slot === slot && b.fromTs <= Date.now() && M.overlaps(b, Date.now(), Date.now() + 1))) hall.push(now);
    }
    const t = Date.now(), state = {};
    for (const room of ['room3', 'ps5']) state[room] = { current: M.currentIn(S, room, t), free: M.freeFrom(S, room, t), next: S.roomBookings.filter(b => b.room === room && b.fromTs > t).sort((a, b) => a.fromTs - b.fromTs)[0] || null };
    return { state, wash: M.washState(S), rooms: M.ROOMS, open: M.ROOM_OPEN, close: M.ROOM_CLOSE, ahead: M.AHEAD, pending: M.roomsPending(S), feasts: Array.from({ length: Math.min(31, Math.round((to - from) / (24 * M.HOUR_MS))) }, (_, i) => new Date(from).setDate(new Date(from).getDate() + i)).filter(t => M.isFeast(S, t)).map(t => CRS.dateKey(new Date(t))), feastDates: S.feasts || [],
      lapsed: (S.lapsed || []).filter(b => (b.refund ? !b.refunded : false) || b.fromTs >= new Date(t).setHours(0, 0, 0, 0)),
      computers: slots.map(slot => ({ slot, name: (S.computers[this._codeForSlot(slot)] || {}).name || '' })),
      bookings: [...hall, ...S.roomBookings.filter(b => inside(b) && !(b.washId && ((S.washes || []).some(w => w.id === b.washId && !w.done) || b.fromTs + b.hours * M.HOUR_MS > t))),
        ...(S.washes || []).filter(w => !w.done).map(w => ({ kind: 'wash', room: 'wash', id: w.id, machine: w.machine, name: w.name, note: w.note, fromTs: w.fromTs, hours: (w.until - w.fromTs) / M.HOUR_MS })).filter(inside)].sort((a, b) => a.fromTs - b.fromTs) };
  }

  // Счетоводен отчет: общо + по пера + по дни/месеци/години (само предплатено, Р5).
  accounting() {
    this._postRooms(); const fixed = this.corrections ? { ...this.store, ledger: this.corrections(this.store.ledger || []) } : this.store;      // с поправките от Pupikes-Accounting
    return {
      roomsPending: M.roomsPending(this.store),
      extra: (this.store.extra || []).slice(-50).reverse(),
      total: M.report(fixed).total,
      byItem: M.report(fixed).byItem,
      byDay: M.reportByPeriod(fixed, 'day'),
      byMonth: M.reportByPeriod(fixed, 'month'),
      byYear: M.reportByPeriod(fixed, 'year'),
    };
  }

  // Месечен график: за всеки ден — заетите часове (обучения по плана + резервации).
  monthSchedule(year, month) {
    const now = new Date();
    const Y = Number(year) || now.getFullYear();
    const Mo = (month == null ? now.getMonth() : Number(month)); // 0..11
    const days = new Date(Y, Mo + 1, 0).getDate();
    const holidays = this.store.holidays || [], byDay = {};
    for (const e of this.store.enrollments || []) {
      const dates = e.dates || (e.groupStart ? (CRS.calendar(e.course, e.period, e.groupStart, holidays) || { dates: [] }).dates : []), t = e.from ? [e.from, e.to] : CRS.courseTime(e.course);
      const key = [t && t[0], e.course, e.period, e.groupStart].join('|');
      for (const dk of dates) {
        if (Number(dk.slice(0, 4)) !== Y || Number(dk.slice(5, 7)) !== Mo + 1) continue;
        const b = (byDay[dk] = byDay[dk] || {})[key] = byDay[dk][key] || { type: 'training', from: t[0], to: t[1], course: e.course, students: [] };
        b.students.push({ name: e.name, slot: e.slot, period: e.period });
      }
    }
    const out = [];
    for (let d = 1; d <= days; d++) {
      const date = new Date(Y, Mo, d);
      const dk = date.getFullYear() + '-' + String(Mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const training = Object.keys(byDay[dk] || {}).sort().map(k => byDay[dk][k]);
      const dayStart = new Date(Y, Mo, d).getTime(), dayEnd = dayStart + 24 * 3600 * 1000;
      const reservations = (this.store.reservations || [])
        .filter(r => r.fromTs >= dayStart && r.fromTs < dayEnd)
        .map(r => ({ type: 'reservation', slot: r.slot, name: r.name,
          from: new Date(r.fromTs).toTimeString().slice(0, 5), hours: r.hours }));
      if (training.length || reservations.length)
        out.push({ date: dk, dow: date.getDay(), entries: [...training, ...reservations] });
    }
    return { year: Y, month: Mo, days: out };
  }

  cmd({ action, code, slot, value, kind, name, fromTs, hours, date, text, taskKind, payload, id } = {}, by = 'admin') {
    const S = this.store;
    if (action === 'gradeAnswer') {                         // оценка 0–100 и бележка; курсистът ги вижда при курса си
      const a = (S.answers || []).find(x => x.id === Number(id)), g = value === '' || value == null ? null : Number(value); if (!a || (g != null && !(g >= 0 && g <= 100))) return { ok: false, error: 'bad-grade' };
      a.grade = g; a.note = String(text || '').slice(0, 500); this.saveStore(); this._syncEnrolls(); this.onChange('list'); return { ok: true };
    }
    if (action === 'rename') {
      const r = M.renameComputer(S, code, value != null ? value : name); if (!r.ok) return r;
      const c = S.computers[code]; this.saveStore();
      this._send(code, { type: 'welcome', code, seq: c.seq, name: c.name, kind: c.kind, slot: c.slot });
      this._send(code, { type: 'rename', seq: c.seq, name: c.name }); this.onChange('list'); return r;
    }
    if (action === 'assign') {
      const d = S.computers[code]; if (d && d.declared && !(payload && payload.place) && kind && kind !== d.kind) return { ok: false, error: 'fixed-type' };   // типът е подаден от самата програма
      const to = payload && payload.place && S.computers[payload.place], swap = to && !to.virtual, on = (x) => { const l = this.live.get(x); return !!l && l.online && l.status === 'active'; };
      if (this._places && payload && payload.place && (on(code) || (swap && on(to.code)))) return { ok: false, error: 'busy' };           // докато тече платено време, номерът не се сменя
      const r = swap ? M.swapPlaces(S, code, to.code) : payload && payload.place ? M.takePlace(S, code, payload.place) : M.assignComputer(S, code, kind, slot); if (!r.ok) return r;
      if (swap) { this._pushStateTo(to.code); this._send(to.code, { type: 'assign', kind: 'office', slot: to.slot }); this._sendReservations(to.slot); }
      if (this._places) { M.setupPlaces(S); this._pushStateTo(code); }
      this.saveStore(); this._send(code, { type: 'assign', kind: r.computer.kind, slot: r.computer.slot }); if (r.computer.slot != null) this._sendReservations(r.computer.slot);
      if (this._places) this._syncEnrolls(); this.onChange('list'); return r;
    }
    { const k = String(code || '').trim().toUpperCase(), g = action === 'addComputer' && this._guests.get(k); if (g && g.office) { g(); const c = S.computers[k]; if (!c) return { ok: false, error: 'bad-code' }; if (String(name || '').trim()) c.name = String(name).trim().slice(0, 60); this.saveStore(); this.onChange('list'); return { ok: true, computer: c }; } if (action === 'addComputer' && kind === 'office' && k) return { ok: false, error: 'bad-code' }; }      // нов офис компютър през интернет
    if (action === 'addComputer' && kind === 'home' && String(code || '').trim()) {   // домашен компютър през интернет: клиентът казва кода от своя екран
      const k = String(code).trim().toUpperCase(), was = S.computers[k]; if (!CODE.test(k) || (was && was.kind === 'office')) return { ok: false, error: 'bad-code' };
      const c = M.registerComputer(S, { code: k, host: '' }); M.assignComputer(S, k, 'home'); if (String(name || '').trim()) c.name = String(name).trim().slice(0, 60);
      this.saveStore(); const g = this._guests.get(k); if (g) g(); this.onChange('list'); return { ok: true, computer: c };
    }
    if (action === 'addComputer') { const r = M.addComputer(S, { kind, name }); if (r.ok) { this.saveStore(); this.onChange('list'); } return r; }
    if (action === 'quotePay' || action === 'pay') {
      const p = payload || {}, amount = (p.item === 'service' ? M.jobPrice : M.payPrice)(M.currentPricelist(S), p), who = String(p.name || '').trim().slice(0, 80);
      if (!(amount > 0)) return { ok: false, error: 'no-price' };
      if (action === 'quotePay') {
        const no = p.item === 'time' && p.code ? this._cannotSell(p.code, Math.floor(Number(p.hours)), String(p.name || '').trim() || 'неизвестен') : p.item === 'laundry' ? M.washCheck(S, p) : p.item === 'service' && M.tooFar(Number(p.fromTs)) ? { ok: false, error: 'far' } : null;   // пречката се казва, преди да се вземат парите
        return no || { ok: true, amount };
      }
      if (p.item === 'time' || p.paid !== true || Number(p.sum) !== amount) return { ok: false, error: 'not-paid' };
      const note = String(p.note || '').trim().slice(0, 120);
      if (p.item === 'laundry') { const w = M.startWash(S, { machine: p.machine, name: who, minutes: p.minutes, note }); if (!w.ok) return w; }
      if (p.item === 'service') {
        const dep = p.deposit == null ? amount : Number(p.deposit); if (!M.halfOk(amount, dep, Number(p.fromTs) || 0, Date.now())) return { ok: false, error: 'not-paid' };   // половината стига само за определен по-късен час
        const j = M.startJob(S, { ...p, name: who, amount }); if (!j.ok) return j;
        if (dep < amount) j.job.due = amount - dep;
        M.recordPayment(S, { item: M.jobItem(p.what), amount: dep, name: [who, note].filter(Boolean).join(' — ') }); this.saveStore(); this.onChange('list'); return { ok: true, amount, job: j.job };
      }
      M.recordPayment(S, { item: p.item, amount, name: [who, note].filter(Boolean).join(' — ') }); this.saveStore(); this.onChange('list'); return { ok: true, amount };
    }
    if (['setWash', 'endWash', 'setJob', 'endJob', 'setWorker'].includes(action)) { const r = M[action](S, payload || {}); if (r.ok) { this.saveStore(); this.onChange('list'); } return r; }
    if (action === 'endRoom') { const r = M.endRoom(S, payload || {}); if (r.ok) { this.saveStore(); this.onChange('list'); } return r; }
    if (action === 'hours') { this._send(code, { type: 'grant', hours: Math.max(0, Math.floor(Number(value) || 0)) }); return { ok: true }; }
    if (action === 'setSeq') {
      // Пореден номер — отделен от името; редактируем.
      const c = S.computers[code]; if (!c) return { ok: false, error: 'no-such-computer' };
      c.seq = Math.max(0, Math.floor(Number(value != null ? value : name) || 0));
      this.saveStore(); this._send(code, { type: 'rename', seq: c.seq, name: c.name }); this.onChange('list'); return { ok: true, seq: c.seq };
    }
    if (action === 'setPricelist') {
      const r = M.setPricelist(S, payload); this.saveStore(); this.onChange('list'); return r;
    }
    if (action === 'setAI') {
      // Избор КОЙ сървърен ИИ да се ползва: {mode, model, ollamaUrl, modelsDir}. docs/AI.md
      S.ai = Object.assign({}, S.ai, payload || {}); this.saveStore();
      // Бутонът стартира ИИ сам: ако избраната Ollama инстанция не върви — пускаме я.
      this._ensureAI().then(() => this.onChange('list')).catch(() => {});
      this.onChange('list'); return { ok: true, ai: S.ai };
    }
    if (action === 'setAppInstall') {
      // Папка по подразбиране за клиентски приложения (D:) + мин. свободно място.
      S.appInstall = Object.assign({}, S.appInstall, payload || {}); this.saveStore(); this.onChange('list'); return { ok: true, appInstall: this.appInstall() };
    }
    if (action === 'setLicense') {
      // Повторно въвеждане на легитимен ключ (при печатна грешка) — пре-подава се на клиента.
      const tk = (S.tasks || []).find(x => x.id === Number(id)); if (!tk) return { ok: false, error: 'no-such-task' };
      tk.payload = Object.assign({}, tk.payload, { licenseKey: value != null ? value : ((payload && payload.key) || '') }); this.saveStore();
      const c = this._codeForSlot(tk.slot); if (c) this._send(c, { type: 'license', id: tk.id, app: (tk.payload || {}).app || null, dir: (tk.payload || {}).dir || null, licenseKey: tk.payload.licenseKey });
      this.onChange('list'); return { ok: true };
    }
    if (action === 'setUser') {
      // Редакция на името на ползвателя по всяко време (офис; може празно/„неизвестен").
      const c = S.computers[code]; if (!c) return { ok: false, error: 'no-such-computer' };
      c.user = String(name != null ? name : value || '').trim() || null;
      this.saveStore(); this.onChange('list'); return { ok: true, user: c.user };
    }
    if (action === 'ownBusy') {                                            // администраторът или модераторът решава дава ли се №1 сега
      const c = S.computers.ADMIN; if (!c || (value && this._stay('ADMIN').sec)) return { ok: false, error: 'taken' };
      c.busy = !!value; this.saveStore(); this.onChange('list'); return { ok: true };
    }
    if (action === 'offers') return this._offers(payload || {});
    if (action === 'setFeasts') { S.feasts = [...new Set((Array.isArray(value) ? value : []).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)))].sort(); this.saveStore(); this.onChange('list'); return { ok: true, feasts: S.feasts }; }
    if (action === 'extendInfo') { const { booking, ...r } = this._extendInfo(payload || {}, by); return r; }
    if (action === 'extend') return this._extend(payload || {}, by);
    if (action === 'sitting' || action === 'editSitting') return by !== 'admin' ? { ok: false, error: 'denied' } : action === 'sitting' ? this._sitting(code) : this._editSitting(code, payload || {});
    if (action === 'editBooking') {
      if (by !== 'admin') return { ok: false, error: 'denied' }; this._postRooms(); const r = M.editBooking(S, payload || {}, Date.now(), this._usedUntil((S.reservations.find(b => payload && payload.room === 'hall' && b.id === Number(payload.id)) || {}).slot));
      if (r.ok) { const b = r.booking; if (b.slot != null) this._sendReservations(b.slot); this._edited({ room: b.slot != null ? 'hall' : b.room, id: b.id, slot: b.slot, was: r.was, now: { name: b.name, fromTs: b.fromTs, hours: b.hours, amount: b.amount, paid: b.amount - (b.due || 0) } }); } return r;
    }
    if (action === 'buyTime') {
      // Покупка време (предплатено, Р5): вписва плащане + име на ползвателя (може „неизвестен") + дава часовете.
      const P = payload && payload.pack && Object.prototype.hasOwnProperty.call(M.PACKS, payload.pack) && M.PACKS[payload.pack].room === 'hall' ? M.PACKS[payload.pack] : null; if (payload && payload.pack && !P) return { ok: false, error: 'no-price' };
      const h = P ? P.hours : Math.max(1, Math.floor(Number(hours || value) || 1)), amount = P ? P.price(M.currentPricelist(S)) : M.timePrice(M.currentPricelist(S), h);
      const c = S.computers[code]; const slotN = c ? c.slot : null;
      const user = String(name || '').trim() || (this._places && this._stay(code).sec && c && c.user) || 'неизвестен';
      const no = this._places && this._cannotSell(code, h, user); if (no) return no;
      const st = this._stay(code, user), sec = h * 3600 + st.sec - st.left; if (c && !st.sec) { c.freeMin = 0; c.paidFrom = Date.now(); }   // остатъкът продължава да тече
      if (c) c.user = user;
      M.recordPayment(S, { item: 'time', amount, slot: slotN, name: user, from: Date.now() + st.sec * 1000, hours: h });
      this.saveStore(); this._send(code, { type: 'grant', hours: h, sec, add: st.left > 0 }); { const l = this.live.get(code); if (l) { l.remainingSec = st.left + sec; l.status = 'active'; } } this.onChange('list');
      return { ok: true, hours: h, user };
    }
    // ── Обучения (само в Pupikes-Install-n-Learn) ──
    if (action === 'trainOptions') return { ok: true, options: TR.options(S, payload.course), time: CRS.courseTime(payload.course), known: !!LOGIN.find(S.students, payload.user), pass: LOGIN.suggest() };
    if ((action === 'setGroup' && !this._mine(payload.id)) || (['switchToHome', 'reassignEnroll', 'removeEnroll'].includes(action) && !this._mine(id))) return { ok: false, error: 'foreign' };
    if (action === 'demo') return this._demo(code, payload || {}); if (action === 'demoList') return this.demoList(payload || {}); if (action === 'demoDone') return this.demoDone();
    if (action === 'enroll') { const r = TR.enroll(S, { name, ...payload }, this._hall()); return r.ok ? this._afterTraining(r, r.group.id) : r; }
    if (action === 'setGroup') { const r = TR.setGroup(S, payload, this._hall()); return r.ok ? this._afterTraining(r, r.group.id) : r; }
    if (action === 'switchToHome') { const r = TR.toHome(S, id, payload && payload.code); return r.ok ? this._afterTraining(r, r.enrollment.group) : r; }
    if (action === 'reassignEnroll') { const r = TR.setSeat(S, id, slot != null ? slot : value, this._hall()); return r.ok ? this._afterTraining(r, r.enrollment.group) : r; }
    if (action === 'removeEnroll') { const r = TR.remove(S, id, this._places); if (!r.ok) return r; this._toStudent(r.enrollment, { type: 'enroll-remove', id: r.enrollment.id }); return this._afterTraining(r, r.enrollment.group); }
    if (action === 'open') return by === 'admin' ? this.runs.open({ ...payload, code }) : { ok: false, error: 'denied' };
    if (action === 'crash') return by !== 'admin' ? { ok: false, error: 'denied' } : payload && payload.read ? { ok: true, last: this.runs.crashText(code) } : this.runs.crash({ code });
    if (action === 'apps') return !(this.live.get(code) || {}).online ? { ok: false, error: 'offline' } : this.runs.send({ codes: [code] }, require('./has-app.cjs').run());      // пита компютъра какво е инсталирано на него
    if (action === 'appsGot') { const r = this.runs.list.find((x) => x.id === Number((payload || {}).id) && x.preset === 'hasapp'), t = r && r.to[code]; if (!t) return { ok: false, error: '' }; if (['wait', 'sent', 'run', 'need'].includes(t.s)) return { ok: true, wait: true }; const list = t.s === 'done' && require('./has-app.cjs').parse(t.log); return list ? { ok: true, list } : { ok: false, error: t.log || t.s }; }
    if (action === 'pcinfo') return by === 'admin' ? this.runs.pcinfo({ code }) : { ok: false, error: 'denied' };
    if (action === 'pcall') return by === 'admin' ? this.runs.pcall(payload || {}) : { ok: false, error: 'denied' };
    if (action === 'instFind') return by === 'admin' ? this._instFind(code, payload) : { ok: false, error: 'denied' };
    if (action === 'good') { if (by !== 'admin') return { ok: false, error: 'denied' }; const r = require('./good.cjs').act(this.store, payload || {}); if (r.ok && ['save', 'drop', 'back'].includes((payload || {}).do)) this.saveStore(); return r; }      // „Добри команди“
    if (action === 'instState') return by === 'admin' ? this._instState(code) : { ok: false, error: 'denied' };
    if (action === 'shot') return by === 'admin' ? this.runs.shot({ code }) : { ok: false, error: 'denied' };
    if (action === 'programs' || action === 'update') { if (by !== 'admin') return { ok: false, error: 'denied' }; if (action === 'update') return this.runs.update({ ...payload, code }); this._send(code, { type: 'programs-ask' }); return { ok: true }; }
    if (action === 'run' || action === 'runAgain' || action === 'runStop' || action === 'runDrop' || action === 'runDropMany' || action === 'runClear') { if (by !== 'admin') return { ok: false, error: 'denied' }; return this.runs[{ run: 'send', runAgain: 'again', runStop: 'stop', runDrop: 'drop', runDropMany: 'dropMany', runClear: 'clear' }[action]](payload || {}); }
    if (action === 'freeHome') return S.computers[code] && S.computers[code].kind === 'home' ? this._freeHome(code, 'admin') : { ok: false, error: 'no-such-computer' };
    if (action === 'newPassword') {
      if (!LOGIN.find(S.students, payload.user) || String(payload.pass || '').trim().length < 6) return { ok: false, error: 'bad-login' };
      LOGIN.setPassword(S.students, payload.user, payload.pass); return this._afterTraining({ ok: true });
    }
    if (action === 'train') {
      this._send(code, { type: 'train-screen', course: (payload && (payload.course || payload.title)) || 'Обучение', items: (payload && payload.items) || [] });
      return { ok: true };
    }
    if (action === 'lock') { this._send(code, { type: 'lock' }); return { ok: true }; }
    if (action === 'unlock') { this._send(code, { type: 'unlock' }); return { ok: true }; }
    if (action === 'forget') {
      const c = S.computers[code], l = this.live.get(code); if (!c || c.admin || (c.virtual && M.isFixed(c) && this._places)) return { ok: false, error: 'no-such-computer' };
      for (const [, s] of this._bound(code)) delete s.home;
      delete S.computers[code]; this.live.delete(code); if (this._places) { M.setupPlaces(S); try { if (l) l.ws.close(); } catch {} }   // ако още работи, ще се появи отново като нов
      this.saveStore(); this.onChange('list'); return { ok: true }; }
    if (action === 'reserve') {
      // Резервация = ПРЕДПЛАТЕНИ часове ползване за поименен човек → вписва и плащане (Р5).
      // Само за офис машини.
      if (!M.officeSlots(S).includes(Number(slot))) return { ok: false, error: 'not-office' };
      if (this._places && M.tooFar(Number(fromTs))) return { ok: false, error: 'far' };
      const h = Math.max(1, Math.floor(Number(hours) || 1));
      if (S.reservations.some(x => x.slot === Number(slot) && M.overlaps(x, Number(fromTs), Number(fromTs) + h * M.HOUR_MS)) || M.trainingsOn(S, slot, Number(fromTs), Number(fromTs) + h * M.HOUR_MS).length) return { ok: false, error: 'busy' };
      const r = M.addReservation(S, { slot, name, fromTs, hours: h, amount: M.timePrice(M.currentPricelist(S), h) }); if (!r.ok) return r;   // в дневника влиза след часа
      this.saveStore(); const c = this._codeForSlot(slot); if (c) this._send(c, { type: 'reserve', reservation: r.reservation });
      this.onChange('list'); return r;
    }
    if (action === 'refundLapsed') { const r = M.refundLapsed(S, payload || {}); if (r.ok) { this.saveStore(); this.onChange('list'); } return r; }
    if (action === 'quoteRoom') return M.quoteRoom(S, payload || {}, Date.now(), this._usedUntil((payload || {}).slot));
    if (action === 'bookRoom' || action === 'cancelRoom' || action === 'payRest') {
      this._postRooms(); if (action === 'payRest' && payload && payload.room === 'course') { const e = TR.payRest(S, payload); return e.ok ? this._afterTraining(e) : e; }
      if (action === 'payRest' && payload && payload.room === 'service') { const j = M.payJob(S, payload); if (j.ok) { this.saveStore(); this.onChange('list'); } return j; }
      const r = action === 'payRest' ? M.payRest(S, payload || {}) : action === 'bookRoom' ? M.bookRoom(S, payload || {}, Date.now(), this._usedUntil((payload || {}).slot)) : M.cancelRoom(S, payload || {});
      if (r.ok) { this.saveStore(); if (r.booking.slot != null) this._sendReservations(r.booking.slot); this.onChange('list'); }
      return r;
    }
    if (action === 'cancelReserve') return this.cmd({ action: 'cancelRoom', payload: { room: 'hall', id } });
    if (action === 'note') {
      M.setNote(S, date, slot, text); this.saveStore();
      const c = this._codeForSlot(slot); if (c) this._send(c, { type: 'note', date, text }); this.onChange('list'); return { ok: true };
    }
    if (action === 'task') {
      const pc = code && S.computers[code];
      const t = M.addTask(S, { slot, code: pc && pc.kind !== 'office' ? code : null, kind: taskKind, payload });
      if (t.kind === 'install') {
        // Режим: auto (папка по подр. D:) / manual (операторът избира папка от дисковете на клиента).
        const pay = t.payload || (t.payload = {});
        pay.mode = pay.mode === 'manual' ? 'manual' : 'auto';
        pay.dir = (pay.mode === 'manual' && pay.dir) ? pay.dir : M.appInstallDir(S);
        // version / licenseKey / magnet (операторски легитимен торент) остават както са подадени.
      }
      // Таксуване (Р5 — клиентът плаща за услугата): инсталация по сложност / настройка (ценоразпис appService).
      if (t.kind === 'install' || t.kind === 'maintenance') {
        const comp = t.code ? pc : Object.values(S.computers).find(x => x.kind === 'office' && x.slot === t.slot);
        const amount = M.appServicePrice(M.currentPricelist(S), t.kind, (t.payload || {}).level);
        if (amount > 0) M.recordPayment(S, { item: t.kind === 'install' ? 'install' : 'configure', amount, slot: t.slot, name: (comp && comp.user) || 'неизвестен' });
      }
      this.saveStore();
      if (t.kind === 'install') {
        // ИИ-то е САМО на сървъра. Операторски торент (magnet) → директно предложение (без ИИ).
        if ((t.payload || {}).magnet) { this._proposeTorrent(t); this.onChange('list'); return { ok: true, task: t }; }
        this._proposeInstall(t); this.onChange('list'); return { ok: true, task: t };
      }
      const c = this._codeForTask(t); if (c) this._send(c, { type: 'task', task: t }); this.onChange('list'); return { ok: true, task: t };
    }
    if (action === 'approveTask') {
      const r = M.setTaskStatus(S, id, 'approved'); if (!r.ok) return r; this.saveStore();
      const c = this._codeForTask(r.task); if (c) this._approved(c, r.task);
      this.onChange('list'); return r;
    }
    if (action === 'finishTask') { const r = M.setTaskStatus(S, id, 'done'); if (!r.ok) return r; this.saveStore(); const c = this._codeForTask(r.task); if (c) this._send(c, { type: 'task-rejected', id: r.task.id }); this.onChange('list'); return r; }   // настройката я върши човек; компютърът научава, че е свършила, и пак се заключва
    if (action === 'rejectTask') {
      const r = M.setTaskStatus(S, id, 'rejected'); if (!r.ok) return r; this.saveStore();
      const c = this._codeForTask(r.task); if (c) this._send(c, { type: 'task-rejected', id: r.task.id });
      this.onChange('list'); return r;
    }
    return { ok: false, error: 'unknown-action' };
  }
}

module.exports = { LockServer };
