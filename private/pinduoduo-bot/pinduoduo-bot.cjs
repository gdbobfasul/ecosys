// ─────────────────────────────────────────────────────────────────────────────
// PINDUODUO-BOT — търси в Pinduoduo (yangkeduo.com), ПРЕВЕЖДА намереното от китайски
// на български и филтрира по твои правила. ВСИЧКО го прави този бот.
//
// Закача се за ТВОЯ вече-логнат браузър (CDP порт 9226 — виж pinduoduo-bot-launch.cjs).
// НЕ пипа акаунта ти: ти влизаш веднъж ръчно, ботът само чете резултатите от страницата.
//
// Команди:
//   search --key "<дума/фраза>" [опции]      търси и показва преведени резултати
//   saved                                     показва запазените търсения
//   search --name "<запазено>"                пуска запазено търсене
//   extract [същите филтри]                   ЧЕТЕ текущия отворен таб (ти търсиш РЪЧНО, ботът чете+превежда)
//   open --n <N>                              отваря N-тия резултат от последния отчет в браузъра
//   cookies --import <export.json>            внеси бисквитки от Firefox (Cookie-Editor export) → логва Chrome
//                                             (или: search ... --cookies <export.json> — внася преди търсене)
//
// Опции на search:
//   --key "<текст>"        критерий за търсене (китайски/английски/цифри). Напр. "playstation 5 pro"
//   --zh                   преведи критерия на КИТАЙСКИ преди търсене (често дава повече резултати)
//   --exclude "a,b,数字"   пропусни резултати, съдържащи тези думи/символи/цифри (в КИТАЙСКИЯ или в ПРЕВОДА)
//   --min <число>          само цена ≥ (в юани ¥)
//   --max <число>          само цена ≤ (в юани ¥)         (--min и --max заедно = „между")
//   --pages <N>            колко пъти да скролне за още резултати (по подр. 4)
//   --limit <N>            макс. резултати за превод/показване (по подр. 40 — пази безплатния превод)
//   --rate <ЛВ за 1¥>      показвай и приблизителна цена в лева (по подр. от config.json)
//   --fen                  цените са във фен (×1/100) — ако видиш, че числата са 100× по-големи
//   --save "<име>"         запази това търсене с всичките му правила под дадено име
//   --raw                  не превеждай (по-бързо, само китайски)
//   --json                 изведи и суров JSON отчет
// ─────────────────────────────────────────────────────────────────────────────
const path = require('path');
const fs = require('fs');
const https = require('https');

const HERE = __dirname;
const PW = require(path.join(process.cwd(), 'desktop/selflearning-friend/node_modules/playwright'));

const SEARCHES = path.join(HERE, 'searches.json');
const CONFIG = path.join(HERE, 'config.json');
const REPORTS = path.join(HERE, 'reports');
const LASTRUN = path.join(HERE, 'last-results.json');
fs.mkdirSync(REPORTS, { recursive: true });

// ── CLI помощници ──
function arg(n, d = null) { const i = process.argv.indexOf(n); return (i > 0 && process.argv[i + 1] !== undefined && !String(process.argv[i + 1]).startsWith('--')) ? process.argv[i + 1] : d; }
function has(n) { return process.argv.includes(n); }
function load(p, d) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return d; } }
function save(p, o) { fs.writeFileSync(p, JSON.stringify(o, null, 1)); }

const cfg = load(CONFIG, null) || { langpair: 'zh-CN|bg', cny_to_bgn: 0.25, domain: 'https://mobile.yangkeduo.com' };
if (!fs.existsSync(CONFIG)) save(CONFIG, cfg);

