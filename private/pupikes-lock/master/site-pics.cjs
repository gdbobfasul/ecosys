// Version: 1.0253
/* Кои снимки към уроците вече са на сайта и могат да се изтеглят. От всеки пакет се чете само описанието в началото му (без самите снимки).
   Без това урок с още некачени снимки би получил отметка „готов“, а на екрана би пишело „Снимката още не е изтеглена“. */
'use strict';
const fs = require('fs'), SITE = 'https://pupikes.app/';
const idsOf = (o, out = new Set()) => { if (Array.isArray(o)) o.forEach((x) => idsOf(x, out)); else if (o && typeof o === 'object') { if (o.type === 'image') out.add(o.id); else if (o.type === 'pics') (o.items || []).forEach((x) => out.add(x.id)); else Object.values(o).forEach((x) => idsOf(x, out)); } return out; };
class SitePics {
  constructor({ file = '', site = SITE, fetchImpl = fetch, every = 60000 } = {}) { Object.assign(this, { file, site, fetchImpl, every, at: 0, going: null, packs: {} }); try { this.packs = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {} }
  // Най-много веднъж в минута; няма ли интернет, остава последното известно
  fresh() { if (Date.now() - this.at < this.every) return Promise.resolve(); return (this.going = this.going || this._look().catch(() => {}).finally(() => { this.at = Date.now(); this.going = null; })); }
  async _look() {
    const get = async (u, h) => { const r = await this.fetchImpl(this.site + u, { cache: 'no-store', headers: h || {}, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; };
    const part = async (l, a, b) => { const r = await get(l.file + '?v=' + l.sha256.slice(0, 12), { Range: `bytes=${a}-${b}` }); if (r.status !== 206) throw new Error('няма части'); return Buffer.from(await r.arrayBuffer()); };
    const list = await (await get('lesson-pics.json?t=' + Date.now())).json(), next = {};
    await Promise.all(Object.entries(list).map(async ([k, l]) => {
      if (this.packs[k] && this.packs[k].sha256 === l.sha256) { next[k] = this.packs[k]; return; }
      const h = await part(l, 0, 11); if (h.toString('latin1', 0, 8) !== 'PUPICS1\n') return; const n = h.readUInt32LE(8); if (n > 5e6) return;
      next[k] = { sha256: l.sha256, ids: Object.keys(JSON.parse((await part(l, 12, 11 + n)).toString('utf8'))) };
    }));
    this.packs = next; if (this.file) try { fs.writeFileSync(this.file, JSON.stringify(next)); } catch {}
  }
  // Всички снимки в тези страници ли са на сайта
  all(course, slides) { const want = [...idsOf(slides)]; if (!want.length) return true; const p = this.packs[course]; if (!p) return false; const have = new Set(p.ids); return want.every((x) => have.has(x)); }
}
module.exports = { SitePics, idsOf };
