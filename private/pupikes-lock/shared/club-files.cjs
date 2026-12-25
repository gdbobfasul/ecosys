// Version: 1.0252
/* Файловете на клуба. Резервациите и счетоводството са отделно от останалото:
     rezervatsii-bron.json       — записаните часове за компютри и стаи
     schetovodstvo-zaetost.json  — плащанията, кой кога колко е ползвал, добавеното време и праненето
     clients.json                — компютри, курсисти, сервиз, цени
   Всеки се пише през .tmp, а предишният остава като .bak: спрян ток не оставя половин файл.

   ФОРМАТ на двата отделни файла: { kind, format, rev, program, saved, data }. Всяка версия трябва да чете файловете на всяка друга:
   1) Обикновена промяна = САМО ново поле. Старо поле не се маха, не се преименува и не сменя смисъла си. Номерът остава същият.
      Непознатите полета се пазят и се записват обратно, затова и по-стара версия не губи добавеното от по-нова.
   2) Ако това не стига: добавя се ред в FORMATS с up (от предишния формат) и down (към предишния). Формат 1 е винаги в основното име,
      формат N — в „име.fN.json“. Новата версия пише и всички по-стари формати, така че старата програма си чете своя файл.
      При пускане се взема файлът с най-голям rev: ако междувременно е работила стара версия, нейните записи се превръщат в новия формат.
   test/fixtures пази истински файл от формат 1 — този тест никога не се сменя, само се добавят нови. */
'use strict';
const fs = require('fs'), path = require('path');
const PARTS = [   // счетоводството е първо: прекъсване между двата файла не губи пари, а повторно вписване се познава по ref
  { file: 'schetovodstvo-zaetost.json', kind: 'accounting', keys: ['ledger', 'extra', 'washes', 'washSeq'] },
  { file: 'rezervatsii-bron.json', kind: 'reservations', keys: ['reservations', 'roomBookings', 'resSeq', 'roomSeq', 'lapsed'] },
];
const CLIENTS = 'clients.json', SPLIT = PARTS.flatMap(p => p.keys);
const FORMATS = [{ format: 1 }];       // следващ: { format: 2, up: (kind, data) => data, down: (kind, data) => data }
const copy = (x) => JSON.parse(JSON.stringify(x));
let VERSION = ''; try { VERSION = require('../package.json').version; } catch {}

class ClubFiles {
  constructor(dir, { formats = FORMATS, version = VERSION } = {}) { this.dir = dir; this.last = {}; this.rev = {}; this.more = {}; this.formats = formats; this.version = version; }
  _name(p, format) { return format === 1 ? p.file : p.file.replace(/\.json$/, '.f' + format + '.json'); }
  _read(name) {
    const f = path.join(this.dir, name);
    for (const x of [f, f + '.bak']) {
      if (!fs.existsSync(x)) continue;
      try { const j = JSON.parse(fs.readFileSync(x, 'utf8')); if (j && typeof j === 'object') return j; } catch {}
      if (x === f) try { fs.copyFileSync(f, f + '.broken-' + Date.now()); fs.unlinkSync(f); } catch {}   // повреденият се пази
    }
    return null;
  }
  _write(name, text) {
    const f = path.join(this.dir, name); fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(f + '.tmp', text);
    if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); fs.renameSync(f + '.tmp', f);
  }
  load() {
    const store = this._read(CLIENTS) || {}, old = {}; for (const k of SPLIT) if (store[k] !== undefined) { old[k] = store[k]; delete store[k]; }
    for (const p of PARTS) {
      let best = null;
      this.formats.forEach((F, i) => { const j = this._read(this._name(p, F.format)); if (j && j.data && typeof j.data === 'object' && (!best || (j.rev || 0) >= best.rev)) best = { i, rev: j.rev || 0, data: j.data }; });
      if (!best) continue;
      let d = best.data; for (let i = best.i + 1; i < this.formats.length; i++) d = this.formats[i].up(p.kind, copy(d));
      this.rev[p.kind] = best.rev; this.more[p.kind] = {};
      for (const k of Object.keys(d)) if (p.keys.includes(k)) store[k] = d[k]; else this.more[p.kind][k] = d[k];   // непознато — пази се
    }
    this._merge(store, old); return store;
  }
  // Версиите до 1.0.14 държат всичко в clients.json: записите оттам се добавят, без повторения.
  _merge(store, old) {
    for (const k of SPLIT) {
      if (old[k] === undefined) continue; if (store[k] === undefined) { store[k] = old[k]; continue; }
      if (!Array.isArray(old[k])) { store[k] = Math.max(Number(store[k]) || 0, Number(old[k]) || 0); continue; }
      const key = k === 'ledger' || k === 'extra' ? (x) => JSON.stringify(x) : (x) => [x.id, x.fromTs, x.name].join('|'), have = new Set(store[k].map(key));
      for (const x of old[k]) if (!have.has(key(x))) { if (x.id != null && store[k].some(y => y.id === x.id)) x.id = Math.max(...[...store[k], ...old[k]].map(y => Number(y.id) || 0)) + 1; store[k].push(x); }
    }
    for (const [list, seq] of [['reservations', 'resSeq'], ['roomBookings', 'roomSeq'], ['washes', 'washSeq']]) if ((store[list] || []).length) store[seq] = Math.max(Number(store[seq]) || 0, ...store[list].map(x => Number(x.id) || 0));
  }
  save(store) {
    let ok = true;
    for (const p of PARTS) {
      let data = { ...this.more[p.kind] }; for (const k of p.keys) if (store[k] !== undefined) data[k] = store[k];
      const text = JSON.stringify(data); if (text === this.last[p.kind]) continue;
      const rev = (this.rev[p.kind] || 0) + 1, saved = new Date().toISOString();
      try {
        for (let i = this.formats.length - 1; i >= 0; i--) {
          const format = this.formats[i].format; this._write(this._name(p, format), JSON.stringify({ kind: p.kind, format, rev, program: this.version, saved, data }, null, 2));
          if (i) data = this.formats[i].down(p.kind, copy(data));
        }
        this.rev[p.kind] = rev; this.last[p.kind] = text;
      } catch (e) { ok = false; console.error('запис на ' + p.file + ': ' + e.message); }   // пробва се пак при следващия запис
    }
    if (!ok) return false;                                  // старият общ файл не се стеснява, докато отделните не са записани
    const rest = {}; for (const k of Object.keys(store)) if (!SPLIT.includes(k)) rest[k] = store[k];
    const text = JSON.stringify(rest, null, 2); if (text === this.last[CLIENTS]) return true;
    try { this._write(CLIENTS, text); this.last[CLIENTS] = text; return true; } catch (e) { console.error('запис на ' + CLIENTS + ': ' + e.message); return false; }
  }
}
module.exports = { ClubFiles, PARTS, FORMATS };