// ── Превод: MyMemory (безплатно, на части ≤450 знака) — същият подход като преводача на имейл-бота ──
function httpGet(url) {
  return new Promise((resolve) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve(d));
    }).on('error', () => resolve(''));
  });
}
function chunk(text, n) {
  const parts = []; let s = (text || '').replace(/\s+/g, ' ').trim();
  while (s.length > n) { let cut = s.lastIndexOf(' ', n); if (cut < 1) cut = n; parts.push(s.slice(0, cut)); s = s.slice(cut).trim(); }
  if (s) parts.push(s); return parts;
}
let TRANS_DISABLED = false;
async function translate(text, pair) {
  if (!text || TRANS_DISABLED) return text || '';
  pair = pair || cfg.langpair || 'zh-CN|bg';
  const out = [];
  for (const part of chunk(text, 450)) {
    const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(part) + '&langpair=' + encodeURIComponent(pair);
    const raw = await httpGet(url);
    let t = part;
    try {
      const j = JSON.parse(raw);
      t = (j.responseData && j.responseData.translatedText) || part;
      if (/YOU USED ALL AVAILABLE FREE TRANSLATIONS/i.test(t)) { TRANS_DISABLED = true; return text; } // изчерпан дневен лимит → спри да хабиш
    } catch (_) {}
    out.push(t);
    await new Promise((r) => setTimeout(r, 400));
  }
  return out.join(' ');
}

// ── Свързване с твоя логнат браузър ──
async function connect() {
  for (const port of [9226, 9222, 9223]) {
    try { return await PW.chromium.connectOverCDP('http://127.0.0.1:' + port); } catch (_) {}
  }
  console.log('✗ Няма отворен браузър с debug порт. Пусни първо:  node private/pinduoduo-bot/pinduoduo-bot-launch.cjs  и влез в Pinduoduo.');
  process.exit(1);
}
function allPages(browser) { const ps = []; for (const ctx of browser.contexts()) for (const p of ctx.pages()) ps.push(p); return ps; }
async function getPage(browser) {
  const ctx = browser.contexts()[0] || await browser.newContext();
  const pages = allPages(browser);
  const pdd = pages.find((p) => /yangkeduo\.com|pinduoduo/.test(p.url()));
  return pdd || pages.find((p) => p.url() === 'about:blank') || pages[0] || await ctx.newPage();
}

