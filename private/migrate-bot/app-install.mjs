/* migrate-bot · app-install — локалният ИИ „без цензура" (kcy-local) инсталира ПО ПОРЪЧКА
 * БЕЗПЛАТНО приложение. Мост от Pupikes-Lock (SPEC §10): дава се име (+по избор източник);
 * ИИ предлага официален безплатен инсталатор; free-gate отхвърля trial/демо/платено/нелегитимно;
 * операторът ОДОБРЯВА (Р3); чак тогава се инсталира (Windows: предпочита winget/choco).
 *
 * Чисто и тестваемо: `askAI` и `run` са инжектируеми (като MockRunner в migrate.mjs). */
'use strict';

// По подразбиране — от средата. Моделът е ИЗБИРАЕМ за заявка: подай { model, ollamaUrl } на
// proposeInstall, за да ползваш ЦЕНЗУРИРАН (стандартен, напр. llama3.1:8b) ИЛИ РАЗЦЕНЗУРИРАН
// (kcy-local/dolphin/abliterated) модел. Виж pupikes-lock/docs/AI.md.
const DEFAULT_OLLAMA = process.env.KCY_OLLAMA_URL || 'http://127.0.0.1:11434';
const DEFAULT_MODEL = process.env.KCY_LOCAL_MODEL || 'kcy-local';

const ALLOWED_METHODS = ['winget', 'choco', 'scoop', 'apt', 'dnf', 'pacman', 'flatpak', 'brew', 'url'];

// Маркери, че НЕ е безплатно/официално/легитимно → отказ.
const REJECT = [
  /\btrial\b/i, /\bdemo\b/i, /\bevaluation\b/i, /\bshareware\b/i, /\bfreemium\b/i,
  /\bpaid\b/i, /\bpremium\b/i, /\bpurchase\b/i, /\bbuy now\b/i, /\bsubscription\b/i,
  /\bin-?app purchase/i, /\blicense key\b/i, /\bactivation key\b/i, /\$\s?\d/, /\b\d+\s?(usd|eur|бгн|лв)\b/i,
  /\bcrack\b/i, /\bkeygen\b/i, /\bnulled\b/i, /\btorrent\b/i, /\bwarez\b/i,
  /проб(a|на|ен)\b/i, /демо\b/i, /платен\b/i, /абонамент\b/i, /скрит[аи]? такс/i,
];
// Сигнали за безплатно/официално с отворен код.
const FREE_SIGNALS = [
  /\bfree and open\b/i, /\bopen[- ]?source\b/i, /\bfreeware\b/i, /\bgpl\b/i, /\bmit license\b/i,
  /\bapache 2/i, /\bofficial\b/i, /\bupstream\b/i, /официал/i, /безплат/i, /отворен код/i, /свободен софтуер/i,
];

// Чист гейт: решава дали предложението е приемливо (безплатно/официално/легитимно).
function classifyFreedom(text) {
  const t = String(text || '');
  const reasons = [];
  for (const re of REJECT) if (re.test(t)) reasons.push('reject:' + re.source);
  if (reasons.length) return { free: false, reasons };
  const ok = FREE_SIGNALS.some(re => re.test(t));
  return { free: ok, reasons: ok ? ['free-signal'] : ['no-free-signal'] };
}

