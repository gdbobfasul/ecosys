// Version: 1.0252
/* Копия на данните на администратора: всеки ден на друг диск на същия компютър и, ако е избран, на офис компютър в мрежата на клуба.
     <диск>:\Pupikes-Club-Backup\2026-12-25\       — clients.json, rezervatsii-bron.json, schetovodstvo-zaetost.json както са
     <диск>:\Pupikes-Club-Backup\otgovori\         — рисунките и записите на курсистите (само новите)
     офис компютър: ProgramData\Pupikes-Club-Backup\2026-12-25.pkb — същите три файла, шифровани с ключ от CLUB_SIGN_KEY (.env): на онзи компютър сядат клиенти.
   Пазят се последните 30 дни и по едно копие от месец за година назад. Данни с по-малко записи не заместват по-пълно копие от същия ден. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const KEEP = ['otgovori', 'schetovodstvo-snimki'];      // рисунките и записите на курсистите, снимките на плащания: само новите
const ROOT = 'Pupikes-Club-Backup', FILE = /^(clients|rezervatsii-bron|schetovodstvo-zaetost|schetovodstvo-popravki)(\.f\d+)?\.json$/, DAY = /^\d{4}-\d\d-\d\d(-\d+)?$/, HOUR = 3600e3;
const day = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const keyOf = (sign) => crypto.createHmac('sha256', sign).update('club-backup').digest();
function seal(sign, files) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(sign), iv), x = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(files))), c.final()]); return Buffer.concat([Buffer.from('PKB1'), iv, c.getAuthTag(), x]); }
function open(sign, b) { if (b.subarray(0, 4).toString() !== 'PKB1') throw new Error('format'); const d = crypto.createDecipheriv('aes-256-gcm', keyOf(sign), b.subarray(4, 16)); d.setAuthTag(b.subarray(16, 32)); return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(32)), d.final()]))); }
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
// Колко записи има: празна или върната назад програма не бива да изтрие по-пълно копие.
const count = (files) => { let n = 0; for (const t of Object.values(files)) try { const j = JSON.parse(t), d = j.data || j; for (const k of ['ledger', 'enrollments']) n += (d[k] || []).length; } catch {} return n; };
function prune(names) {                                    // имена → кои да се махнат
  const all = names.filter((n) => DAY.test(n)).sort().reverse(), days = [...new Set(all.map((n) => n.slice(0, 10)))], keep = new Set(days.slice(0, 30)), months = new Map();
  for (const d of days) months.set(d.slice(0, 7), d); for (const m of [...months.keys()].slice(0, 12)) keep.add(months.get(m));
  return all.filter((n) => !keep.has(n.slice(0, 10)));
}
function driveList() { const out = []; for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ') try { const s = fs.statfsSync(c + ':\\'); if (s.blocks) out.push({ drive: c + ':', freeGB: Math.round(s.bavail * s.bsize / 1073741824) }); } catch {} return out; }

class Backup {
  // dir: данните; flush: записва чакащото; send(code, съобщение) → стигна ли; online() → офис компютрите [{code, name}]; prefer: диск по подразбиране
  constructor({ dir, flush = () => {}, sign = () => '', send = () => false, online = () => [], prefer = '', drives = driveList, root = null, now = Date.now }) {
    Object.assign(this, { dir, flush, sign, send, online, prefer, drives, root, now }); this.cfgFile = path.join(dir, 'backup.json'); this.cfg = {}; this.wait = new Map(); this.busy = false;
    try { this.cfg = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')); } catch {}
  }
  _keep() { try { fs.writeFileSync(this.cfgFile + '.tmp', JSON.stringify(this.cfg)); fs.renameSync(this.cfgFile + '.tmp', this.cfgFile); } catch {} }
  _disk(list) {                                            // избраният; иначе друг диск, не този с данните
    const own = path.parse(path.resolve(this.dir)).root.slice(0, 2).toUpperCase(), other = list.filter((d) => d.drive !== own);
    return this.cfg.disk || (other.find((d) => d.drive === this.prefer.toUpperCase()) || [...other].sort((a, b) => b.freeGB - a.freeGB)[0] || list[0] || {}).drive || null;
  }
  _rootOf(disk) { return this.root || path.join(disk + '\\', ROOT); }
  state() { const list = this.drives(); return { ok: true, disk: this._disk(list), pc: this.cfg.pc || '', drives: list, pcs: this.online(), local: this.cfg.local || null, net: this.cfg.net || null }; }
  set({ disk, pc }) { if (disk && this.drives().some((d) => d.drive === disk)) this.cfg.disk = disk; if (pc !== undefined && pc !== this.cfg.pc) { this.cfg.pc = String(pc || ''); this.cfg.net = null; } this._keep(); }
  files() { this.flush(); const out = {}; for (const n of fs.readdirSync(this.dir)) if (FILE.test(n)) out[n] = fs.readFileSync(path.join(this.dir, n), 'utf8'); return out; }
  // Копие на диска. Връща { ok, name } или { ok: false, error }.
  local(files = this.files()) {
    if (!count(files)) return { ok: false, error: 'empty' };
    const at = this.now(), disk = this._disk(this.drives()); let name = day(at);
    try {
      if (!disk) throw new Error('disk'); const root = this._rootOf(disk); fs.mkdirSync(root, { recursive: true });
      for (let i = 2; fs.existsSync(path.join(root, name)) && count(this._readDir(path.join(root, name))) > count(files); i++) name = day(at) + '-' + i;
      const to = path.join(root, name), tmp = path.join(root, '.new'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
      for (const [n, t] of Object.entries(files)) { fs.writeFileSync(path.join(tmp, n), t); if (sha(fs.readFileSync(path.join(tmp, n))) !== sha(t)) throw new Error('verify'); }
      fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(tmp, to);                       // старото си отива чак когато новото е проверено
      for (const d of KEEP) this._answers(path.join(this.dir, d), path.join(root, d));
      for (const n of prune(fs.readdirSync(root))) fs.rmSync(path.join(root, n), { recursive: true, force: true });
      this.cfg.local = { ts: at, path: to, sum: sha(JSON.stringify(files)) }; this._keep(); return { ok: true, name, path: to };
    } catch (e) { this.cfg.local = { ...(this.cfg.local || {}), error: String(e.code || e.message), errorTs: at }; this._keep(); return { ok: false, error: 'disk' }; }
  }
  _answers(from, to) { let l = []; try { l = fs.readdirSync(from); } catch { return; } fs.mkdirSync(to, { recursive: true }); for (const n of l) { const a = path.join(from, n), b = path.join(to, n), s = fs.statSync(a); if (s.isFile() && !(fs.existsSync(b) && fs.statSync(b).size === s.size && fs.statSync(b).mtimeMs >= s.mtimeMs)) fs.copyFileSync(a, b); } }
  _readDir(d) { const out = {}; for (const n of fs.readdirSync(d)) if (FILE.test(n)) out[n] = fs.readFileSync(path.join(d, n), 'utf8'); return out; }
  // Въпрос към офис компютър и отговорът му.
  _ask(code, msg, ms = 20000) {
    const id = crypto.randomBytes(8).toString('hex');
    return new Promise((ok) => { const t = setTimeout(() => done(null), ms), done = (x) => { clearTimeout(t); this.wait.delete(id); ok(x); }; this.wait.set(id, { code, done }); if (!this.send(code, { ...msg, id })) done(null); });
  }
  onMsg(code, m) { const w = this.wait.get(m.id); if (w && w.code === code) w.done(m); }
  async net(files = this.files(), name = day(this.now())) {
    const code = this.cfg.pc, sign = this.sign(); if (!code) return { ok: true, off: true }; if (!sign) return { ok: false, error: 'key' }; if (!count(files)) return { ok: false, error: 'empty' };
    const data = seal(sign, files), r = await this._ask(code, { type: 'backup-put', name, data: data.toString('base64') });
    if (!r || r.sha !== sha(data)) return { ok: false, error: r ? 'pc' : 'offline' };
    this.cfg.net = { ts: this.now(), code, sum: sha(JSON.stringify(files)) }; this._keep(); return { ok: true };
  }
  async run() { const f = this.files(), a = this.local(f), b = await this.net(f, a.name); return { ok: a.ok && b.ok, local: a, net: b }; }
  // Проверява често, копира при нов ден или ако нещо е сменено за последния час.
  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      const f = this.files(), sum = sha(JSON.stringify(f)), t = this.now(), due = (l) => !l || !l.ts || l.error || day(l.ts) !== day(t) || (l.sum !== sum && t - l.ts > HOUR); let name;
      if (due(this.cfg.local)) name = this.local(f).name; else name = path.basename(this.cfg.local.path);
      if (this.cfg.pc && due(this.cfg.net)) await this.net(f, name);
    } finally { this.busy = false; }
  }
  // Откъде може да се върне: всички дискове и включените офис компютри.
  async copies() {
    const out = [], roots = this.root ? [this.root] : this.drives().map((d) => this._rootOf(d.drive));
    for (const r of roots) { let l = []; try { l = fs.readdirSync(r); } catch { continue; } for (const n of l) if (DAY.test(n)) out.push({ from: 'local', path: path.join(r, n), name: n, where: r }); }
    for (const x of await Promise.all(this.online().map(async (p) => ({ p, r: await this._ask(p.code, { type: 'backup-list' }, 4000) })))) for (const n of ((x.r || {}).list || []).slice(0, 100)) if (DAY.test(n)) out.push({ from: 'net', code: x.p.code, name: n, where: x.p.name });
    return out.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
  }
  async restore(c) {
    let files; try {
      if (c.from === 'local') files = this._readDir(c.path);
      else { const b = c.from === 'file' ? fs.readFileSync(c.path) : Buffer.from(((await this._ask(c.code, { type: 'backup-get', name: c.name })) || {}).data || '', 'base64'); files = open(this.sign(), b); }
      for (const [n, t] of Object.entries(files)) if (!FILE.test(n) || !JSON.parse(t)) throw new Error('file'); if (!files['clients.json']) throw new Error('file');
    } catch (e) { return { ok: false, error: 'bad' }; }
    const now = this.files(), old = path.join(this.dir, 'predi-vrashtane-' + this.now()); fs.mkdirSync(old); for (const n of Object.keys(now)) fs.copyFileSync(path.join(this.dir, n), path.join(old, n));   // сегашните се пазят
    for (const [n, t] of Object.entries(files)) { fs.writeFileSync(path.join(this.dir, n + '.tmp'), t); fs.renameSync(path.join(this.dir, n + '.tmp'), path.join(this.dir, n)); }
    for (const n of fs.readdirSync(this.dir)) if ((FILE.test(n) && !files[n]) || FILE.test(n.replace(/\.bak$/, '')) && n.endsWith('.bak')) fs.rmSync(path.join(this.dir, n));
    if (c.from === 'local') for (const d of KEEP) this._answers(path.join(path.dirname(c.path), d), path.join(this.dir, d)); return { ok: true, old };
  }
}
module.exports = { Backup, seal, open, prune, count, day };
