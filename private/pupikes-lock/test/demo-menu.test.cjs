// Version: 1.0253
/* Примерен урок в самия прозорец: избира се курс, после урок, и всяко „OK“ продължава напред. Пуска истинския код от renderer/app.js в скрит прозорец. npx electron test/demo-menu.test.cjs */
'use strict';
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../master/renderer/app.js'), 'utf8'), cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert(a >= 0 && b > a, from); return src.slice(a, b); };
const code = `const $ = (x) => document.querySelector(x), T = (k, v) => k + (v ? JSON.stringify(v) : ''), LANGCUR = () => 'bg', periodName = (p) => p, COURSES = () => [['programming', 'Програмиране'], ['english', 'Английски']];
const asked = []; window.api = { ask: async (p) => { asked.push(p); return p.action === 'demoDone' ? { ok: true, marks: { 'programming|m3': 2 } } : p.action === 'demoList' ? { ok: true, list: [{ no: 1, title: 'А', mark: 2 }, { no: 2, title: 'Б', mark: 0 }] } : { ok: true }; } };
${cut('function uiForm(', '\nasync function uiPrompt')}\nasync function uiConfirm(m) { asked.push({ confirm: m }); }\n${cut('async function demoFlow(', '\n}\n')}\n}
const z = (n) => new Promise((r) => setTimeout(r, n)), ok = async (pick) => { await z(80); const s = $('#modal-body select'); s.value = pick; s.dispatchEvent(new Event('change', { bubbles: true })); await z(80); const info = $('#modal-body .modal-info').textContent, label = s.selectedOptions[0].textContent; $('#modal-ok').click(); await z(80); return { info, label }; };
(async () => { const end = demoFlow({ code: 'ADMIN' }).then(() => 'край'); const a = await ok('programming|m3'), b = await ok('2'); return { a, b, asked, end: await Promise.race([end, z(500).then(() => 'не свърши')]) }; })()`;
app.setPath('userData', path.join(require('os').tmpdir(), 'demo-menu-' + process.pid)); app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); let bad = 0;
  try {
    await w.loadURL('data:text/html,<div id=modal style=display:none><b id=modal-title></b><div id=modal-body></div><button id=modal-ok></button><button id=modal-cancel></button></div>');
    const r = await w.webContents.executeJavaScript(code); assert.strictEqual(r.end, 'край'); assert.strictEqual(r.a.info, 'dmMarks'); assert(r.a.label.startsWith('✅✅ ')); assert(r.b.label.startsWith('2 — '));
    assert.deepStrictEqual(r.asked.map((x) => x.action), ['demoDone', 'demoList', 'demo']); assert.strictEqual(r.asked[1].payload.period, 'm3'); assert.strictEqual(r.asked[2].payload.no, 2);
    console.log('  ✓ курс → урок → отваряне');
  } catch (e) { bad++; console.log('  ✗ ' + e.stack); }
  console.log(`${1 - bad} минали, ${bad} паднали`); app.exit(bad ? 1 : 0);
});
setTimeout(() => { console.log('  ✗ изтече времето'); app.exit(1); }, 20000);
