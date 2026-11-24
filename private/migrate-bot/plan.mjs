#!/usr/bin/env node
/* migrate-bot · plan — чиста логика за решението (importable) + CLI.
 *
 * computePlan(probe, opts) решава:
 *   1) ОСЪЩЕСТВИМОСТ (feasibility/blockers) — вкл. „напълно невъзможно",
 *   2) какво да се ПРЕНЕСЕ и какво да се пропусне (excludes),
 *   3) какво да се ИНСТАЛИРА на целта,
 *   4) кой БЕЗПЛАТЕН ЛОКАЛЕН ИИ модел пасва на ресурсите (оразмерен по RAM/VRAM).
 *
 * CLI:
 *   node plan.mjs probe.json              # четим план (български)
 *   node plan.mjs probe.json --json       # пълен JSON
 *   node plan.mjs probe.json --tar-args   # аргументи за tar --exclude
 *   node plan.mjs probe.json --field local_ai.model
 *   node plan.mjs probe.json --emit plan.json
 *   опции: --with-secrets  --offline-bundle
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// ── Модели: qwen2.5-coder (безплатен, отворени тегла, силен за код), оразмерен по бюджета (GB) ──
export const TIERS = [
  { needs: 0.5, model: 'qwen2.5-coder:0.5b', ctx: 4096 },
  { needs: 1.2, model: 'qwen2.5-coder:1.5b', ctx: 4096 },
  { needs: 2.5, model: 'qwen2.5-coder:3b',   ctx: 8192 },
  { needs: 5,   model: 'qwen2.5-coder:7b',   ctx: 8192 },
  { needs: 9,   model: 'qwen2.5-coder:14b',  ctx: 16384 },
  { needs: 18,  model: 'qwen2.5-coder:32b',  ctx: 16384 },
];
const SUPPORTED_OS = ['linux', 'macos', 'windows'];

function num(v, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }

export function computePlan(probeIn, opts = {}) {
  const p = {
    os: 'linux', arch: 'unknown', cpu_cores: 1, ram_gb: 0, disk_free_gb: 0,
    gpu: 'none', vram_gb: 0, has_node: false, node_ver: '', has_git: false,
    has_npm: false, has_ollama: false, online: false, ...(probeIn || {}),
  };
  const withSecrets = !!opts.withSecrets;
  const sourceGB = num(opts.sourceSizeGb, 2);      // груба оценка на сорса+.git
  const nodeModulesGB = 2;

  const hasGpu = p.gpu && p.gpu !== 'none' && num(p.vram_gb) >= 4;
  const ramBudget = Math.max(0, Math.min(num(p.ram_gb) - 3, Math.floor(num(p.ram_gb) * 0.7)));
  const budget = hasGpu ? num(p.vram_gb) : ramBudget;  // GB, с които моделът реално разполага

  // ── Избор на локален модел ──
  let tier = null;
  for (const t of TIERS) if (budget >= t.needs) tier = t;
  const canRunLocalAI = !!tier;
  const altBig = budget >= 42 ? 'llama3.3:70b' : null;

  const warnings = [];
  const blockers = [];

  // ── Твърди блокери (напълно невъзможно) ──
  if (!SUPPORTED_OS.includes(p.os)) blockers.push(`Неподдържана ОС „${p.os}" (поддържам: ${SUPPORTED_OS.join('/')}).`);
  if (num(p.disk_free_gb) < sourceGB + 0.5) blockers.push(`Диск недостатъчен дори за сорса: ${p.disk_free_gb} GB свободни, трябват ≳${sourceGB + 1} GB.`);
  // Claude Code иска Node; офлайн + без Node + без интернет да го свали = невъзможна инсталация на „бота".
  if (!p.online && !p.has_node) blockers.push('Целта е офлайн и няма Node.js — не мога нито да сваля, нито да инсталирам Node (Claude Code не може да тръгне). Донеси Node офлайн или дай интернет.');

  // ── Меки предупреждения ──
  if (!canRunLocalAI) warnings.push(`Твърде малко памет (бюджет ~${budget} GB) — локален ИИ модел НЕ се инсталира. Останалото (сорс + Claude Code) минава; за ИИ ползвай по-голяма машина или облак.`);
  if (num(p.cpu_cores) <= 2 && !hasGpu && canRunLocalAI) warnings.push('Слаб CPU без GPU — локалният модел ще е бавен (но работещ). Избран е най-малкият разумен размер.');
  if (p.node_ver && parseInt(p.node_ver, 10) < 20) warnings.push(`Node ${p.node_ver} е стар — Claude Code иска 20+. Планирам ъпгрейд.`);

  // ── Какво да се пропусне при преноса ──
  const exclude = [
    'node_modules', '.gradle', 'android/.gradle', 'dist', 'dist-exe', 'dist-electron',
    'release', 'win-unpacked', 'data', 'uploads', '*.sqlite', '*.sqlite-journal',
    '*.apk', '*.aab', '*.log', '.DS_Store', 'Thumbs.db',
  ];
  const lowDisk = num(p.disk_free_gb) < 15;
  if (lowDisk) {
    exclude.push('*.mp4', '*.mov', '*.mkv', '*.zip', '*.rar', '*.7z');
    warnings.push(`Малко свободно място (${p.disk_free_gb} GB) — пропускам видеа/архиви/тежки асети.`);
  }

  // ── Тайни: по подразбиране НЕ се пренасят ──
  const secrets = ['.env', '*.pem', '*.key', 'id_ed25519', 'id_rsa', 'fcm-service-account.json',
    'google-services.json', 'wallet', 'telegram.json', '.deploy-targets', 'settings.local.json'];
  if (!withSecrets) {
    exclude.push(...secrets);
    warnings.push('Тайните (.env, SSH/подпис ключове, wallet, .deploy-targets) НЕ се пренасят. Копирай ги ръчно, или пусни с --with-secrets, ако целта е твоя по сигурен канал.');
  } else {
    warnings.push('--with-secrets: тайните СЕ пренасят — увери се, че каналът (croc е E2E криптиран) и машината са твои.');
  }

  // git ВИНАГИ се пренася (.git НЕ е в exclude).
  const includeGit = true;

  // ── Офлайн цел: носим node_modules предварително (иначе няма как да се инсталира) ──
  const offlineBundle = !!opts.offlineBundle || !p.online;
  if (offlineBundle) {
    const i = exclude.indexOf('node_modules'); if (i >= 0) exclude.splice(i, 1);
    warnings.push(`Офлайн режим — включвам node_modules в пакета${canRunLocalAI ? `; локалният модел дръпни на машина с интернет: "ollama pull ${tier.model}" и пренеси папка ~/.ollama` : ''}.`);
  }

  // ── Какво да се инсталира ──
  const install = [];
  if (!p.has_node) install.push({ id: 'node', label: 'Node.js LTS (20+)' });
  else if (p.node_ver && parseInt(p.node_ver, 10) < 20) install.push({ id: 'node', label: `Node.js LTS (ъпгрейд от ${p.node_ver})` });
  if (!p.has_git) install.push({ id: 'git', label: 'git' });
  install.push({ id: 'buildtools', label: 'build tools (за native npm модули)' });
  install.push({ id: 'npm-ci', label: 'npm ci (зависимости на проекта)' });
  install.push({ id: 'claude-code', label: 'Claude Code CLI (@anthropic-ai/claude-code)' });
  if (canRunLocalAI) {
    if (!p.has_ollama) install.push({ id: 'ollama', label: 'Ollama (локален ИИ двигател)' });
    install.push({ id: 'model', label: `локален модел ${tier.model}` + (altBig ? ` (+ по избор ${altBig})` : ''), model: tier.model, ctx: tier.ctx, alt: altBig });
  }

  const impossible = blockers.length > 0;

  // оценка нужно място (за информативно предупреждение)
  const diskNeeded = sourceGB + (p.online ? 0 : nodeModulesGB) + (canRunLocalAI ? tier.needs : 0) + 2;
  if (!impossible && num(p.disk_free_gb) < diskNeeded)
    warnings.push(`Мястото е на ръба: свободни ${p.disk_free_gb} GB, разчетени ~${diskNeeded} GB (сорс+зависимости+модел). Може да се наложи да пропуснеш модела.`);

  return {
    source: p,
    feasibility: { impossible, blockers, can_transfer: !impossible, can_run_local_ai: canRunLocalAI },
    transfer: { include_git: includeGit, with_secrets: withSecrets, offline_bundle: offlineBundle, exclude },
    install,
    local_ai: canRunLocalAI
      ? { engine: 'ollama', model: tier.model, num_ctx: tier.ctx, alt_high_quality: altBig, free: true, offline: true, rate_limited: false, budget_gb: budget, reason: `бюджет ~${budget} GB (${hasGpu ? ('GPU ' + p.gpu + ', ' + p.vram_gb + ' GB VRAM') : ('CPU, ' + p.ram_gb + ' GB RAM')})` }
      : { engine: 'none', reason: `недостатъчна памет (бюджет ~${budget} GB)` },
    warnings,
    estimates: { source_gb: sourceGB, disk_needed_gb: diskNeeded },
  };
}

export function renderPlan(plan) {
  const p = plan.source, L = [];
  L.push('──────────── ПЛАН ЗА ПРЕНОС (migrate-bot) ────────────');
  L.push(`Цел: ${p.os}/${p.arch} · ${p.cpu_cores} ядра · ${p.ram_gb} GB RAM · своб. диск ${p.disk_free_gb} GB`);
  L.push(`GPU: ${p.gpu} (${p.vram_gb} GB VRAM) · интернет на целта: ${p.online ? 'да' : 'НЕ'}`);
  L.push(`Налично: Node ${p.has_node ? (p.node_ver || 'да') : 'липсва'} · git ${p.has_git ? 'да' : 'липсва'} · ollama ${p.has_ollama ? 'да' : 'липсва'}`);
  if (plan.feasibility.impossible) {
    L.push('');
    L.push('⛔ НАПЪЛНО НЕВЪЗМОЖНО на тази машина:');
    plan.feasibility.blockers.forEach(b => L.push('    • ' + b));
    L.push('───────────────────────────────────────────────────────');
    return L.join('\n');
  }
  L.push('');
  L.push('➤ ИНСТАЛИРАЙ на целта:');
  plan.install.forEach(i => L.push('    • ' + i.label));
  L.push('');
  if (plan.feasibility.can_run_local_ai) {
    L.push('➤ ЛОКАЛЕН ИИ (безплатен, офлайн, без лимити, без цензурен слой от доставчик):');
    L.push(`    ${plan.local_ai.model}  ·  num_ctx ${plan.local_ai.num_ctx}  ·  ${plan.local_ai.reason}`);
    if (plan.local_ai.alt_high_quality) L.push(`    по-качествен вариант при желание: ${plan.local_ai.alt_high_quality}`);
  } else {
    L.push('➤ ЛОКАЛЕН ИИ: пропуснат — ' + plan.local_ai.reason);
  }
  L.push('');
  L.push('➤ ПРЕНАСЯ СЕ: целият сорс + .git история' + (plan.transfer.with_secrets ? ' + тайните' : ''));
  L.push('➤ ПРОПУСКА СЕ: ' + plan.transfer.exclude.join(', '));
  if (plan.warnings.length) { L.push(''); L.push('⚠ Внимание:'); plan.warnings.forEach(w => L.push('    • ' + w)); }
  L.push('───────────────────────────────────────────────────────');
  return L.join('\n');
}

// GNU tar хваща пълния път. За патърн БЕЗ наклонена черта (име/дотфайл/глоб) връщаме и
// top-level, и вложена форма ('*/NAME'), за да НЕ се изпусне напр. вложен .env (тайна!).
export function expandExcludes(list) {
  const out = [];
  for (const e of list) {
    if (e.includes('/')) out.push(e);
    else { out.push(e); out.push(`*/${e}`); }
  }
  return out;
}
export function tarArgs(plan) {
  return expandExcludes(plan.transfer.exclude).map(e => `--exclude='${e}'`).join(' ');
}