// ── Извличане на стоки от страницата (няколко стратегии, за да е устойчиво на обфускация) ──
async function extractGoods(page) {
  return await page.evaluate(() => {
    const out = []; const seen = new Set();
    const pushItem = (o) => {
      if (!o || !o.name) return;
      const key = (o.id || '') + '|' + o.name;
      if (seen.has(key)) return; seen.add(key);
      out.push(o);
    };
    const numify = (v) => { if (v == null) return null; const n = parseFloat(String(v).replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; };
    // Стратегия A: глобални данни (window.rawData / __NEXT_DATA__ / разни стейтове) — дълбок обход
    try {
      const roots = [window.rawData, window.__NEXT_DATA__, window.__INITIAL_STATE__, window.__STORE__, window.__raw_data__, window.goods_list];
      const visit = (node, depth) => {
        if (!node || depth > 8) return;
        if (Array.isArray(node)) {
          for (const it of node) {
            if (it && typeof it === 'object') {
              const name = it.goods_name || it.goodsName || it.goods_title || it.title;
              const id = it.goods_id || it.goodsId || it.goods_sn || it.id;
              if (name && (id || it.price || it.group_price || it.min_group_price)) {
                const priceRaw = it.price || it.group_price || it.min_group_price || it.min_on_sale_group_price || it.normal_price;
                pushItem({
                  id: id != null ? String(id) : '',
                  name: String(name),
                  priceRaw: priceRaw != null ? numify(priceRaw) : null,
                  priceField: priceRaw != null ? String(priceRaw) : '',
                  sales: it.sales_tip || it.sales || it.sold_quantity || it.cnt || '',
                  url: id != null ? ('https://mobile.yangkeduo.com/goods.html?goods_id=' + id) : '',
                  img: it.thumb_url || it.hd_thumb_url || it.image_url || '',
                  src: 'json',
                });
              }
              visit(it, depth + 1);
            }
          }
        } else if (typeof node === 'object') {
          for (const k in node) { try { visit(node[k], depth + 1); } catch (_) {} }
        }
      };
      roots.forEach((r) => visit(r, 0));
    } catch (_) {}
    // Стратегия B: DOM евристика — връзки към стока + видима цена (¥)
    try {
      const anchors = Array.from(document.querySelectorAll('a[href*="goods_id="], a[href*="/goods"]'));
      for (const a of anchors) {
        const href = a.href || '';
        const m = href.match(/goods_id=(\d+)/);
        const id = m ? m[1] : '';
        const txt = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt || txt.length < 4) continue;
        // цена: търси ¥ в самата връзка или в родителя
        let priceNode = a;
        let priceTxt = '';
        for (let up = 0; up < 3 && priceNode; up++) {
          const t = (priceNode.innerText || '');
          const pm = t.match(/[¥￥]\s?([\d.,]+)/);
          if (pm) { priceTxt = pm[1]; break; }
          priceNode = priceNode.parentElement;
        }
        const name = txt.replace(/[¥￥]\s?[\d.,]+/g, '').replace(/已拼\S*|拼单\S*/g, '').trim().slice(0, 120);
        pushItem({
          id, name,
          priceRaw: priceTxt ? parseFloat(priceTxt.replace(/,/g, '')) : null,
          priceField: priceTxt, sales: '',
          url: id ? ('https://mobile.yangkeduo.com/goods.html?goods_id=' + id) : href,
          img: (a.querySelector('img') || {}).src || '',
          src: 'dom',
        });
      }
    } catch (_) {}
    // Стратегия C: карти с видима цена (¥), дори без връзка (Pinduoduo често навигира с JS) —
    // тръгва от ценовия възел, качва се до картата, взема заглавие + снимка + goods_id отвсякъде в поддървото
    try {
      const findId = (el) => {
        for (let n = el, d = 0; n && d < 4; n = n.parentElement, d++) {
          for (const at of ['data-goods-id', 'data-goodsid', 'data-oakgoodsid']) { const v = n.getAttribute && n.getAttribute(at); if (v && /^\d+$/.test(v)) return v; }
          const oc = (n.getAttribute && (n.getAttribute('onclick') || '')) || '';
          const mm = oc.match(/goods_id["'=:\s]+(\d{6,})/) || (n.outerHTML || '').match(/goods_id["'=:\s]+(\d{6,})/);
          if (mm) return mm[1];
        }
        return '';
      };
      // Цените често са цепнати („￥" и „5149" в отделни възли), затова скенираме ЕЛЕМЕНТИ с
      // кратък innerText, който съдържа цена, и взимаме най-вътрешния (без наследник със същата цена).
      const PR = /[¥￥]\s?([\d][\d.,]*)/;
      const cands = [];
      const els = document.querySelectorAll('span,em,b,strong,div,p,i');
      for (const el of els) {
        const t = (el.innerText || '');
        if (t.length > 40 || !PR.test(t)) continue;
        // леаф: няма дете-елемент, което също съдържа цена
        let childHas = false;
        for (const c of el.children) { if (PR.test(c.innerText || '')) { childHas = true; break; } }
        if (!childHas) cands.push(el);
      }
      const priceEls = cands;
      for (const pe of priceEls) {
        const pm = (pe.innerText || '').match(PR);
        if (!pm) continue;
        // качи се до „картата" (контейнер с разумен размер, съдържащ снимка)
        let card = pe;
        for (let d = 0; d < 5 && card.parentElement; d++) { card = card.parentElement; if (card.querySelector && card.querySelector('img') && (card.innerText || '').length > 8) break; }
        const full = (card.innerText || '').replace(/\s+/g, ' ').trim();
        const name = full.replace(/[¥￥]\s?[\d.,]+/g, '').replace(/已拼\S*|拼单\S*|券\S*/g, '').trim().slice(0, 120);
        if (!name || name.length < 4) continue;
        const id = findId(card);
        const salesM = full.match(/已拼\s?[\d.]+\s?[万件]*|[\d.]+\s?[万]?\s?人(拼|团|购)/);
        pushItem({
          id, name,
          priceRaw: parseFloat(pm[1].replace(/,/g, '')),
          priceField: pm[1], sales: salesM ? salesM[0] : '',
          url: id ? ('https://mobile.yangkeduo.com/goods.html?goods_id=' + id) : '',
          img: (card.querySelector && card.querySelector('img') ? card.querySelector('img').src : ''),
          src: 'card',
        });
      }
    } catch (_) {}
    return out;
  });
}

async function scrollToLoad(page, times) {
  for (let i = 0; i < times; i++) {
    try {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    } catch (_) {}
    await page.waitForTimeout(1200);
  }
}

function priceYuan(it, fen) {
  if (it.priceRaw == null) return null;
  let y = it.priceRaw;
  // Pinduoduo често държи цената във ФЕН (стотинки). --fen форсира; иначе евристика за много големи числа.
  if (fen) y = y / 100;
  else if (y > 100000) y = y / 100;
  return y;
}

function buildUrl(key) {
  return (cfg.domain || 'https://mobile.yangkeduo.com') + '/search_result.html?search_key=' + encodeURIComponent(key) + '&search_type=goods';
}

// ───────────────────────────── команди ─────────────────────────────
async function cmdSearch() {
  const store = load(SEARCHES, { searches: [] });
  let crit;
  const named = arg('--name');
  if (named) {
    crit = (store.searches || []).find((s) => s.name === named);
    if (!crit) { console.log('Няма запазено търсене „' + named + '". Налични: ' + (store.searches || []).map((s) => s.name).join(', ')); process.exit(1); }
  } else {
    crit = {
      key: arg('--key'),
      zh: has('--zh'),
      exclude: (arg('--exclude') || '').split(',').map((s) => s.trim()).filter(Boolean),
      min: arg('--min') != null ? parseFloat(arg('--min')) : null,
      max: arg('--max') != null ? parseFloat(arg('--max')) : null,
      fen: has('--fen'),
      pages: parseInt(arg('--pages', '4'), 10) || 4,
      limit: parseInt(arg('--limit', '40'), 10) || 40,
      rate: arg('--rate') != null ? parseFloat(arg('--rate')) : (cfg.cny_to_bgn || null),
      raw: has('--raw'),
    };
    if (!crit.key) { console.log('Липсва критерий. Подай:  search --key "playstation 5 pro"  [--exclude "..,.." --min N --max N]'); process.exit(1); }
    if (arg('--save')) {
      crit.name = arg('--save');
      store.searches = (store.searches || []).filter((s) => s.name !== crit.name);
      store.searches.push(crit); save(SEARCHES, store);
      console.log('✓ Запазих търсене „' + crit.name + '".');
    }
  }

  // критерий → (по избор) китайски
  let key = crit.key;
  if (crit.zh) {
    const zh = await translate(key, 'en|zh-CN');
    if (zh && zh !== key) { console.log('Критерий преведен на китайски: „' + key + '" → „' + zh + '"'); key = zh; }
  }

  const browser = await connect();
  if (arg('--cookies')) await importCookies(browser, arg('--cookies'));
  const page = await getPage(browser);
  const url = buildUrl(key);
  console.log('→ Търся: ' + url);
  try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); } catch (_) {}
  await page.waitForTimeout(2500);

  // анти-бот / логин?
  const body = (await page.evaluate(() => document.body ? document.body.innerText.slice(0, 400) : '').catch(() => '')) || '';
  if (/登录|login|验证|滑块|安全验证|人机/.test(body) && body.length < 300) {
    console.log('⏸ Pinduoduo иска ЛОГИН или проверка „човек ли си". Влез/премини я в отворения браузър и пусни пак.');
  }

  await harvest(page, crit, key);
  await browser.close().catch(() => {});
}

