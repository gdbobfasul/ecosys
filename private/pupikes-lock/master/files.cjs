// Version: 1.0253
/* Файлове между папката на ИИ тук и папката на ИИ на компютър в залата (<диск>\Pupikes-AI), като команда от -admin.
   По една подпапка за изпращане и една за получаване от двете страни; имената им се сменят от -admin:
     <ИИ тук>\send      → <диск>\Pupikes-AI\to         съдържанието на папката
     <ИИ тук>\got\№2\<дата и час>\  ← <диск>\Pupikes-AI\from
   ИИ там чете от „to“ и оставя копие на готовото в „from“ (ii-komanda.mjs). Изпратеното чака в данните на -admin, докато всички го получат. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), BOX = require('../shared/box.cjs'), N = require('../shared/file-names.cjs'), LS = require('./list-dir.cjs');
const OPEN = ['wait', 'sent', 'run', 'need'], RUNS = /\.(exe|com|scr|pif|msi|msix|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|hta|lnk|url|reg|jar|cpl|dll|chm|iso|img|vhdx?)$/i;
const DEF = { base: '', send: 'za-izprashtane', to: 'ot-admin', from: 'za-admin', got: 'polucheno' }, AI = 'Pupikes-AI';
const OWN = /^(komandi|danni|rezultati|botove|programa-.*)(\\|$)/i;      // в тях работи самият ИИ: там не се записва
/** Име на подпапка, може и на няколко нива. Връща '' за пълен път, „..“ и непозволени знаци. */
const sub = (x) => { const n = String(x || '').trim().replace(/\//g, '\\').replace(/^\\+|\\+$/g, ''); return n && n.length <= 100 && BOX.okName(n.replace(/\\/g, '/')) ? n : ''; };
const near = (a, b) => { const x = a.toLowerCase() + '\\', y = b.toLowerCase() + '\\'; return x.startsWith(y) || y.startsWith(x); };      // едната е в другата
const warn = (f) => { if (RUNS.test(f)) try { fs.writeFileSync(f + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n'); } catch {} };      // програма от друг компютър: Windows предупреждава, преди да я пусне
// Паролите не отиват на друг компютър: .env и ключове не се изпращат, и когато са навътре в папката
const KEYS = /^(\.env(\..*)?|.*\.(pem|pfx|p12|jks|keystore)|update-auth\.txt|club-guard\.json|id_(rsa|ed25519))$/i;
const secret = (f) => KEYS.test(path.basename(f)) || (fs.existsSync(f) && fs.statSync(f).isDirectory() && fs.readdirSync(f, { withFileTypes: true }).some((e) => (e.isDirectory() ? secret(path.join(f, e.name)) : KEYS.test(e.name))));
// Полученото не заменя файл, който вече е тук: еднаквият се прескача, различният идва с номер „име (2)“
function lay(to, files) { let n = 0; for (const f of files) { const m = /(\.[^./\\]*)?$/.exec(f.name), base = f.name.slice(0, m.index); let p = path.join(to, f.name), same = false; for (let i = 2; fs.existsSync(p); i++) { if (fs.statSync(p).isFile() && fs.readFileSync(p).equals(f.data)) { same = true; break; } p = path.join(to, `${base} (${i})${m[0]}`); } if (!same) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.data); warn(p); } n++; } return n; }
class Files {
  constructor({ server, dir, base = '', diskOf = (c) => c.aiDisk || 'D:', hasWin = (d) => fs.existsSync(path.join(d, 'Windows', 'System32')), link = require('../shared/link/index.cjs'), log = () => {}, url }) {
    this.S = server; this.dir = dir; this.link = link; this.log = log; this.url = url; this.up = new Map(); this.first = base; this.diskOf = diskOf; this.hasWin = hasWin;
    this.timer = setInterval(() => this.look(), 5000); if (this.timer.unref) this.timer.unref(); this.look();
  }
  stop() { clearInterval(this.timer); for (const h of this.up.values()) h.stop(); this.up.clear(); }
  _box(sha) { return path.join(this.dir, 'za-prashtane', sha.slice(0, 16) + '.box'); }
  _pcs(codes) { return [...new Set(Array.isArray(codes) ? codes : [])].filter((k) => { const c = this.S.store.computers[k]; return c && !c.admin && !c.virtual && c.kind === 'office'; }); }
  /** Папката на ИИ тук и имената на четирите подпапки. */
  cfg() { const c = { ...DEF, base: this.first, ...this.S.store.aiFolders }; return { ...c, ok: true, win: !!c.base && this.hasWin(path.parse(c.base).root) }; }      // win: на този дял има Windows
  /** Дялът на ИИ на един компютър в залата: там са и тези подпапки, и работата на ИИ. */
  disk({ code, drive } = {}) { const c = this.S.store.computers[this._pcs([code])[0]]; if (!c || !c.ai || !c.ai.disks.some((d) => d[0] === drive)) return { ok: false, error: 'bad-disk' }; c.aiDisk = drive; this.S.saveStore(); this.S.onChange('list'); return { ok: true }; }
  /** Смяна на име или на папката на ИИ. Вече създадена подпапка тук се преименува; на другия компютър новото име важи от следващото изпращане. */
  set(q = {}) {
    const was = this.cfg(), now = { base: was.base, send: was.send, to: was.to, from: was.from, got: was.got };
    for (const k of ['send', 'to', 'from', 'got']) if (q[k] != null && !(now[k] = sub(q[k]))) return { ok: false, error: 'bad-name' }; if (q.base != null && !(now.base = N.place(q.base))) return { ok: false, error: 'bad-path' };
    if (near(now.send, now.got) || near(now.to, now.from)) return { ok: false, error: 'same' }; if (OWN.test(now.to) || /^uroci-kopie(\\|$)/i.test(now.got)) return { ok: false, error: 'bad-name' };
    if (now.base && now.base === was.base) for (const k of ['send', 'got']) { const a = path.join(was.base, was[k]), b = path.join(now.base, now[k]); if (a !== b && fs.existsSync(a) && (!fs.existsSync(b) || a.toLowerCase() === b.toLowerCase())) try { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.renameSync(a, b); } catch (e) { return { ok: false, error: e.message }; } }
    this.S.store.aiFolders = now; this.S.saveStore(); return this.cfg();
  }
  /** Подпапката тук, създадена, ако я няма. */
  here(k) { const c = this.cfg(); if (!c.base || !['send', 'got'].includes(k)) return ''; const d = path.join(c.base, c[k]); fs.mkdirSync(d, { recursive: true }); return d; }
  _ai(codes) { return this._pcs(codes).filter((k) => { const c = this.S.store.computers[k]; return c.ai && c.ai.have.length; }); }
  _there(code, name) { return `${this.diskOf(this.S.store.computers[code])}\\${AI}\\${name}`; }
  _no(codes, base) { const l = this._pcs(codes); return !this.S.runs.key() ? 'no-key' : base && !this.cfg().base ? 'no-base' : !l.length ? 'nobody' : !this._ai(codes).length ? 'no-ai' : ''; }
  /** Съдържанието на папката за изпращане отива в подпапката на ИИ на всеки избран компютър. */
  async put({ codes } = {}) {
    const no = this._no(codes, true); if (no) return { ok: false, error: no }; const c = this.cfg();
    try {
      const d = this.here('send'), files = N.gather(fs.readdirSync(d).map((x) => path.join(d, x))); if (!files.length) return { ok: false, error: 'empty', dir: d }; const box = await BOX.pack(files), sha = BOX.sha(box), by = {};
      fs.mkdirSync(path.dirname(this._box(sha)), { recursive: true }); fs.writeFileSync(this._box(sha), box); for (const k of this._ai(codes)) (by[this._there(k, c.to)] = by[this._there(k, c.to)] || []).push(k); let r, n = 0;      // ИИ не е на един и същ диск навсякъде
      for (const [to, l] of Object.entries(by)) { r = this._send(l, `📁 ${c.send} → ${c.to}`, { do: 'put', path: to, sha, code: this._code() }, `${d}\n→ ${to}\n\n` + files.slice(0, 200).map((f) => f.name).join('\n') + (files.length > 200 ? '\n…' : '')); if (!r.ok) return r; n += l.length; } this.look(); return { ok: true, n, files: files.length };
    } catch (e) { this.log('файлове: ' + e.message); return { ok: false, error: e.message === 'TOO BIG' ? 'too-big' : e.message }; }
  }
  // Всеки компютър връща своето: отделна команда със свой таен код
  take({ codes } = {}) {
    const no = this._no(codes, true); if (no) return { ok: false, error: no }; const c = this.cfg(), l = this._ai(codes);
    for (const k of l) { const from = this._there(k, c.from), r = this._send([k], `📁 ${c.got} ← ${c.from}`, { do: 'take', path: from, code: this._code() }, '← ' + from); if (!r.ok) return r; } this.look(); return { ok: true, n: l.length };
  }
  /* ── „Файлове от папка до папка“: и двете страни се избират свободно, без подпапките на ИИ ──
     Папката тук: пълен път. Папката там: { код: 'D:\\Папка' }, за всеки компютър своя. Изборът се помни в copy. */
  copyCfg() { const c = this.S.store.copy || {}; return { ok: true, put: { here: '', to: {}, ...c.put }, take: { here: '', to: {}, ...c.take } }; }
  _keep(k, here, to) { const c = this.copyCfg(); this.S.store.copy = { put: c.put, take: c.take, [k]: { here, to: { ...c[k].to, ...to } } }; this.S.saveStore(); }
  /** Какво има в папка на този компютър. */
  lsHere({ here } = {}) {
    const d = N.place(here); if (!d) return { ok: false, error: 'bad-path' }; let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return { ok: false, error: 'no-dir', dir: d }; }
    const list = []; for (const e of l) { if (!(e.isDirectory() || e.isFile()) || /^(\$RECYCLE\.BIN|System Volume Information|desktop\.ini)$/i.test(e.name)) continue; let s; try { s = fs.statSync(path.join(d, e.name)); } catch { continue; } list.push({ name: e.name, at: s.mtimeMs, ...(e.isDirectory() ? { dir: true } : { size: s.size }) }); }
    return { ok: true, dir: d, win: this.hasWin(path.parse(d).root), total: list.length, list: list.sort((a, b) => !!b.dir - !!a.dir || b.at - a.at).slice(0, 1000) };
  }
  _far(to) { const out = {}; for (const k of this._pcs(Object.keys(to || {}))) { const p = N.place(to[k]), c = this.S.store.computers[k], l = c.ai && c.ai.disks; if (!p || (l && l.length && !l.some((d) => d[0].toUpperCase() === p.slice(0, 2).toUpperCase()))) return null; out[k] = p; } return out; }
  /** Пита компютъра какво има в папката му; отговорът се чете с lsGot. */
  ls({ code, path: p } = {}) { const t = this._far({ [code]: p }); if (!t) return { ok: false, error: 'bad-path' }; if (!t[code]) return { ok: false, error: 'nobody' }; if (!(this.S.live.get(code) || {}).online) return { ok: false, error: 'offline' }; return this.S.runs.send({ codes: [code] }, LS.run(t[code])); }
  lsGot({ id, code } = {}) { const r = this.S.runs.list.find((x) => x.id === Number(id) && x.preset === 'ls'), t = r && r.to[code]; if (!t) return { ok: false, error: '' }; if (OPEN.includes(t.s)) return { ok: true, wait: true }; const x = t.s === 'done' && LS.parse(t.log); return !x ? { ok: false, error: t.log || t.s } : x.none ? { ok: false, error: 'no-dir' } : { ok: true, ...x }; }
  // names: избраното от папката; празно = всичко в нея
  _names(names) { const l = [...new Set(Array.isArray(names) ? names : [])].map(String); return l.every((x) => x && !/[\\/:*?"<>|\x00-\x1f]/.test(x) && !/^\.+$/.test(x)) ? l : null; }
  async copyPut({ here, names, to } = {}) {
    const d = N.place(here), l = this._names(names), far = this._far(to); if (!this.S.runs.key()) return { ok: false, error: 'no-key' }; if (!d || !l || !far) return { ok: false, error: 'bad-path' }; if (!Object.keys(far).length) return { ok: false, error: 'nobody' };
    try {
      if (!fs.existsSync(d)) return { ok: false, error: 'no-dir', dir: d }; const src = (l.length ? l : this.lsHere({ here: d }).list.map((x) => x.name)).map((x) => path.join(d, x)); if (src.some(secret)) return { ok: false, error: 'secret' };
      const files = src.length ? N.gather(src) : []; if (!files.length) return { ok: false, error: 'empty' }; const box = await BOX.pack(files), sha = BOX.sha(box), by = {}; fs.mkdirSync(path.dirname(this._box(sha)), { recursive: true }); fs.writeFileSync(this._box(sha), box); for (const [k, p] of Object.entries(far)) (by[p] = by[p] || []).push(k);
      for (const [p, codes] of Object.entries(by)) { const r = this._send(codes, `📂 ${d} → ${p}`, { do: 'put', path: p, sha, code: this._code() }, `${d}\n→ ${p}\n\n` + files.slice(0, 200).map((f) => f.name).join('\n') + (files.length > 200 ? '\n…' : ''), { do: 'put', here: d, n: files.length }); if (!r.ok) return r; }
      this._keep('put', d, far); this.look(); return { ok: true, n: Object.keys(far).length, files: files.length };
    } catch (e) { this.log('файлове: ' + e.message); return { ok: false, error: e.message === 'TOO BIG' ? 'too-big' : e.message }; }
  }
  // names: { код: [имена] }; празно = цялата папка. Всеки избран файл или папка е отделно прехвърляне.
  copyTake({ here, names = {}, to } = {}) {
    const d = N.place(here), far = this._far(to); if (!this.S.runs.key()) return { ok: false, error: 'no-key' }; if (!d || !far) return { ok: false, error: 'bad-path' }; const codes = Object.keys(far); if (!codes.length) return { ok: false, error: 'nobody' };
    const want = {}; for (const k of codes) { want[k] = this._names(names[k]); if (!want[k]) return { ok: false, error: 'bad-path' }; if (want[k].length > 40) return { ok: false, error: 'too-many' }; } try { fs.mkdirSync(d, { recursive: true }); } catch { return { ok: false, error: 'no-dir', dir: d }; }
    for (const k of codes) for (const x of want[k].length ? want[k] : ['']) { const p = x ? path.win32.join(far[k], x) : far[k], r = this._send([k], `📂 ${d} ← ${p}`, { do: 'take', path: p, code: this._code() }, '← ' + p, { do: 'take', here: d, whole: !x }); if (!r.ok) return r; }
    this._keep('take', d, far); this.look(); return { ok: true, n: codes.length };
  }
  _code() { return crypto.randomBytes(24).toString('hex'); }
  _send(codes, title, files, script, copy) { return this.S.runs.send({ codes }, { preset: 'files', title, as: 'user', tool: 'files', files, script, ...(copy && { copy }) }); }      // copy: само за тук, не пътува
  async _got(run, code, buf) {
    const c = this.S.store.computers[code], t = run.to[code]; if (!c || !t) return false; let files; try { files = await BOX.unpack(buf, { count: N.COUNT }); } catch (e) { this.log('файлове от ' + code + ': ' + e.message); return false; }
    if (run.copy) try { const own = path.join(run.copy.here, '№' + (c.slot != null ? c.slot : c.seq)), l = run.copy.whole ? files.map((f) => ({ ...f, name: f.name.replace(/^[^/]+\//, '') })) : files; t.got = { n: lay(own, l), abs: own }; this.S.saveStore(); this.S.onChange('list'); return true; } catch (e) { this.log('файлове от ' + code + ': ' + e.message); return false; }
    const d = new Date(), z = (n) => String(n).padStart(2, '0'), when = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`, name = path.join('№' + (c.slot != null ? c.slot : c.seq), when), base = this.cfg().base, to = path.join(this.here('got'), name);
    files = files.map((f) => ({ ...f, name: f.name.replace(/^[^/]+\//, '') }));      // без името на самата папка
    BOX.write(to, files); for (const f of files) warn(path.join(to, f.name));
    t.got = { n: files.length, dir: name, base }; this.S.saveStore(); this.S.onChange('list'); return true;
  }
  folder({ id, code } = {}) { const r = this.S.runs.list.find((x) => x.id === Number(id) && x.files), t = r && r.to[code]; const d = t && t.got ? t.got.abs || path.join(t.got.base, this.cfg().got, t.got.dir) : ''; return d && fs.existsSync(d) ? d : ''; }
  // Докато някой чака, този компютър стои на линия с тайния код. Изпратеното се пази, докато командата е в списъка (за „Пусни на останалите“).
  look() {
    const live = new Set(), keep = new Set(); for (const r of this.S.runs.list) {
      const f = r.files; if (!f) continue; if (f.sha) keep.add(path.basename(this._box(f.sha))); const code = Object.keys(r.to).find((k) => OPEN.includes(r.to[k].s)); if (!code) continue; live.add(r.id); if (this.up.has(r.id)) continue;
      try { this.up.set(r.id, f.do === 'put' ? this.link.host({ code: f.code, data: fs.readFileSync(this._box(f.sha)), url: this.url }) : this.link.host({ code: f.code, url: this.url }, (b) => this._got(r, code, b))); } catch (e) { this.log('файлове: ' + e.message); }
    }
    for (const [id, h] of this.up) if (!live.has(id)) { h.stop(); this.up.delete(id); }
    const d = path.join(this.dir, 'za-prashtane'); if (fs.existsSync(d)) for (const x of fs.readdirSync(d)) if (/^[0-9a-f]{16}\.box$/.test(x) && !keep.has(x)) fs.rmSync(path.join(d, x), { force: true });
  }
}
module.exports = { Files, DEF, sub, lay, secret };
