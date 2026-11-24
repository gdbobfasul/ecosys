#!/usr/bin/env node
/* migrate-bot · selftest — десетки цикли в МАКЕТ режим (без мрежа, без втора машина).
 * Покрива: избор на модел по ресурси, excludes, офлайн, тайни, провали на инсталация,
 * прекъснат croc трансфер, пълнене на диска, и НАПЪЛНО НЕВЪЗМОЖНИ случаи.
 *
 *   node selftest.mjs            # пуска всичко; изход 0 = всичко зелено
 *   node selftest.mjs --cycles 5 # повтори матрицата N пъти (стабилност/детерминизъм)
 */
import { computePlan, TIERS } from './plan.mjs';
import { MockRunner, runMigration, simulateTargetBootstrap, runbook } from './migrate.mjs';

const argv = process.argv.slice(2);
const CYCLES = parseInt((argv[argv.indexOf('--cycles') + 1]) || '3', 10) || 3;

let pass = 0, fail = 0; const failures = [];
function check(name, cond, extra = '') { if (cond) pass++; else { fail++; failures.push(`${name} ${extra}`); } }

// Независим оракул за избрания модел (преизвеждаме логиката, не копираме обекта)
function expectedModel(p) {
  const hasGpu = p.gpu && p.gpu !== 'none' && (p.vram_gb || 0) >= 4;
  const ramBudget = Math.max(0, Math.min((p.ram_gb || 0) - 3, Math.floor((p.ram_gb || 0) * 0.7)));
  const budget = hasGpu ? p.vram_gb : ramBudget;
  let t = null; for (const tt of TIERS) if (budget >= tt.needs) t = tt;
  return t ? t.model : null;
}
const P = (o) => ({ os: 'linux', arch: 'x86_64', cpu_cores: 4, ram_gb: 8, disk_free_gb: 50, gpu: 'none', vram_gb: 0, has_node: true, node_ver: '22.0.0', has_git: true, has_npm: true, has_ollama: false, online: true, ...o });

// ───────── Профили на машини (десетки) ─────────
const profiles = [
  P({ name: 'tiny-2gb', ram_gb: 2 }),
  P({ name: 'tiny-3gb', ram_gb: 3 }),
  P({ name: 'low-4gb', ram_gb: 4 }),
  P({ name: 'mid-8gb', ram_gb: 8 }),
  P({ name: 'mid-16gb', ram_gb: 16 }),
  P({ name: 'big-32gb', ram_gb: 32 }),
  P({ name: 'huge-64gb', ram_gb: 64 }),
  P({ name: 'huge-128gb', ram_gb: 128 }),
  P({ name: 'gpu-6gb', gpu: 'GTX 1660', vram_gb: 6, ram_gb: 16 }),
  P({ name: 'gpu-8gb', gpu: 'RTX 3070', vram_gb: 8, ram_gb: 16 }),
  P({ name: 'gpu-12gb', gpu: 'RTX 3060', vram_gb: 12, ram_gb: 32 }),
  P({ name: 'gpu-24gb', gpu: 'RTX 3090', vram_gb: 24, ram_gb: 64 }),
  P({ name: 'gpu-48gb', gpu: '2x RTX 3090', vram_gb: 48, ram_gb: 128 }),
  P({ name: 'win-16gb', os: 'windows', arch: 'AMD64', ram_gb: 16 }),
  P({ name: 'mac-arm', os: 'macos', arch: 'arm64', gpu: 'Apple GPU (unified)', vram_gb: 16, ram_gb: 16 }),
  P({ name: 'fresh-no-node', has_node: false, has_npm: false, has_git: false, ram_gb: 16 }),
  P({ name: 'old-node', has_node: true, node_ver: '16.14.0', ram_gb: 16 }),
  P({ name: 'offline-hasnode', online: false, has_node: true, has_ollama: true, ram_gb: 16 }),
  P({ name: 'lowdisk-10gb', disk_free_gb: 10, ram_gb: 16 }),
  // ── НЕВЪЗМОЖНИ ──
  P({ name: 'IMP-disk-1gb', disk_free_gb: 1, ram_gb: 16 }),
  P({ name: 'IMP-offline-nonode', online: false, has_node: false, ram_gb: 16 }),
  P({ name: 'IMP-bados', os: 'freebsd', ram_gb: 16 }),
];

