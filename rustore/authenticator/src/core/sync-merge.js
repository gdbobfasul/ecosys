// Version: 1.0252
// sync-merge.js — сливане на два сейфа БЕЗ загуба (чиста логика, тества се с node).
// Правила: нищо не се трие и не се презаписва. Същият акаунт (сайт + потребител) остава ЕДИН, а всяка
// различна стойност (парола, имейл, бележка…) се добавя като следващо предложение: x.alts = { password: ['…'] }.
// Основната стойност на устройството остава първа. Повторно синхронизиране не променя нищо.

export const TABS = ['entries', 'collection', 'passwords', 'seeds', 'ssh', 'networks', 'tokens'];

const txt = (v) => String(v == null ? '' : v);
const low = (v) => txt(v).trim().toLowerCase();
const squeeze = (v) => txt(v).replace(/\s+/g, ' ').trim();

export function siteKey(p) {
  const u = low(p.url) || low(p.title);
  return u.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
}

// Кога два записа са „същият акаунт". При съмнение ключът е по-строг → остават два отделни записа (без загуба).
const KEY = {
  entries: (e) => txt(e.secret).toUpperCase().replace(/\s/g, '') + '|' + (e.type || 'totp'),
  collection: (c) => (c.content || c.image) ? 'q|' + (c.content || c.image) : 'l|' + low(c.appName || c.title) + '|' + low(c.login),
  passwords: (p) => siteKey(p) + '|' + low(p.login),
  seeds: (s) => low(s.wallet) + '|' + (squeeze(s.seedPhrase) || squeeze(s.privateKey) || low(s.publicAddress) || low(s.label) + '|' + low(s.account)),
  ssh: (s) => (low(s.host) || low(s.name)) + '|' + (txt(s.port).trim() || '22') + '|' + low(s.user),
  networks: (n) => (low(n.chainId) || low(n.name)) + '|' + low(n.rpcUrl).replace(/\/+$/, ''),
  tokens: (k) => low(k.network) + '|' + (low(k.contractAddress) || low(k.symbol || k.name))
};

// Полетата, при които различната стойност се пази като следващо предложение.
export const MULTI = {
  entries: ['issuer', 'account'],
  collection: ['title', 'appName', 'login', 'password', 'note'],
  passwords: ['title', 'url', 'login', 'password', 'email', 'keyword', 'note', 'qr', 'otherCode'],
  seeds: ['walletName', 'label', 'account', 'seedPhrase', 'passphrase', 'password', 'pin', 'privateKey', 'publicAddress', 'derivationPath', 'note'],
  ssh: ['name', 'user', 'password', 'privateKey', 'note'],
  networks: ['name', 'rpcUrl', 'currencySymbol', 'blockExplorer', 'note'],
  tokens: ['name', 'symbol', 'decimals', 'note']
};
const LOOSE = { title: 1, url: 1, login: 1, email: 1, issuer: 1, account: 1 };   // тук главни/малки букви не са разлика
const same = (f, a, b) => (LOOSE[f] ? low(a) === low(b) : txt(a) === txt(b));

// Всички стойности на едно поле: основната, после предложенията.
export function valuesOf(item, f) {
  const more = item && item.alts && Array.isArray(item.alts[f]) ? item.alts[f] : [];
  return [item && item[f], ...more].map(txt).filter((v) => v !== '');
}

// Само познатата форма на alts (текстове, без празни и повтарящи се).
export function cleanAlts(alts, item) {
  const out = {};
  if (!alts || typeof alts !== 'object') return undefined;
  for (const f of Object.keys(alts)) {
    if (f === '__proto__' || !Array.isArray(alts[f])) continue;
    const seen = [txt(item && item[f])];
    const list = [];
    for (const v of alts[f]) {
      if (typeof v !== 'string' || v === '' || seen.some((s) => same(f, s, v))) continue;
      seen.push(v); list.push(v.slice(0, 4000));
    }
    if (list.length) out[f] = list;
  }
  return Object.keys(out).length ? out : undefined;
}

function addValue(target, group, f, v) {
  if (v === '' || group.some((it) => valuesOf(it, f).some((x) => same(f, x, v)))) return false;
  if (txt(target[f]) === '') { target[f] = v; return true; }
  target.alts = target.alts || {};
  target.alts[f] = [...(target.alts[f] || []), v];
  return true;
}

let n = 0;
const newId = () => 's' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 7);

// Слива remote В local (променя local). Връща { added, updated }.
export function mergeVault(local, remote) {
  const res = { added: 0, updated: 0 };
  for (const tab of TABS) {
    const mine = Array.isArray(local[tab]) ? local[tab] : (local[tab] = []);
    const theirs = remote && Array.isArray(remote[tab]) ? remote[tab] : [];
    const byKey = new Map();
    const ids = new Set(mine.map((x) => x.id));
    for (const x of mine) { const k = KEY[tab](x); if (byKey.has(k)) byKey.get(k).push(x); else byKey.set(k, [x]); }
    for (const r of theirs) {
      if (!r || typeof r !== 'object' || r.sample) continue;
      const k = KEY[tab](r);
      const group = byKey.get(k);
      if (!group) {
        const c = JSON.parse(JSON.stringify(r));
        if (!c.id || ids.has(c.id)) c.id = newId();
        c.alts = cleanAlts(c.alts, c); if (!c.alts) delete c.alts;
        ids.add(c.id); mine.push(c); byKey.set(k, [c]); res.added++;
        continue;
      }
      const target = group.find((x) => !x.sample) || group[0];
      let changed = false;
      for (const f of MULTI[tab]) for (const v of valuesOf(r, f)) if (addValue(target, group, f, v)) changed = true;
      if (tab === 'seeds' && Array.isArray(r.addressPairs)) {
        target.addressPairs = target.addressPairs || [];
        for (const p of r.addressPairs) {
          if (!p || target.addressPairs.some((q) => low(q.address) === low(p.address) && low(q.label) === low(p.label))) continue;
          target.addressPairs.push({ label: txt(p.label), address: txt(p.address) }); changed = true;
        }
      }
      // Броячът на HOTP върви само напред — с по-малкия кодовете вече са невалидни.
      if (tab === 'entries' && target.type === 'hotp' && (r.counter || 0) > (target.counter || 0)) { target.counter = r.counter; changed = true; }
      if (changed) res.updated++;
    }
  }
  return res;
}

// Какво се изпраща: всичко без примерните записи.
export function exportVault(s) {
  const out = {};
  for (const tab of TABS) out[tab] = (s[tab] || []).filter((x) => x && !x.sample);
  if (Array.isArray(s.customWallets)) out.customWallets = s.customWallets;
  return out;
}