// Споделена обработка: скрол → извличане → ценови филтър → превод → изключващи думи → сортиране → отчет.
// Ползва се и от „search" (след навигация), и от „extract" (върху текущия, отворен от теб таб).
async function harvest(page, crit, usedKey) {
  await scrollToLoad(page, crit.pages);
  let items = await extractGoods(page);
  console.log('ℹ Намерени сурови записа: ' + items.length);

  // 1) ценови филтър (числено, върху юани)
  let kept = items.filter((it) => {
    const y = priceYuan(it, crit.fen);
    if (crit.min != null && (y == null || y < crit.min)) return false;
    if (crit.max != null && (y == null || y > crit.max)) return false;
    return true;
  });
  const uniq = []; const s = new Set();
  for (const it of kept) { const k = (it.id || '') + '|' + it.name; if (!s.has(k)) { s.add(k); uniq.push(it); } }
  kept = uniq.slice(0, Math.max(crit.limit, 1));

  // 2) превод на оцелелите
  if (!crit.raw) {
    for (const it of kept) { it.bg = await translate(it.name, cfg.langpair); }
    if (TRANS_DISABLED) console.log('⚠ Безплатният превод за днес е изчерпан (MyMemory) — показвам каквото успях; пробвай пак по-късно или с --raw.');
  }

  // 3) изключващи думи (в КИТАЙСКИЯ или в ПРЕВОДА)
  if (crit.exclude && crit.exclude.length) {
    const ex = crit.exclude.map((w) => w.toLowerCase());
    kept = kept.filter((it) => {
      const hay = ((it.name || '') + ' ' + (it.bg || '') + ' ' + (it.priceField || '')).toLowerCase();
      return !ex.some((w) => hay.includes(w));
    });
  }

  kept.sort((a, b) => { const ya = priceYuan(a, crit.fen), yb = priceYuan(b, crit.fen); if (ya == null) return 1; if (yb == null) return -1; return ya - yb; });

  const rows = kept.map((it, i) => {
    const y = priceYuan(it, crit.fen);
    return {
      n: i + 1, bg: crit.raw ? '' : (it.bg || ''), zh: it.name,
      price_cny: y, price_text: it.priceField || '',
      price_bgn: (y != null && crit.rate) ? +(y * crit.rate).toFixed(2) : null,
      sales: it.sales || '', url: it.url || '',
    };
  });

  console.log('\n══════ РЕЗУЛТАТИ (' + rows.length + ') ══════');
  if (!rows.length) console.log('Нищо не остана. Ако страницата показва стоки, увеличи --pages; ако пренасочва към вход — виж режим „extract" (ти отваряш резултатите, ботът ги чете).');
  for (const r of rows) {
    const price = r.price_cny != null ? ('¥' + r.price_cny + (r.price_bgn != null ? ' (~' + r.price_bgn + ' лв)' : '')) : (r.price_text ? ('¥' + r.price_text) : 'цена: n/a');
    console.log('\n[' + r.n + '] ' + (r.bg || r.zh));
    if (r.bg) console.log('    CN: ' + r.zh);
    console.log('    ' + price + (r.sales ? ('  ·  ' + r.sales) : ''));
    if (r.url) console.log('    ' + r.url);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const base = 'pdd-' + (crit.name || crit.key || 'current').replace(/[^\w一-龥-]+/g, '_').slice(0, 40) + '-' + stamp;
  const meta = { when: new Date().toISOString(), key: crit.key || '', used_key: usedKey || '', filters: { exclude: crit.exclude, min: crit.min, max: crit.max, fen: crit.fen }, count: rows.length };
  save(path.join(REPORTS, base + '.json'), { meta, rows });
  save(LASTRUN, { meta, rows });
  let md = '# Pinduoduo — „' + (crit.key || usedKey || '') + '"  (' + rows.length + ' резултата)\n\n';
  md += '- кога: ' + meta.when + '\n- търсено: ' + (usedKey || crit.key || '') + '\n';
  md += '- филтри: ' + JSON.stringify(meta.filters) + '\n\n';
  for (const r of rows) {
    const price = r.price_cny != null ? ('¥' + r.price_cny + (r.price_bgn != null ? ' (~' + r.price_bgn + ' лв)' : '')) : (r.price_text || 'n/a');
    md += '### ' + r.n + '. ' + (r.bg || r.zh) + '\n';
    if (r.bg) md += '*CN:* ' + r.zh + '\n';
    md += '**Цена:** ' + price + (r.sales ? ('  ·  ' + r.sales) : '') + '\n' + (r.url ? (r.url + '\n') : '') + '\n';
  }
  fs.writeFileSync(path.join(REPORTS, base + '.md'), md);
  console.log('\n✓ Отчет: private/pinduoduo-bot/reports/' + base + '.md  (и .json)');
  if (has('--json')) console.log('\n' + JSON.stringify(rows, null, 1));
}

// extract — чете ТЕКУЩИЯ отворен таб (ти си направил търсенето като човек) и го обработва.
async function cmdExtract() {
  const crit = {
    exclude: (arg('--exclude') || '').split(',').map((s) => s.trim()).filter(Boolean),
    min: arg('--min') != null ? parseFloat(arg('--min')) : null,
    max: arg('--max') != null ? parseFloat(arg('--max')) : null,
    fen: has('--fen'),
    pages: parseInt(arg('--pages', '4'), 10) || 4,
    limit: parseInt(arg('--limit', '40'), 10) || 40,
    rate: arg('--rate') != null ? parseFloat(arg('--rate')) : (cfg.cny_to_bgn || null),
    raw: has('--raw'),
    key: arg('--key') || '',
  };
  const browser = await connect();
  if (arg('--cookies')) await importCookies(browser, arg('--cookies'));
  const pages = allPages(browser);
  const page = pages.find((p) => /yangkeduo\.com\/search|yangkeduo\.com\/goods|search_result/.test(p.url()))
    || pages.find((p) => /yangkeduo|pinduoduo/.test(p.url()));
  if (!page) { console.log('✗ Няма отворен Pinduoduo таб с резултати. Отвори yangkeduo.com, направи търсенето РЪЧНО, остави таба отворен и пусни пак „extract".'); await browser.close().catch(() => {}); return; }
  console.log('→ Чета текущия таб: ' + page.url());
  await harvest(page, crit, crit.key || page.url());
  await browser.close().catch(() => {});
}

async function cmdSaved() {
  const store = load(SEARCHES, { searches: [] });
  if (!(store.searches || []).length) { console.log('Няма запазени търсения. Запази с:  search --key "..." --save "име"'); return; }
  console.log('Запазени търсения:');
  for (const s of store.searches) {
    console.log('  · ' + s.name + '  — key:"' + s.key + '"' + (s.exclude && s.exclude.length ? ' excl:[' + s.exclude.join(',') + ']' : '') +
      (s.min != null ? ' min:' + s.min : '') + (s.max != null ? ' max:' + s.max : ''));
  }
}

async function cmdOpen() {
  const n = parseInt(arg('--n', '1'), 10) || 1;
  const last = load(LASTRUN, null);
  if (!last || !last.rows || !last.rows[n - 1]) { console.log('Няма резултат №' + n + ' в последния отчет. Пусни първо „search".'); return; }
  const r = last.rows[n - 1];
  if (!r.url) { console.log('Този резултат няма линк.'); return; }
  const browser = await connect();
  const page = await getPage(browser);
  await page.goto(r.url, { waitUntil: 'domcontentloaded' }).catch(() => {});
  console.log('✓ Отворих №' + n + ': ' + (r.bg || r.zh) + '\n  ' + r.url);
  await browser.close().catch(() => {});
}

// ── Внасяне на бисквитки (от Firefox) → в твоя Chrome-профил, за да ползваме сесията ти ──
// Формати: масив от Cookie-Editor export, или {cookies:[...]}, или Playwright формат. Полетата се мапват.
function toPwCookies(raw) {
  let arr = raw;
  if (raw && !Array.isArray(raw) && Array.isArray(raw.cookies)) arr = raw.cookies;
  if (!Array.isArray(arr)) throw new Error('Файлът не е масив с бисквитки.');
  const SS = { no_restriction: 'None', unspecified: undefined, lax: 'Lax', strict: 'Strict', none: 'None' };
  const out = [];
  for (const c of arr) {
    if (!c || !c.name || c.value == null) continue;
    let domain = c.domain || c.host || '';
    if (!domain && c.url) { try { domain = new URL(c.url).hostname; } catch (_) {} }
    if (!domain) continue;
    const ss = typeof c.sameSite === 'string' ? (SS[c.sameSite.toLowerCase()] !== undefined ? SS[c.sameSite.toLowerCase()] : (['None', 'Lax', 'Strict'].includes(c.sameSite) ? c.sameSite : undefined)) : undefined;
    const cookie = {
      name: String(c.name), value: String(c.value),
      domain, path: c.path || '/',
      secure: c.secure != null ? !!c.secure : (ss === 'None'),
      httpOnly: !!c.httpOnly,
    };
    if (ss) cookie.sameSite = ss;
    const exp = c.expirationDate || c.expires || c.expiry;
    if (exp && exp > 0 && !c.session) cookie.expires = Math.floor(exp);
    out.push(cookie);
  }
  return out;
}

async function importCookies(browser, file) {
  const raw = load(file, null);
  if (!raw) { console.log('✗ Не прочетох файла с бисквитки: ' + file); return 0; }
  const cookies = toPwCookies(raw);
  const pdd = cookies.filter((c) => /yangkeduo|pinduoduo/.test(c.domain));
  const use = pdd.length ? pdd : cookies; // ако няма явно pinduoduo домейн — пробвай всички
  const ctx = browser.contexts()[0];
  if (!ctx) { console.log('✗ Няма контекст в браузъра.'); return 0; }
  let ok = 0;
  for (const c of use) { try { await ctx.addCookies([c]); ok++; } catch (_) {} }
  console.log('✓ Внесох ' + ok + '/' + use.length + ' бисквитки' + (pdd.length ? ' (само pinduoduo/yangkeduo)' : '') + ' в профила на Chrome.');
  return ok;
}

async function cmdCookies() {
  const file = arg('--import') || arg('--file');
  if (!file) { console.log('Подай файл:  cookies --import <export.json>   (export от Firefox разширение Cookie-Editor за yangkeduo.com)'); return; }
  const browser = await connect();
  await importCookies(browser, file);
  // провери дали логинът хваща
  const page = await getPage(browser);
  await page.goto('https://mobile.yangkeduo.com/personal.html', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const u = page.url();
  console.log(/login\.html/.test(u) ? '⚠ Още пренасочва към вход — бисквитките може да са непълни (трябват и HttpOnly) или изтекли.' : ('✓ Изглежда логнат (страница: ' + u + ').'));
  await browser.close().catch(() => {});
}

function help() {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 40).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}

(async () => {
  const cmd = process.argv[2];
  try {
    if (cmd === 'search') await cmdSearch();
    else if (cmd === 'extract') await cmdExtract();
    else if (cmd === 'saved') await cmdSaved();
    else if (cmd === 'open') await cmdOpen();
    else if (cmd === 'cookies') await cmdCookies();
    else help();
  } catch (e) {
    console.log('✗ Грешка: ' + (e && e.message ? e.message : e));
    process.exit(1);
  }
})();