function runProfileAsserts(p) {
  const plan = computePlan(p, {});
  const imp = /^IMP-/.test(p.name);
  check(`${p.name}:impossible-flag`, plan.feasibility.impossible === imp, `(got ${plan.feasibility.impossible})`);
  if (imp) {
    check(`${p.name}:blockers>0`, plan.feasibility.blockers.length > 0);
    // Няма изпращане при невъзможност
    return;
  }
  // модел
  const em = expectedModel(p);
  check(`${p.name}:model`, (plan.local_ai.model || null) === em, `(got ${plan.local_ai.model}, exp ${em})`);
  check(`${p.name}:can_run_ai`, plan.feasibility.can_run_local_ai === (em !== null));
  // excludes: тайните винаги вътре (без --with-secrets); node_modules вътре само ако онлайн
  check(`${p.name}:secret-env`, plan.transfer.exclude.includes('.env'));
  const hasNM = plan.transfer.exclude.includes('node_modules');
  check(`${p.name}:node_modules-rule`, hasNM === !!p.online, `(online=${p.online}, excl=${hasNM})`);
  // git винаги се пренася
  check(`${p.name}:git-kept`, !plan.transfer.exclude.includes('.git'));
}

async function runMigrationAsserts(p) {
  const imp = /^IMP-/.test(p.name);
  // croc режим, без инжектирани провали
  const r = await runMigration(new MockRunner({ sourceSizeGb: 1.2 }), { probe: p });
  if (imp) {
    check(`${p.name}:mig-impossible`, r.impossible === true && r.ok === false);
    check(`${p.name}:mig-nosend`, (r.codes.source == null));
    return;
  }
  check(`${p.name}:mig-ok`, r.ok === true && r.mode === 'croc', `(ok=${r.ok}, mode=${r.mode}, err=${r.errors.join('|')})`);
  check(`${p.name}:mig-codes`, !!r.codes.kit && !!r.codes.source);
  // runbook не хвърля и връща текст
  const rb = runbook(r, { os: p.os }); check(`${p.name}:runbook`, typeof rb === 'string' && rb.length > 20);
  // bootstrap на целта — „ботът" трябва да мине (моделът е по избор).
  // Офлайн цел работи само ако зависимостите са донесени (plan предупреждава за това) → симулираме го.
  const bundledDeps = p.online ? [] : ['node', 'git', 'ollama', 'claude-code', 'model'];
  const bs = simulateTargetBootstrap(r.plan, { bundledDeps });
  const canAI = r.plan.feasibility.can_run_local_ai;
  check(`${p.name}:bootstrap-ok`, bs.ok === true, `(verified=${bs.verified}, failed=${bs.failed.join(',')})`);
  // Когато няма достатъчно памет — НЕ бива да е инсталиран локален модел
  if (!canAI) check(`${p.name}:no-model`, !bs.installed.includes('model') && !bs.failed.includes('model'));
}

async function runFailureInjections() {
  const base = P({ name: 'inj', ram_gb: 16 });
  // 1) croc липсва + офлайн → fallback bundle, без паника
  {
    const r = await runMigration(new MockRunner({ missing: ['croc'] }), { probe: { ...base, online: false, has_node: true } });
    check('inj:croc-missing-offline', r.ok === false && r.fallback === 'bundle', `(ok=${r.ok}, fb=${r.fallback})`);
  }
  // 2) croc липсва но онлайн → инсталира croc, продължава
  {
    const r = await runMigration(new MockRunner({ missing: ['croc'] }), { probe: { ...base, online: true } });
    check('inj:croc-missing-online', r.ok === true, `(err=${r.errors.join('|')})`);
  }
  // 3) croc инсталация се проваля → fallback
  {
    const r = await runMigration(new MockRunner({ missing: ['croc'], crocInstallFails: true }), { probe: { ...base, online: true } });
    check('inj:croc-install-fail', r.ok === false && r.fallback === 'bundle');
  }
  // 4) дискът се пълни по време на архивиране → чист провал
  {
    const r = await runMigration(new MockRunner({ diskFillDuringTar: true }), { probe: base });
    check('inj:disk-fill-tar', r.ok === false && r.errors.length > 0);
  }
  // 5) croc трансфер прекъсва → чист провал
  {
    const r = await runMigration(new MockRunner({ crocSendFails: ['x'] }), { probe: base });
    check('inj:croc-send-fail', r.ok === false && r.errors.length > 0);
  }
  // 6) bootstrap: провал на инсталацията на Claude Code → не е verified
  {
    const plan = computePlan(P({ has_node: false, ram_gb: 16 }), {});
    const bs = simulateTargetBootstrap(plan, { failInstall: ['claude-code'] });
    check('inj:bootstrap-claude-fail', bs.ok === false && bs.verified === false);
  }
  // 7) bootstrap: провал само на модела → „ботът" пак минава
  {
    const plan = computePlan(P({ ram_gb: 32, gpu: 'RTX 3090', vram_gb: 24 }), {});
    const bs = simulateTargetBootstrap(plan, { failInstall: ['model'] });
    check('inj:bootstrap-model-fail-ok', bs.ok === true && bs.failed.includes('model'));
  }
  // 8) офлайн bootstrap без донесени зависимости → чист провал (не паника)
  {
    const plan = computePlan(P({ online: false, has_node: false, ram_gb: 16 }), {});
    // този е IMPOSSIBLE в plan → bootstrap не стартира
    const bs = simulateTargetBootstrap(plan, {});
    check('inj:offline-nonode-impossible', plan.feasibility.impossible && bs.ok === false);
  }
  // 9) офлайн, има node, донесени claude-code+model → минава
  {
    const plan = computePlan(P({ online: false, has_node: true, has_ollama: true, ram_gb: 16 }), {});
    const bs = simulateTargetBootstrap(plan, { bundledDeps: ['claude-code', 'model', 'git'] });
    check('inj:offline-bundled-ok', bs.ok === true, `(failed=${bs.failed.join(',')}, notes=${bs.notes.join('|')})`);
  }
  // 10) офлайн, има node, НИЩО донесено → claude-code пропада → not ok, но без крах
  {
    const plan = computePlan(P({ online: false, has_node: true, has_ollama: true, ram_gb: 16 }), {});
    const bs = simulateTargetBootstrap(plan, {});
    check('inj:offline-nobundle-cleanfail', bs.ok === false && bs.failed.includes('claude-code'));
  }
  // 11) --with-secrets сваля тайните от exclude
  {
    const plan = computePlan(base, { withSecrets: true });
    check('inj:with-secrets', !plan.transfer.exclude.includes('.env'));
  }
  // 12) bundle режим успешен
  {
    const r = await runMigration(new MockRunner({}), { probe: base, bundle: true });
    check('inj:bundle-ok', r.ok === true && r.mode === 'bundle');
  }
}

