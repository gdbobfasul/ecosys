// Version: 1.0253
/* Филтрите в списъка „Команди“: какво се вижда при всеки, какво трие „Изтрий всички филтрирани“. Истинският код от renderer/app.js в скрит прозорец. node test/run-filter.test.cjs */
'use strict';
if (!process.versions.electron) process.exit(require('child_process').spawnSync(require('electron'), [__filename], { stdio: 'inherit' }).status);      // сам се пуска в Electron
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path'), assert = require('assert');
const R = path.join(__dirname, '../master/renderer'), src = fs.readFileSync(path.join(R, 'app.js'), 'utf8'), cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert(a >= 0 && b > a, from); return src.slice(a, b); };
const row = cut("    $('#rnFind').oninput", '\n  }\n  drawAi(D.pcs);');
const code = `${fs.readFileSync(path.join(R, 'i18n.js'), 'utf8')}
const $ = (x) => document.querySelector(x), T = PLI18N.t, LANGCUR = PLI18N.cur, esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), clock = () => '18:40', pcTag = (p) => p.name, getText = (l) => (/^DOWNLOAD/.test(l || '') ? 'стъпка ' + l.split(' ')[3] : ''), grpName = (g) => g, drawAi = () => {};
PLI18N.apply('bg'); let runPick = { group: 'office', codes: new Set() }, runSeen = '', runOpen = new Set(), runAuto = false, runFlt = new Set(); const asked = [], show = () => {};
const run = (id, title, to, auto) => ({ id, title, script: 'echo ' + id, plain: 'echo ' + id, own: !auto, auto: !!auto, at: 1, group: null, missing: [], to: to.map(([code, s]) => ({ code, s, at: 1, log: '' })) });
let RUNS = [run(1, 'чака', [['A', 'wait']]), run(2, 'грешка', [['A', 'fail']]), run(3, 'готова', [['A', 'done']]), run(4, 'двете', [['A', 'fail'], ['B', 'wait']]), run(5, 'обновяване чака', [['B', 'need']], true), run(6, 'обновяване', [['A', 'done']], true), run(7, 'върви', [['A', 'run']])];
window.api = { getRuns: async () => ({ pcs: [{ code: 'A', name: '№2', kind: 'office', online: true }, { code: 'B', name: '№3', kind: 'office' }], runs: RUNS }) };
const uiConfirm = async (m) => { asked.push(m); return window.YES; }, runAct = async (action, p) => { asked.push([action, p]); if (action === 'runDropMany') RUNS = RUNS.filter((r) => !p.ids.includes(r.id)); refreshRun(); };
${cut('const RUN_FLT = {', '\nasync function refreshRun')}
async function refreshRun() { const D = await window.api.getRuns(); ${cut('  const key = JSON.stringify([{ ...D, rev: 0', '\n}\nasync function showNew')}\n}
${row}
const z = (n) => new Promise((r) => setTimeout(r, n)), hit = async (q) => { $(q).click(); await z(40); }, now = () => [...document.querySelectorAll('.run-r:not(.run-flt) > div:not(.rrow) > b')].map((x) => x.textContent), out = {};
(async () => { await refreshRun(); out.all = now(); out.names = [...document.querySelectorAll('.run-flt label')].map((x) => x.textContent);
  const on = () => [...document.querySelectorAll('.run-flt input:checked')].map((x) => x.dataset.f).join('+'), look = (k) => { out[k] = [on(), $('[data-do="dropf"]') ? $('[data-do="dropf"]').dataset.ids : '', now()]; }, F = (f) => hit('[data-f="' + f + '"]');
  await F('wait'); look('wait'); await F('bad'); look('both'); await F('wait'); look('bad'); await F('ok'); look('ok'); await F('auto'); look('okAuto'); await F('wait'); look('waitAuto'); await F('wait'); look('auto'); await F('auto'); look('off'); await F('ok'); await F(''); look('allBack'); await F('wait');
  window.YES = false; await hit('[data-do="dropf"]'); out.no = asked.splice(0); window.YES = true; await hit('[data-do="dropf"]'); out.yes = asked.splice(0); out.after = now(); out.none = $('#rnList').textContent; out.btn = !!$('[data-do="dropf"]'); await hit('[data-f=""]'); out.left = now();
  RUNS = [run(11, 'Микрофон', [['A', 'done']]), { ...run(12, 'друга', [['B', 'done']]), script: 'Get-X microphone', plain: 'Get-X microphone' }, run(13, 'трета', [['A', 'fail'], ['B', 'done']]), run(14, 'обновяване', [['A', 'done']], true)]; RUNS[2].to[1].log = 'UNPLUGGED: MicroPhone {a45c}'; runOpen.clear(); await refreshRun();
  const find = async (q, pc) => { const i = $('#rnFind'); i.value = q; i.dispatchEvent(new Event('input')); const s = $('#rnFindPc'); s.value = pc || ''; s.dispatchEvent(new Event('change')); await z(260); return [now(), $('[data-do="dropf"]') ? $('[data-do="dropf"]').dataset.ids : '', !!$('[data-do="clear"]')]; };
  out.pcs = [...$('#rnFindPc').options].map((o) => o.textContent); out.f1 = await find('microphone'); out.f2 = await find('МИКРОФОН'); out.f3 = await find('{a45c'); out.f4 = await find('microphone get'); out.f5 = await find('microphone', 'A'); out.f6 = await find('', 'A'); out.f7 = await find('няма такова'); out.f8 = await find(''); 
  // Списъкът стои: процентът се сменя на място, готовият ред не се пипа, маркираният чака
  const big = run(21, 'тегли', [['A', 'run']]), done = run(22, 'готова', [['A', 'done']]), third = run(23, 'работи', [['A', 'run']]); big.to[0].log = 'DOWNLOAD 1 9 11 5'; done.to[0].log = 'резултат за копиране'; RUNS = [big, done, third]; await find(''); const el = (t) => [...document.querySelectorAll('.run-r:not(.run-flt)')].find((x) => x.textContent.includes(t)), a1 = el('тегли'), a2 = el('готова'), a3 = el('работи'), pre = a2.querySelector('pre.out');
  let n = 0; new MutationObserver((l) => { n += l.filter((m) => m.type === 'childList' && m.target === $('#rnList')).length; }).observe($('#rnList'), { childList: true, subtree: true });
  getSelection().selectAllChildren(pre); out.step1 = a1.textContent.includes('стъпка 11'); RUNS = structuredClone(RUNS); RUNS[0].to[0].log = 'DOWNLOAD 5 9 55 2'; RUNS[0].to[0].at = 99; await refreshRun(); await z(20); out.step2 = [el('тегли') === a1, a1.textContent.includes('стъпка 55'), n, getSelection().toString()];
  RUNS = structuredClone(RUNS); RUNS[2].to[0].s = 'done'; RUNS[2].to[0].log = 'излезе'; await refreshRun(); await z(20); out.step3 = [el('работи') !== a3, el('работи').textContent.includes('излезе'), el('готова') === a2, getSelection().toString()];
  RUNS = structuredClone(RUNS); RUNS[1].to[0].log = 'друго'; await refreshRun(); out.step4 = [el('готова') === a2, getSelection().toString()]; getSelection().removeAllRanges(); await refreshRun(); out.step5 = el('готова').textContent.includes('друго');
  // „Копирай отговора“: всички компютри наведнъж
  const two = run(31, 'двата', [['A', 'done'], ['B', 'fail']]); two.to[0].log = 'ред 1\\nред 2'; two.to[1].log = 'счупено'; RUNS = [two, run(32, 'без отговор', [['A', 'wait']])]; await find(''); let took = ''; document.execCommand = () => { took = document.activeElement.value; return true; }; const cb = [...document.querySelectorAll('[data-do="copy"]')]; cb[0].click(); await z(60); out.copy = [cb.length, took, cb[0].textContent];
  return out; })()`;
