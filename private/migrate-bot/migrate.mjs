#!/usr/bin/env node
/* migrate-bot · orchestrator (ИЗТОЧНИК / старата машина).
 *
 * Поток (по идея на потребителя):
 *   1) croc установява връзка между двата компютъра и прехвърля малкия "kit" (bootstrap+probe+plan).
 *   2) croc прехвърля бързо необходимия сорс-код (без node_modules/тайни/тежки артефакти; с .git).
 *   3) На целта bootstrap преценя РЕСУРСИТЕ и решава какво да инсталира (Node/git/Ollama/модел/Claude Code).
 *   4) Пълна инсталация до край + проверка. Акаунтът НЕ се клонира — въвежда се от човека на целта.
 *
 * Абстракция Runner (real|mock) → цялата логика е тестваема офлайн, без втора машина.
 *
 * CLI:
 *   node migrate.mjs                      # интерактивно/печата runbook (real, dry-run по подразбиране)
 *   node migrate.mjs --go                 # real, изпълнява (croc send и т.н.)
 *   node migrate.mjs --bundle [--out DIR] # прави офлайн пакет (USB), без мрежа
 *   node migrate.mjs --target-probe f.json# ползва готов probe от целта за по-точен план
 *   node migrate.mjs --with-secrets        # пренасяй .env/ключове (само твоя машина!)
 */
import { computePlan, renderPlan, expandExcludes } from './plan.mjs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_EXCLUDES_PROBE = { // consercative probe when целта не е сканирана още
  os: 'linux', arch: 'x86_64', cpu_cores: 4, ram_gb: 8, disk_free_gb: 50,
  gpu: 'none', vram_gb: 0, has_node: false, has_git: false, has_npm: false,
  has_ollama: false, node_ver: '', online: true,
};

function strongCode() {
  // croc код-фраза: 3 думи-подобни сегмента + число → силен, но четим на глас
  const w = ['orbit', 'maple', 'delta', 'river', 'quartz', 'ember', 'lunar', 'cobalt', 'harbor', 'nimbus', 'vertex', 'cedar'];
  const pick = () => w[crypto.randomInt(w.length)];
  return `${pick()}-${pick()}-${pick()}-${crypto.randomInt(1000, 9999)}`;
}

/* ───────── Runner: истински (shell) ───────── */
export class RealRunner {
  constructor({ dryRun = true, log = console.log } = {}) { this.dryRun = dryRun; this.log = log; this._cp = null; }
  async _child() { if (!this._cp) this._cp = await import('node:child_process'); return this._cp; }
  async which(cmd) {
    const cp = await this._child();
    const probe = process.platform === 'win32' ? ['where', [cmd]] : ['command', ['-v', cmd]];
    try {
      const r = cp.spawnSync(probe[0], probe[1], { shell: true, encoding: 'utf8' });
      return r.status === 0 && (r.stdout || '').trim().length > 0;
    } catch { return false; }
  }
  async exec(cmd, args = [], { background = false } = {}) {
    const cp = await this._child();
    const line = `${cmd} ${args.join(' ')}`.trim();
    if (this.dryRun) { this.log(`   [dry-run] ${line}`); return { code: 0, dry: true }; }
    if (background) { cp.spawn(cmd, args, { shell: true, detached: true, stdio: 'ignore' }).unref(); return { code: 0, background: true }; }
    const r = cp.spawnSync(cmd, args, { shell: true, encoding: 'utf8', stdio: 'inherit' });
    return { code: r.status == null ? 1 : r.status };
  }
  async ensureCroc(online) {
    if (await this.which('croc')) return { ok: true, had: true };
    if (!online) return { ok: false, reason: 'croc липсва и няма интернет да го свали' };
    this.log('   • croc липсва — опит за инсталация…');
    if (process.platform === 'win32') await this.exec('winget', ['install', '-e', '--id', 'schollz.croc']);
    else if (await this.which('brew')) await this.exec('brew', ['install', 'croc']);
    else await this.exec('bash', ['-c', '"curl https://getcroc.schollz.com | bash"']);
    return { ok: await this.which('croc') || this.dryRun, installed: true };
  }
  async buildTarball(destPath, excludes, { includeGit = true } = {}) {
    const args = ['-czf', destPath, '-C', this.repoRoot || '.'];
    for (const e of expandExcludes(excludes)) args.push(`--exclude=${e}`);
    if (!includeGit) args.push('--exclude=.git');
    args.push('.');
    await this.exec('tar', args);
    return { path: destPath, sizeGb: null };
  }
  async crocSend(file, code) { await this.exec('croc', ['send', '--code', code, file], { background: true }); return { code, ok: true }; }
  async buildKit(dest) {
    // Малкият „kit": самата migrate-bot папка (probe/plan/bootstrap) — за първия croc трансфер.
    const parent = path.resolve(this.repoRoot || '.', 'private');
    await this.exec('tar', ['-czf', dest, '-C', parent, 'migrate-bot']);
    return { path: dest };
  }
}