// ───────── Фъз: много случайни машини — никакъв краш, инварианти държат ─────────
function fuzz(n = 250) {
  const oss = ['linux', 'windows', 'macos', 'freebsd', 'plan9'];
  for (let i = 0; i < n; i++) {
    const p = {
      os: oss[Math.floor(Math.random() * oss.length)],
      arch: Math.random() < 0.5 ? 'x86_64' : 'arm64',
      cpu_cores: 1 + Math.floor(Math.random() * 64),
      ram_gb: Math.floor(Math.random() * 256),
      disk_free_gb: Math.floor(Math.random() * 2000),
      gpu: Math.random() < 0.5 ? 'none' : 'GPU',
      vram_gb: Math.floor(Math.random() * 80),
      has_node: Math.random() < 0.5, node_ver: Math.random() < 0.5 ? '22.0.0' : '',
      has_git: Math.random() < 0.5, has_npm: Math.random() < 0.5, has_ollama: Math.random() < 0.5,
      online: Math.random() < 0.7,
    };
    let plan;
    try { plan = computePlan(p, { withSecrets: Math.random() < 0.3 }); }
    catch (e) { check(`fuzz#${i}:no-throw`, false, e.message); continue; }
    check(`fuzz#${i}:shape`, plan && plan.feasibility && Array.isArray(plan.transfer.exclude));
    // инвариант: модел има тогава и само тогава когато can_run_local_ai
    check(`fuzz#${i}:ai-consistency`, (plan.local_ai.engine === 'ollama') === plan.feasibility.can_run_local_ai);
    // инвариант: при невъзможност няма да сме с can_transfer
    if (plan.feasibility.impossible) check(`fuzz#${i}:imp-no-transfer`, plan.feasibility.can_transfer === false);
    // bootstrap никога не хвърля
    try { simulateTargetBootstrap(plan, {}); } catch (e) { check(`fuzz#${i}:bs-no-throw`, false, e.message); }
  }
}

// ───────── Пускане ─────────
(async () => {
  const t0 = Date.now();
  for (let c = 1; c <= CYCLES; c++) {
    for (const p of profiles) { runProfileAsserts(p); await runMigrationAsserts(p); }
    await runFailureInjections();
  }
  fuzz(250);

  const total = pass + fail;
  console.log('');
  console.log(`migrate-bot selftest: ${pass}/${total} зелени · ${CYCLES} цикъла профили + 250 фъз · ${Date.now() - t0}ms`);
  if (fail) {
    console.log(`\n✗ ПРОВАЛИ (${fail}):`);
    [...new Set(failures)].slice(0, 40).forEach(f => console.log('   • ' + f));
    process.exit(1);
  }
  console.log('✓ ВСИЧКО ЗЕЛЕНО — включително невъзможните случаи се обработват чисто.');
  process.exit(0);
})();