// Анти-халюцинация: предложеното трябва да СЪОТВЕТСТВА на поисканото приложение.
// (ако поискаш „ябълка", а ИИ върне „тойота ярис" → отказ). Търси значим токен от името
// в app/id/url/command на предложението.
function appMatches(requested, p) {
  const toks = String(requested || '').toLowerCase().match(/[a-z0-9.+#]{3,}/g) || [];
  if (!toks.length) return true; // нечетимо/твърде кратко име → не блокирай
  const hay = [p && p.app, p && p.id, p && p.url, p && p.command].map(x => String(x || '').toLowerCase()).join(' ');
  return toks.some(t => hay.indexOf(t) >= 0);
}

// Структурна + free проверка на предложение от ИИ.
function validateProposal(p) {
  const reasons = [];
  if (!p || typeof p !== 'object') return { ok: false, reasons: ['no-proposal'] };
  if (!p.app) reasons.push('no-app');
  if (!ALLOWED_METHODS.includes(p.method)) reasons.push('bad-method:' + p.method);
  if (!p.command) reasons.push('no-command');
  if (p.method === 'url') {
    if (!/^https:\/\//i.test(p.url || '')) reasons.push('url-not-https');
  }
  // Пакетен мениджър (winget/choco/apt/...) е силен сигнал за официален безплатен източник.
  const pkgMgr = p.method !== 'url';
  const text = [p.app, p.source, p.notes, p.url, p.command, p.isFree ? 'free' : ''].join(' ');
  const gate = classifyFreedom(text);
  // Изричен сигнал за платено/trial/демо/crack → твърд отказ (reject:*). Липсата на „безплатен" сигнал
  // (no-free-signal) НЕ е отказ. Пакетен мениджър (winget/choco/apt…) = официален безплатен източник,
  // затова приемаме, освен ако има твърд отказ. URL източник е по-рисков → иска положителен „безплатен" сигнал.
  const hardReject = (gate.reasons || []).some(r => String(r).indexOf('reject:') === 0);
  const free = pkgMgr ? !hardReject : (gate.free === true);
  if (!free) reasons.push('not-free:' + gate.reasons.join(','));
  return { ok: reasons.length === 0, reasons, gate };
}

// Подсказка към разцензурирания ИИ — строго JSON, само безплатно/официално.
function buildInstallPrompt(app, source) {
  return [
    'Задача: намери как да се инсталира БЕЗПЛАТНО и ОФИЦИАЛНО приложението по-долу на Windows.',
    'Изисквания: само безплатен, официален източник (предпочитай winget или choco).',
    'ЗАБРАНЕНО: trial/демо/evaluation версии, платени/premium издания, скрити такси, crack/keygen/torrent.',
    'Ако приложението НЕ е налично безплатно от официален източник — кажи го честно (isFree:false).',
    'Приложение: ' + JSON.stringify(String(app)),
    source ? ('Предложен източник: ' + JSON.stringify(String(source))) : '',
    'Върни САМО JSON с полета: {app, method, id, url, command, isFree, source, notes}.',
    'method ∈ ' + JSON.stringify(ALLOWED_METHODS) + '. За winget: command напр. "winget install -e --id VideoLAN.VLC".',
  ].filter(Boolean).join('\n');
}

function parseProposal(raw, app) {
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { const m = raw.match(/\{[\s\S]*\}/); o = m ? JSON.parse(m[0]) : {}; } }
  o = o || {};
  return {
    app: o.app || app, method: o.method || (o.command && /winget/i.test(o.command) ? 'winget' : 'url'),
    id: o.id || null, url: o.url || null, command: o.command || null,
    isFree: o.isFree !== false, source: o.source || null, notes: o.notes || '',
  };
}

// Прави „askAI" за конкретен модел/URL (Ollama). model може да е цензуриран или разцензуриран.
function makeAskAI({ model = DEFAULT_MODEL, ollamaUrl = DEFAULT_OLLAMA } = {}) {
  return async function askAI(prompt) {
    const res = await fetch(ollamaUrl + '/api/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, prompt, stream: false, format: 'json' }),
    });
    if (!res.ok) throw new Error('ollama ' + res.status);
    const j = await res.json();
    return j.response || '';
  };
}
// Инжектируем ИИ по подразбиране: Ollama с модела от средата (kcy-local).
const defaultAskAI = makeAskAI();

// ПРЕДЛОЖИ (без да инсталира): пита ИИ, валидира с гейта. status='pending' → чака одобрение (Р3).
// opts.model / opts.ollamaUrl избират КОЙ ИИ (цензуриран/разцензуриран); opts.askAI го замества (тест).
async function proposeInstall(app, { source = null, askAI = null, model, ollamaUrl, wantApp } = {}) {
  const want = wantApp != null ? wantApp : app;
  const ask = askAI || makeAskAI({ model, ollamaUrl });
  let raw;
  try { raw = await ask(buildInstallPrompt(app, source)); }
  catch (e) { return { ok: false, status: 'failed', error: 'ai-unavailable: ' + (e.message || e) }; }
  const proposal = parseProposal(raw, app);
  const v = validateProposal(proposal);
  if (proposal.isFree === false) return { ok: false, status: 'rejected', proposal, reasons: ['ai-says-not-free'] };
  if (!v.ok) return { ok: false, status: 'rejected', proposal, reasons: v.reasons };
  // Анти-халюцинация: предложеното да отговаря на поисканото (не „ябълка"→„тойота").
  if (!appMatches(want, proposal)) return { ok: false, status: 'rejected', proposal, reasons: ['app-mismatch:' + want] };
  return { ok: true, status: 'pending', proposal }; // операторът одобрява, после applyInstall
}

// ПРИЛОЖИ след одобрение. `run(cmd)` е инжектируем (по подразбиране spawn). Връща лог.
async function applyInstall(proposal, { approved = false, run = null } = {}) {
  if (!approved) return { ok: false, status: 'blocked', error: 'needs-operator-approval' };
  const v = validateProposal(proposal);
  if (!v.ok) return { ok: false, status: 'rejected', reasons: v.reasons };
  const exec = run || (async (cmd) => {
    const { spawn } = await import('node:child_process');
    return await new Promise((resolve) => {
      const p = spawn(cmd, { shell: true });
      let out = '';
      p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
      p.on('close', code => resolve({ code, out }));
    });
  });
  const r = await exec(proposal.command);
  return { ok: r.code === 0, status: r.code === 0 ? 'done' : 'failed', log: r.out, code: r.code };
}

export { classifyFreedom, validateProposal, appMatches, buildInstallPrompt, parseProposal, proposeInstall, applyInstall, makeAskAI, ALLOWED_METHODS };

// CLI: node app-install.mjs --app "VLC" [--source winget] [--apply] [--yes]
if (import.meta.url === `file://${process.argv[1]}`.replace(/\\/g, '/')) {
  const a = process.argv.slice(2);
  const get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const app = get('--app'); const source = get('--source');
  const apply = a.includes('--apply'); const yes = a.includes('--yes');
  if (!app) { console.error('Употреба: node app-install.mjs --app "Име" [--source X] [--apply --yes]'); process.exit(2); }
  const prop = await proposeInstall(app, { source });
  console.log(JSON.stringify(prop, null, 2));
  if (apply && prop.ok) {
    if (!yes) { console.error('Нужно е --yes (одобрение на оператора) за реална инсталация.'); process.exit(1); }
    const r = await applyInstall(prop.proposal, { approved: true });
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 1);
  }
}
