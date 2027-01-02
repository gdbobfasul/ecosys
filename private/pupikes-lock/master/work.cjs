// Version: 1.0253
/* Команди до ИИ на компютрите в залата: „напиши уроци 23–45 от Италианския“ или каквото му напишеш. Чакат ред там, на избрания диск, в <диск>\Pupikes-AI
   (подредбата е в client/work.cjs). Програмата за ИИ и ботовете (deploy-scripts/ii-botove.json) пътуват веднъж, после само командата и данните ѝ —
   направо между двата компютъра (shared/link, както в Pupikes-SendTo). Готовото се връща в private/uroci-arhiv/.rabota/ot-kompyutri и чака проверка:
   в курсовете нищо не влиза само. Един урок се дава само на един компютър. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process'), BOX = require('../shared/box.cjs'), { DEF, lay, secret } = require('./files.cjs'), N = require('../shared/file-names.cjs');
const OPEN = ['wait', 'sent', 'run', 'need'], KINDS = ['write', 'expand'], LONG = ['programming', 'programming_m6'], GO = ['new', 'wait', 'run'];
const PY = { name: 'python-3.14.2-embed-amd64.zip', url: 'https://www.python.org/ftp/python/3.14.2/python-3.14.2-embed-amd64.zip', sha: 'f05e28d161c6b15af64a7cb7f08b4a22b3a6b03eee71baee24ea557b3bdd5798' };
const SCRIPTS = ['ii-zadacha.mjs', 'ii-komanda.mjs', 'gather-lessons.mjs', 'expand-lessons.mjs', 'lesson-ai-lib.mjs', 'lesson-photo-lib.mjs', 'lesson-writer.mjs'];
const LIBS = ['sharp', '@img/sharp-win32-x64', 'semver', 'detect-libc', 'color', 'color-string', 'color-convert', 'color-name', 'simple-swizzle', 'is-arrayish'];
// Какво се приема обратно: текстове, снимки и дневникът; нищо, което може да се пусне с щракване
const BACK = /^(uroci-kopie\/([a-z0-9_]+\/[\w-]+\.json|pics\/credits\.json|pics\/src\/[\w.-]+\.webp|belezhki-ot-ii\.txt)|material\/[a-z0-9_]+\/[\w-]+\/(danni\.json|zapiski\.md|iztochnici\.txt|snimki\/[\w.-]+\.webp)|dnevnik\.txt|otgovor\.json)$/, MADE = /^faylove\/.+\.(txt|md|json|csv|css|ts|py|php|sql|xml|yml|yaml|java|kt|c|cpp|cs|rb|pas|ini|log|srt|webp)$/i;      // .html, .js и подобни се пазят като .txt
const RUNS = /^(faylove\/.+)\.(html|js|mjs|cjs)$/i;
const text = (x, n) => String(x == null ? '' : x).replace(/[\x00-\x08\x0b-\x1f]/g, ' ').slice(0, n), ids = (a) => (Array.isArray(a) ? a : []).filter((x) => /^[\w-]{1,60}$/.test(x)).slice(0, 400);

class Work {
  constructor({ server, root, link = require('../shared/link/index.cjs'), log = () => {}, url, fetchImpl = fetch }) {
    this.S = server; this.root = root; this.link = link; this.log = log; this.url = url; this.fetch = fetchImpl; this.up = new Map(); this.line = Promise.resolve(); this.att = [];
    this.home = path.join(root, 'private/uroci-arhiv/.rabota'); this.back = path.join(this.home, 'ot-kompyutri'); server.onWork = (code, m) => this.took(code, m);
    this.timer = setInterval(() => this.look(), 5000); if (this.timer.unref) this.timer.unref(); this.look();
  }
  stop() { clearInterval(this.timer); for (const u of this.up.values()) u.forEach((h) => h.stop()); this.up.clear(); }
  _plan() { return JSON.parse(fs.readFileSync(path.join(this.root, 'private/pupikes-lock/shared/courses.json'), 'utf8')).courses; }
  _full(k, id) { return path.join(this.root, 'private/pupikes-lock/shared/lessons-full', k, id + '.json'); }
  _pc(code) { const c = this.S.store.computers[code]; return c && !c.admin && !c.virtual && c.kind === 'office' ? c : null; }
  _of(code, id) { const c = this.S.store.computers[code]; return ((c && c.works) || []).find((w) => w.id === String(id)); }
  title(id) { try { return (this._plan().flatMap((c) => c.lessons).find((l) => l.id === id) || {}).title || ''; } catch { return ''; } }
  courses() { try { return this._plan().map((c) => ({ key: c.key, title: c.title, n: c.lessons.length, long: LONG.includes(c.key) })); } catch { return []; } }
  /** Уроците от… до…, които още са за вършене: не са написани и не са дадени на друг компютър. */
  pick({ kind, course, from, to }) {
    const plan = this._plan(), c = plan.find((x) => x.key === course), a = Math.floor(Number(from)), b = Math.floor(Number(to)); if (!c || !KINDS.includes(kind) || !(a >= 1 && b >= a) || (kind === 'expand' && !LONG.includes(course))) return null;
    const given = this.given(), twins = /^programming_/.test(course) ? new Set(plan.find((x) => x.key === 'programming').lessons.filter((l) => fs.existsSync(this._full('programming', l.id))).map((l) => l.title)) : new Set();
    const todo = (l) => { const f = this._full(course, l.id); if (given.has(l.id)) return false; if (kind === 'write') return !fs.existsSync(f) && !twins.has(l.title); try { return JSON.parse(fs.readFileSync(f, 'utf8')).slides.some((s) => !s.blocks.some((x) => x.more === 2)); } catch { return false; } };
    return { c, plan, ids: c.lessons.filter((l) => l.n >= a && l.n <= b && l.type !== 'exam' && todo(l)).map((l) => l.id) };
  }
  given() { const s = new Set(); for (const w of [...Object.values(this.S.store.computers).flatMap((c) => c.works || []), ...(this.S.store.workOld || [])]) for (const id of ['stop', 'fail'].includes(w.s) ? w.done || [] : w.ids || []) s.add(id); return s; }
  _given() { try { fs.mkdirSync(this.home, { recursive: true }); const f = path.join(this.home, 'razdadeni.json'); fs.writeFileSync(f + '.tmp', JSON.stringify({ ids: [...this.given()] })); fs.renameSync(f + '.tmp', f); } catch (e) { this.log('раздадени уроци: ' + e.message); } }
  async _python() {
    const dir = path.join(this.home, 'komplekt'), zip = path.join(dir, PY.name), out = path.join(dir, 'python'); fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(zip) || BOX.sha(fs.readFileSync(zip)) !== PY.sha) { const r = await this.fetch(PY.url); if (!r.ok) throw new Error('Python: HTTP ' + r.status); const b = Buffer.from(await r.arrayBuffer()); if (BOX.sha(b) !== PY.sha) throw new Error('Python: sha256'); fs.writeFileSync(zip, b); }
    if (!fs.existsSync(path.join(out, 'python314._pth'))) { fs.mkdirSync(out, { recursive: true }); execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/tar.exe'), ['-xf', zip, '-C', out], { windowsHide: true, timeout: 60000 }); }
    return BOX.read(out, 'python').map((f) => (f.name === 'python/python314._pth' ? { ...f, data: Buffer.from('python314.zip\n.\n..\\botove\\search-bot\n') } : f));      // търсачът стои до него
  }
  // Програмата за ИИ: скриптовете, Python, библиотеките и всеки бот от списъка в своя папка. Без пароли и без уроци.
  async kit() {
    const at = (...p) => path.join(this.root, ...p), bots = JSON.parse(fs.readFileSync(at('deploy-scripts/ii-botove.json'), 'utf8'));
    const mods = LIBS.flatMap((m) => BOX.read(at('node_modules', m), 'node_modules/' + m, (n) => !/\/(test|src|install)\//.test(n.slice(('node_modules/' + m).length)) && !/\.(md|map|ts|cc|h)$/i.test(n)));
    const own = bots.flatMap((b) => [...b.files.map((f) => ({ name: `botove/${b.name}/${f}`, data: fs.readFileSync(at(b.from, f)) })), { name: `botove/${b.name}/bot.json`, data: Buffer.from(JSON.stringify({ name: b.name, about: b.about, run: b.run }, null, 1)) }]);
    return [...SCRIPTS.map((f) => ({ name: 'deploy-scripts/' + f, data: fs.readFileSync(at('deploy-scripts', f)) })), ...own, ...await this._python(), ...mods, { name: 'package.json', data: Buffer.from('{"private":true}') }];
  }
  // Планът на другите курсове не пътува: само на този, който се пише
  _box(id, q, p, files) {
    const put = (name, x) => ({ name, data: Buffer.from(JSON.stringify(x)) }); if (q.kind === 'ask') return [put('komanda.json', { id, kind: 'ask', text: q.text, papki: q.papki, chete: q.read, zapisva: q.save }), ...files];
    return [put('komanda.json', { id, kind: q.kind, course: q.course, ids: p.ids }), put('courses.json', { courses: p.plan.map((c) => (c.key === q.course ? c : { ...c, lessons: [] })) }), ...(q.kind === 'expand' ? p.ids.map((x) => ({ name: `uroci-kopie/${q.course}/${x}.json`, data: fs.readFileSync(this._full(q.course, x)) })) : [])];
  }
  /** Файлове към следващата свободна команда. */
  attach(list) { this.att = list.slice(0, 200).map((f) => ({ name: path.basename(f), file: f })); return { ok: true, files: this.att.map((f) => f.name) }; }
  _files() { let sum = 0; return this.att.map((f, i) => { const data = fs.readFileSync(f.file); if ((sum += data.length) > 3e8) throw new Error('файловете са над 300 MB'); return { name: BOX.okName(f.name) ? f.name : 'fayl-' + (i + 1) + (/\.\w{1,8}$/.exec(f.name) || [''])[0], data }; }); }
  /** Папките на този компютър за свободната команда: откъде се изпраща (може и нищо) и къде се получава готовото (за всеки компютър в своя подпапка №…). */
  askCfg() { const a = this.S.store.askHere || {}; return { ok: true, from: a.from || '', to: a.to || path.join(this.back, 'komandi') }; }
  // Прикачените и всичко от папката; име, което вече го има, получава номер
  _send(from) {
    const own = this._files(); if (!from) return own; let l; try { l = fs.readdirSync(from).filter((x) => !/^(\$RECYCLE\.BIN|System Volume Information|desktop\.ini)$/i.test(x)).map((x) => path.join(from, x)); } catch { throw new Error('no-dir'); }
    if (!l.length) throw new Error('from-empty'); if (l.some(secret)) throw new Error('secret'); let got; try { got = N.gather(l); } catch (e) { throw new Error(/^TOO/.test(e.message) ? 'too-big' : e.message); } if (!got.length) throw new Error('from-empty'); const used = new Set(['komanda.json', ...own.map((f) => f.name.toLowerCase())]);
    return [...own, ...got.map((f) => { let n = f.name; for (let i = 2; used.has(n.toLowerCase()); i++) n = f.name.replace(/(\.[^./]*)?$/, (e) => `-${i}${e}`); used.add(n.toLowerCase()); return { ...f, name: n }; })];
  }
  ready(code) { const c = this._pc(code); return !!(c && c.ai && c.ai.models.some((m) => c.ai.have.includes(m[0]) && /\bsee\b/.test(m[3]))); }
  /** Дава команда на един компютър (code) или една и съща на няколко (codes, само свободна команда). Редят се: две наведнъж не се смесват. */
  give(q = {}) { const r = this.line.then(() => this._give(q)).catch((e) => { this.log('команда до ИИ: ' + e.stack); return { ok: false, error: e.message }; }); this.line = r.then(() => {}); return r; }
  async _give({ code, codes, kind, course, from, to, disk, text: say, keep, pcs, here }) {
    // pcs: свободна команда със свой диск и свои папки за всеки компютър: [{ code, disk, read, save }]
    const own = new Map(), far = kind === 'ask' && Array.isArray(pcs); if (far) { codes = [...new Set(pcs.map((x) => x.code))]; for (const x of pcs) { const c = this._pc(x.code), o = { disk: x.disk, read: '', save: '' }; if (!c || !this.ready(x.code)) return { ok: false, error: c ? 'no-model' : 'nobody' }; for (const k of ['read', 'save']) if (String(x[k] || '').trim()) { o[k] = N.place(x[k]); if (!o[k] || !c.ai.disks.some((d) => d[0] === o[k].slice(0, 2).toUpperCase())) return { ok: false, error: 'bad-path' }; } own.set(x.code, o); } }
    const mine = { from: '', to: '' }; if (far && here) for (const k of ['from', 'to']) if (String(here[k] || '').trim() && !(mine[k] = N.place(here[k]))) return { ok: false, error: 'bad-path' };
    const S = this.S.store, ask = kind === 'ask', list = ask && Array.isArray(codes) ? codes : [code]; say = String(say || '').trim().slice(0, 20000); if (ask && !say) return { ok: false, error: 'empty' };
    if (!list.length || list.some((c) => !this._pc(c))) return { ok: false, error: 'nobody' }; if (list.some((c) => !this.ready(c))) return { ok: false, error: 'no-model' }; if (!this.S.runs.key()) return { ok: false, error: 'no-key' };
    const p = ask ? null : this.pick({ kind, course, from, to }); if (!ask && !p) return { ok: false, error: 'bad-lessons' }; if (p && !p.ids.length) return { ok: false, error: 'no-lessons' };
    const at = new Map(); for (const k of list) { const c = this._pc(k), want = String((own.get(k) || {}).disk || (!Array.isArray(codes) && disk) || c.aiDisk || this.disk(c)).toUpperCase(); if (!c.ai.disks.some((d) => d[0] === want)) return { ok: false, error: 'bad-disk' }; at.set(k, want); }
    fs.mkdirSync(this.back, { recursive: true }); const kit = await BOX.pack(await this.kit()), sha = BOX.sha(kit), files = ask ? this._send(mine.from) : [], key = () => crypto.randomBytes(24).toString('hex'); if (!fs.existsSync(this._kit(sha))) fs.writeFileSync(this._kit(sha), kit); let n = 0;
    for (const k of list) {
      const c = this._pc(k), { read = '', save = '' } = own.get(k) || {}, id = String(S.workSeq = (S.workSeq || 0) + 1), box = await BOX.pack(this._box(id, { kind, course, text: say, read, save, papki: (({ to, from }) => ({ to, from }))({ ...DEF, ...S.aiFolders }) }, p, files)), title = ask ? say.split('\n')[0].slice(0, 70) : `${p.c.title} · ${from}–${to}`; fs.writeFileSync(path.join(this.back, id + '.box'), box); c.aiDisk = at.get(k);
      const into = far ? path.join(mine.to || this.askCfg().to, '№' + (c.slot != null ? c.slot : c.seq)) : ''; const r = this.S.runs.send({ codes: [k] }, { preset: 'work', title: '🧠 ' + title, as: 'user', tool: 'work', work: { do: 'start', id, disk: c.aiDisk, kit: { sha, code: key() }, box: { sha: BOX.sha(box), code: key() } }, script: (ask ? say : `${kind}: ${p.ids.join(', ')}`) + (mine.from ? `\n⬆ ${mine.from} → ${read || c.aiDisk + '\\Pupikes-AI\\danni'}` : read ? `\n← ${read}` : '') + `\n→ ${save || c.aiDisk + '\\Pupikes-AI'}` + (into ? `\n⬇ ${into}` : '') }); if (!r.ok) return r;
      const all = c.works = c.works || []; all.push({ id, kind, ...(read && { read }), ...(save && { save }), ...(into && { into }), course: course || '', title, from: Number(from) || 0, to: Number(to) || 0, disk: c.aiDisk, ids: p ? p.ids : [], s: 'new', done: [], bad: [], total: p ? p.ids.length : 0, now: '', line: '', answer: '', at: Date.now(), run: r.id }); n++;
      while (all.length > 20) { const i = all.findIndex((w) => !GO.includes(w.s)); if (i < 0) break; const [w] = all.splice(i, 1); if (w.ids.length) S.workOld = [...(S.workOld || []), { ids: w.ids, done: w.done, s: w.s }].slice(-300); }
    }
    if (far && here) S.askHere = mine; if (ask && !keep) this.att = []; this._given(); this.S.saveStore(); this.look(); return { ok: true, n: p ? p.ids.length : n };
  }
  _kit(sha) { return path.join(this.back, 'programa-' + sha.slice(0, 12) + '.box'); }
  disk(c) { const win = (d) => d[0] === 'C:' || ((c.ai || {}).win || []).includes(d[0]), l = ((c.ai || {}).disks || []).slice().sort((a, b) => win(a) - win(b) || b[1] - a[1]);      // дял с Windows: само ако друг няма
    return c.aiDisk || (l[0] || ['C:'])[0]; }
  _ask(code, w, what, extra = {}) { return this.S.runs.send({ codes: [code] }, { preset: 'work', title: `🧠 ${what === 'give' ? '⬇' : '⏹'} ${w.title}`, as: 'user', tool: 'work', work: { do: what, id: w.id, ...extra }, script: what + ' ' + w.id }); }
  _run(code, w, what) { return this.S.runs.list.find((r) => r.work && r.work.id === w.id && r.work.do === what && r.to[code] && OPEN.includes(r.to[code].s)); }
  halt({ code, id } = {}) {
    const w = this._of(code, id); if (!w) return { ok: false, error: 'nobody' }; const r = this._run(code, w, 'start'); if (this._run(code, w, 'stop')) return { ok: true };
    if (r && ['wait', 'need'].includes(r.to[code].s)) { this.S.runs.stop({ id: r.id }); w.s = 'stop'; this._given(); this.S.saveStore(); return { ok: true }; } return this._ask(code, w, 'stop');
  }
  /** Взима готовото досега; на свършена команда папките ѝ на компютъра се чистят. */
  take({ code, id } = {}) { const w = this._of(code, id); if (!w) return { ok: false, error: 'nobody' }; if (this._run(code, w, 'give')) return { ok: true }; const r = this._ask(code, w, 'give', { code: crypto.randomBytes(24).toString('hex'), end: !GO.includes(w.s) }); if (r.ok) { w.asked = Date.now(); this.look(); } return r; }
  /** Папката с върнатото от една команда. */
  folder({ code, id } = {}) { const w = this._of(code, id); return w && w.got ? w.got.abs || path.join(this.back, w.got.dir) : ''; }
  // Докъде е стигнал: идва от компютъра
  took(code, m) {
    const x = m && m.work, w = x && this._of(code, x.id); if (!w) return; const s = ['wait', 'run', 'done', 'fail', 'stop'].includes(x.s) ? x.s : 'run', was = w.s;
    Object.assign(w, { s, done: ids(x.done).filter((i) => w.ids.includes(i)), bad: ids(x.bad).filter((i) => w.ids.includes(i)), now: ids([x.now])[0] || '', line: text(x.line, 200), answer: String(x.answer || '').replace(/[\x00-\x08\x0b-\x1f]/g, (c) => (c === '\n' ? c : ' ')).slice(0, 2500), at: Date.now() }); if (was !== s) this._given(); this.S.saveStore(); this.S.onChange('list');
    if (!GO.includes(s) && (w.done.length || (w.kind === 'ask' && s === 'done')) && !(w.got && w.got.end) && !(w.asked > Date.now() - 1800000 && was === s)) this.take({ code, id: w.id });      // свършил е: готовото се прибира само
  }
  async _got(run, code, buf) {
    const w = this._of(code, run.work.id); if (!w) return false; let files; try { files = await BOX.unpack(buf, { allow: (n) => BACK.test(n) || (w.kind === 'ask' && (MADE.test(n) || RUNS.test(n))) }); } catch (e) { this.log('готовото от ' + code + ': ' + e.message); return false; }
    const mine = files.filter((f) => { const m = /^(?:uroci-kopie|material)\/([a-z0-9_]+)\/([\w-]+)(?:\.json|\/)/.exec(f.name); return !m || m[1] === 'pics' || (m[1] === w.course && w.ids.includes(m[2])); }).map((f) => (RUNS.test(f.name) ? { ...f, name: f.name + '.txt' } : f)), name = w.kind === 'ask' ? w.id + '-komanda' : `${w.id}-${w.course}-${w.from}-${w.to}`;
    BOX.write(path.join(this.back, name), mine); let abs = ''; if (w.into) try { const l = mine.filter((f) => f.name.startsWith('faylove/')).map((f) => ({ ...f, name: f.name.slice(8) })); if (l.length) { lay(w.into, l); abs = w.into; } } catch (e) { this.log('готовото в ' + w.into + ': ' + e.message); }
    w.got = { at: Date.now(), end: !!run.work.end, n: mine.filter((f) => /^(uroci-kopie\/(?!pics\/).*\.json|faylove\/.*)$/.test(f.name)).length, dir: name, ...(abs && { abs }) }; this.S.saveStore(); this.S.onChange('list'); return true;
  }
  // Докато командата не е приключила, този компютър чака другия под тайния ѝ код
  look() {
    let changed = false; for (const c of Object.values(this.S.store.computers)) for (const w of c.works || []) if (w.s === 'new') { const r = this.S.runs.list.find((x) => x.id === w.run), t = r && r.to[c.code]; if (!t || ['fail', 'refused', 'stop'].includes(t.s)) { w.s = t && t.s === 'stop' ? 'stop' : 'fail'; w.line = text(t && t.log, 200); changed = true; } } if (changed) { this._given(); this.S.saveStore(); this.S.onChange('list'); }
    const live = new Set(), kits = new Set(); for (const r of this.S.runs.list) {
      const w = r.work, code = w && Object.keys(r.to).find((k) => OPEN.includes(r.to[k].s)); if (!code || w.do === 'stop') continue; live.add(r.id); if (w.kit) kits.add(path.basename(this._kit(w.kit.sha))); if (this.up.has(r.id)) continue;
      try { this.up.set(r.id, w.do === 'start' ? [[w.kit.code, this._kit(w.kit.sha)], [w.box.code, path.join(this.back, w.id + '.box')]].map(([k, f]) => this.link.host({ code: k, data: fs.readFileSync(f), url: this.url })) : [this.link.host({ code: w.code, url: this.url }, (b) => this._got(r, code, b))]); } catch (e) { this.log('прехвърляне: ' + e.message); }
    }
    for (const [id, u] of this.up) if (!live.has(id)) { u.forEach((h) => h.stop()); this.up.delete(id); const r = this.S.runs.list.find((x) => x.id === id); if (r && r.work.do === 'start') fs.rmSync(path.join(this.back, r.work.id + '.box'), { force: true }); for (const f of fs.readdirSync(this.back)) if (/^programa-[0-9a-f]{12}\.box$/.test(f) && !kits.has(f)) fs.rmSync(path.join(this.back, f), { force: true }); }
  }
  view(code) {
    const c = this._pc(code); if (!c) return null;
    return { disk: this.disk(c), ready: this.ready(code), list: (c.works || []).slice(-6).reverse().map((w) => { const r = this.S.runs.list.filter((x) => x.work && x.work.id === w.id && x.to[code]).pop(), t = r && r.to[code]; return { ...w, ids: undefined, got: w.got ? { n: w.got.n, abs: w.got.abs || '' } : null, cmd: t && (OPEN.includes(t.s) || t.s === 'fail') ? { do: r.work.do, s: t.s, log: t.log } : null }; }) };
  }
}
module.exports = { Work, BACK, MADE, RUNS };