// ───────────────────────────── CLI ─────────────────────────────
const isCli = (() => { try { return process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]); } catch { return false; } })();
if (isCli) {
  const argv = process.argv.slice(2);
  const flag = n => argv.includes(n);
  const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const pathArg = argv.find(a => !a.startsWith('--') && fs.existsSync(a));
  let raw = '';
  if (pathArg) raw = fs.readFileSync(pathArg, 'utf8');
  else { try { raw = fs.readFileSync(0, 'utf8'); } catch { /* ignore */ } }
  let probe;
  try { probe = JSON.parse(raw.replace(/^﻿/, '').trim()); } // маха BOM (PowerShell pipe го добавя) + празнини
  catch (e) { console.error('Невалиден probe JSON: ' + e.message); process.exit(2); }
  const plan = computePlan(probe, { withSecrets: flag('--with-secrets'), offlineBundle: flag('--offline-bundle') });

  if (flag('--emit')) fs.writeFileSync(opt('--emit') || 'plan.json', JSON.stringify(plan));
  if (flag('--field')) {
    let v = plan; for (const k of (opt('--field') || '').split('.')) v = (v || {})[k];
    console.log(v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : v));
  } else if (flag('--json')) console.log(JSON.stringify(plan, null, 2));
  else if (flag('--tar-args')) console.log(tarArgs(plan));
  else console.log(renderPlan(plan));

  process.exit(plan.feasibility.impossible ? 1 : 0);
}
