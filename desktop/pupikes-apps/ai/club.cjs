// Version: 1.0253
// Pupikes-AI по команда от клуба, без прозорец: казва какъв е компютърът и кои модели стават за него, после инсталира избрания.
//   club.cjs info                       → един ред с отговора
//   club.cjs install <модел> <диск>     → по един ред за всяка стъпка, накрая { ok } или { error }
// Пуска се от клиентската програма със самия Pupikes-AI.exe (ELECTRON_RUN_AS_NODE), затова не иска Node на компютъра.
'use strict';
const E = require('./engine.cjs');
const say = (o) => process.stdout.write(JSON.stringify(o) + '\n');

/** Отговорът на въпроса „какво става тук“. Само моделите, които се събират: fit 1 = бързо, 0 = бавно. */
async function info(X = E) {
  const pc = await X.probe(), exe = await X.findOllama(), own = await X.userVar('OLLAMA_MODELS');
  if (exe && !(await X.alive())) await X.start(exe, own).catch(() => {});
  const have = exe ? await X.installed() : [], any = exe ? (await X.models()).length : 0, sys = (process.env.SystemDrive || 'C:').toUpperCase();
  const fixed = own ? own.slice(0, 2).toUpperCase() : any ? sys : '';      // има ли вече модели, новите отиват при тях
  return { gpu: pc.gpu, vram: Math.round(pc.vram), ram: Math.round(pc.ram), old: pc.build > 0 && pc.build < 19045, disks: pc.disks.map((d) => [d.drive, Math.floor(d.freeGB), ...(d.label ? [d.label.slice(0, 32)] : [])]), win: pc.disks.filter((d) => d.win).map((d) => d.drive), fixed, have,
    best: Object.fromEntries(X.USES.map((u) => [u, (X.recommend(pc, u) || {}).id || ''])),
    models: X.MODELS.filter((m) => X.fit(pc, m) !== 'no').map((m) => [m.id, m.name, m.gb, m.use, X.fit(pc, m) === 'ok' ? 1 : 0, fixed || X.pickDrive(pc, m, !exe) || '']) };
}
module.exports = { info };

if (require.main === module) (async () => {
  const [what, model, drive] = process.argv.slice(2);
  if (what === 'info') return say({ ok: await info() });
  if (what !== 'install') throw new Error('info | install');
  let at = 0, name = '';
  await E.installLocal({ model, drive, pc: await E.probe(), step: (s, _p, a, b) => { const t = Date.now(); if (s === name && t - at < 2000) return; name = s; at = t; say({ step: s, a: a || 0, b: b || 0 }); } });
  say({ ok: { model } });
})().then(() => process.exit(0), (e) => { say({ error: e.code || 'setup', detail: String(e.message || '').slice(0, 300) }); process.exit(1); });