app.setPath('userData', path.join(require('os').tmpdir(), 'run-filter-' + process.pid)); app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1100, height: 620, webPreferences: { offscreen: true } }); let bad = 0;
  try {
    const f = path.join(app.getPath('userData'), 'x.html'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '<meta charset=utf-8><style>' + fs.readFileSync(path.join(R, 'style.css'), 'utf8') + '</style><div id=run style="padding:16px"><div id=rnTo></div><div id=rnPcs></div><input id=rnFind><select id=rnFindPc></select><div id=rnList></div></div>'); await w.loadFile(f);
    const r = await w.webContents.executeJavaScript(code);
    assert.deepStrictEqual(r.all, ['чака', 'грешка', 'готова', 'двете', 'върви']); assert.deepStrictEqual(r.names.map((x) => x.match(/\((\d+)\)/)[1]), ['7', '3', '2', '3', '2']);
    const two = (k) => r[k].slice(0, 2);
    assert.deepStrictEqual(r.wait, ['wait', '1,4,5', ['чака', 'двете', 'обновяване чака']]); assert.deepStrictEqual(two('both'), ['wait+bad', '1,2,4,5']); assert.deepStrictEqual(two('bad'), ['bad', '2,4']);
    assert.deepStrictEqual(two('ok'), ['ok', '3,6,7']); assert.deepStrictEqual(two('okAuto'), ['ok+auto', '6']); assert.deepStrictEqual(two('waitAuto'), ['wait+auto', '5']); assert.deepStrictEqual(two('auto'), ['auto', '5,6']); assert.deepStrictEqual([two('off'), two('allBack')], [['', ''], ['', '']]);      // '' е отметката „Всички“
    assert(r.no.length === 1 && r.no[0].includes('3')); assert.deepStrictEqual(r.yes[1], ['runDropMany', { ids: [1, 4, 5] }]); assert.deepStrictEqual([r.after, r.btn], [[], false]); assert(r.none.includes('Няма такива команди')); assert.deepStrictEqual(r.left, ['грешка', 'готова', 'върви']);
    assert.deepStrictEqual(r.pcs, ['Всички компютри', '№2', '№3']); assert.deepStrictEqual(r.f1, [['друга', 'трета'], '12,13', false]); assert.deepStrictEqual(r.f2[0], ['Микрофон']); assert.deepStrictEqual(r.f3[0], ['трета']); assert.deepStrictEqual(r.f4[0], ['друга']); assert.deepStrictEqual(r.f5[0], []);
    assert.deepStrictEqual(r.f6, [['Микрофон', 'трета', 'обновяване'], '11,13,14', false]); assert.deepStrictEqual(r.f7, [[], '', false]); assert.deepStrictEqual(r.f8, [['Микрофон', 'друга', 'трета'], '', true]);
    assert.deepStrictEqual([r.step1, r.step2, r.step3, r.step4, r.step5], [true, [true, true, 0, 'резултат за копиране'], [true, true, true, 'резултат за копиране'], [true, 'резултат за копиране'], true]);
    assert.deepStrictEqual(r.copy, [1, 'двата · 18:40\n\n=== №2\nред 1\nред 2\n\n=== №3\nсчупено\n', '✓ Копирано']);
    if (process.env.SHOT) { await w.webContents.executeJavaScript(`new Promise((r) => setTimeout(r, 300))`); fs.writeFileSync(process.env.SHOT, (await w.webContents.capturePage()).toPNG()); }
    console.log('  ✓ филтрите и търсенето показват точните команди; трие се само показаното и само след „Да“; маркираният текст не изчезва');
  } catch (e) { bad++; console.log('  ✗ ' + e.stack); }
  console.log(`${1 - bad} минали, ${bad} паднали`); app.exit(bad ? 1 : 0);
});
setTimeout(() => { console.log('  ✗ изтече времето'); app.exit(1); }, 20000);