/* ───────── Runner: макет (за тестове — без мрежа/втора машина) ───────── */
export class MockRunner {
  constructor(scenario = {}) {
    this.s = scenario; this.calls = []; this.logs = [];
    this.dryRun = true; this.repoRoot = '/repo';
  }
  log(...a) { this.logs.push(a.join(' ')); }
  async which(cmd) { return !(this.s.missing || []).includes(cmd); }
  async exec(cmd, args = []) { this.calls.push(`${cmd} ${args.join(' ')}`.trim()); return { code: (this.s.execFail || []).includes(cmd) ? 1 : 0 }; }
  async ensureCroc(online) {
    if (!(this.s.missing || []).includes('croc')) return { ok: true, had: true };
    if (!online) return { ok: false, reason: 'croc липсва и няма интернет' };
    if ((this.s.crocInstallFails)) return { ok: false, reason: 'croc инсталация се провали' };
    return { ok: true, installed: true };
  }
  async buildTarball(destPath, excludes) {
    this.calls.push(`tar ${destPath}`);
    const sz = this.s.sourceSizeGb != null ? this.s.sourceSizeGb : 1.5;
    if (this.s.diskFillDuringTar) return { path: destPath, sizeGb: sz, failed: 'диск се напълни по време на архивиране' };
    return { path: destPath, sizeGb: sz };
  }
  async crocSend(file, code) {
    this.calls.push(`croc send ${file}`);
    if ((this.s.crocSendFails || []).length) return { code, ok: false, reason: 'croc трансфер прекъсна' };
    return { code, ok: true };
  }
}

/* ───────── Симулация на целевата страна (bootstrap) — логиката, която .sh/.ps1 изпълняват ───────── */
export function simulateTargetBootstrap(plan, scenario = {}) {
  const res = { ok: false, installed: [], failed: [], skipped: [], notes: [], verified: false };
  if (plan.feasibility.impossible) { res.notes.push('bootstrap не стартира — планът е невъзможен'); return res; }
  const failSet = new Set(scenario.failInstall || []);
  const online = plan.source.online;
  for (const step of plan.install) {
    if (step.id === 'model' && !plan.feasibility.can_run_local_ai) { res.skipped.push(step.id); continue; }
    // офлайн: сваляния (node/git/ollama/model/claude-code/npm-ci от мрежата) се провалят, ако не са занесени
    const needsNet = ['node', 'git', 'ollama', 'model', 'claude-code'].includes(step.id);
    if (needsNet && !online && !(scenario.bundledDeps || []).includes(step.id)) { res.failed.push(step.id); res.notes.push(`${step.id}: офлайн, няма донесено`); continue; }
    if (failSet.has(step.id)) { res.failed.push(step.id); continue; }
    res.installed.push(step.id);
  }
  // Проверка: „ботът" (Claude Code) изисква Node + claude-code успешни
  const need = ['claude-code'];
  if (plan.install.some(s => s.id === 'node')) need.push('node');
  const haveNode = plan.source.has_node || res.installed.includes('node');
  res.verified = haveNode && res.installed.includes('claude-code') && !res.failed.includes('claude-code');
  res.ok = res.verified; // моделът е по избор — провал на модела не чупи „бота"
  if (res.failed.includes('model')) res.notes.push('локалният ИИ модел не се инсталира — Claude Code работи, локалният асистент липсва');
  return res;
}

/* ───────── Главна оркестрация (ИЗТОЧНИК) ───────── */
export async function runMigration(runner, cfg = {}) {
  const log = runner.log ? runner.log.bind(runner) : console.log;
  const result = { ok: false, mode: null, impossible: false, plan: null, codes: {}, steps: [], errors: [] };
  const online = cfg.online != null ? cfg.online : (cfg.probe ? cfg.probe.online : true);

  // 1) План (ако имаме probe от целта — точен; иначе консервативен, целта ще дорешава)
  const probe = cfg.probe || null;
  const plan = computePlan(probe || DEFAULT_EXCLUDES_PROBE, { withSecrets: cfg.withSecrets, offlineBundle: cfg.bundle || (probe ? !probe.online : false) });
  result.plan = plan;
  if (probe && plan.feasibility.impossible) {
    result.impossible = true;
    result.errors.push(...plan.feasibility.blockers);
    log('⛔ Прекратявам — на целта е напълно невъзможно (виж причините). Нищо не се праща.');
    return result;
  }

  // 2) Режим: bundle (без мрежа) или croc
  if (cfg.bundle) {
    result.mode = 'bundle';
    const tar = await runner.buildTarball(cfg.out ? path.join(cfg.out, 'source.tgz') : 'source.tgz', plan.transfer.exclude, { includeGit: plan.transfer.include_git });
    if (tar.failed) { result.errors.push(tar.failed); log('✗ ' + tar.failed); return result; }
    result.steps.push('пакет: source.tgz + migrate-bot скриптове + README');
    result.ok = true;
    log('✓ Офлайн пакет готов — копирай го на целта (USB) и пусни bootstrap там.');
    return result;
  }

  // croc режим
  result.mode = 'croc';
  const croc = await runner.ensureCroc(online);
  if (!croc.ok) {
    result.errors.push(croc.reason || 'croc недостъпен');
    log(`✗ ${croc.reason}. Падам към офлайн пакет (USB) — пусни с --bundle.`);
    result.fallback = 'bundle';
    return result;
  }

  const tar = await runner.buildTarball('source.tgz', plan.transfer.exclude, { includeGit: plan.transfer.include_git });
  if (tar.failed) { result.errors.push(tar.failed); log('✗ ' + tar.failed); return result; }
  result.steps.push('архив на сорса готов');

  // Phase A: kit (малък — установява връзката + носи bootstrap), Phase B: source
  const codeKit = strongCode(), codeSrc = strongCode();
  let kitPath = cfg.kitPath || 'migrate-kit.tgz';
  if (runner.buildKit) { const k = await runner.buildKit(kitPath); kitPath = k.path; result.steps.push('kit архив готов'); }
  const a = await runner.crocSend(kitPath, codeKit);
  const b = await runner.crocSend(tar.path, codeSrc);
  if (!a.ok || !b.ok) { result.errors.push((a.ok ? '' : 'kit; ') + (b.ok ? '' : 'source') + ' croc трансфер се провали'); log('✗ croc трансфер се провали'); return result; }
  result.codes = { kit: codeKit, source: codeSrc };
  result.steps.push('croc изпраща kit + source (чакат получаване на целта)');
  result.ok = true;
  return result;
}

export function runbook(result, { os = 'linux' } = {}) {
  if (!result.ok) return '(няма runbook — преносът не стартира)';
  if (result.mode === 'bundle') {
    return [
      'ОФЛАЙН ПРЕНОС (USB):',
      '  1) Копирай цялата изходна папка на целта.',
      '  2) Linux/macOS:  bash migrate-bot/bootstrap-linux.sh --from ./source.tgz',
      '     Windows:      powershell -ExecutionPolicy Bypass -File migrate-bot/bootstrap-windows.ps1 -From .\\source.tgz',
      '  3) Bootstrap сам проверява ресурсите и инсталира оптималното. Акаунта въвеждаш ти на място.',
    ].join('\n');
  }
  if (os === 'windows') {
    return [
      'НА ЦЕЛЕВИЯ КОМПЮТЪР (Windows) изпълни по ред:',
      '  1) Инсталирай croc:   winget install -e --id schollz.croc',
      `  2) Вземи kit:         croc ${result.codes.kit}`,
      '                        tar xzf migrate-kit.tgz',
      `  3) Вземи сорса:       croc ${result.codes.source}`,
      '  4) Пусни bootstrap:   powershell -ExecutionPolicy Bypass -File migrate-bot\\bootstrap-windows.ps1 -From .\\source.tgz',
      '  5) Bootstrap проверява ресурсите и инсталира Node/git/Ollama + оптимален локален модел + Claude Code, после проверява.',
      '  6) Влез в акаунта си САМ:  claude   (въвеждаш ключовете си на място).',
    ].join('\n');
  }
  return [
    'НА ЦЕЛЕВИЯ КОМПЮТЪР (Linux/macOS) изпълни по ред:',
    '  1) Инсталирай croc:   curl https://getcroc.schollz.com | bash   # или: brew install croc',
    `  2) Вземи kit:         croc ${result.codes.kit} && tar xzf migrate-kit.tgz`,
    `  3) Вземи сорса:       croc ${result.codes.source}`,
    '  4) Пусни bootstrap:   bash migrate-bot/bootstrap-linux.sh --from ./source.tgz',
    '  5) Bootstrap проверява ресурсите и инсталира Node/git/Ollama + оптимален локален модел + Claude Code, после проверява.',
    '  6) Влез в акаунта си САМ:  claude   (въвеждаш ключовете си на място).',
  ].join('\n');
}

/* ───────── CLI ───────── */
const isCli = (() => { try { return process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]); } catch { return false; } })();
if (isCli) {
  const argv = process.argv.slice(2);
  const flag = n => argv.includes(n);
  const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const fs = await import('node:fs');
  let probe = null;
  const tp = opt('--target-probe');
  if (tp && fs.existsSync(tp)) probe = JSON.parse(fs.readFileSync(tp, 'utf8').replace(/^﻿/, '').trim());
  const runner = new RealRunner({ dryRun: !flag('--go') });
  runner.repoRoot = path.resolve(fileURLToPath(import.meta.url), '../../..'); // repo root
  const cfg = { probe, bundle: flag('--bundle'), out: opt('--out') || '.', withSecrets: flag('--with-secrets') };
  if (probe) console.log(renderPlan(computePlan(probe, { withSecrets: cfg.withSecrets })) + '\n');
  const res = await runMigration(runner, cfg);
  console.log('');
  console.log(runbook(res, { os: probe ? probe.os : 'linux' }));
  process.exit(res.ok ? 0 : 1);
}
