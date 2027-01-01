// Version: 1.0253
// Разрешението в защитната стена: кой го получава и какво точно прави скриптът (с подменени команди, истинската стена не се пипа).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const FW = require('../master/firewall.cjs'), { Commands } = require('../master/commands.cjs'); let good = 0, bad = 0;
const test = (n, f) => { try { f(); good++; console.log('  ✓ ' + n); } catch (e) { bad++; console.log('  ✗ ' + n + '\n' + e.stack); } };
const pc = (code, x) => ({ code, kind: 'office', progs: [], ...x }), S = { store: { computers: { A: pc('A'), B: pc('B', { kind: 'home' }), N: pc('N', { admin: true }), V: pc('V', { virtual: true }) } }, live: new Map(), saveStore() {}, onChange() {} };
const C = new Commands(S, () => 'k');
test('само компютрите в залата, веднъж; помни се и след изчистване на списъка', () => {
  for (const c of ['B', 'N', 'V', 'X']) assert.strictEqual(C.firewall(c), null, c); assert(C.firewall('A').ok); assert.strictEqual(C.firewall('A'), null); const t = C.list[0].to.A; assert.strictEqual(C.list[0].as, 'admin');
  t.s = 'fail'; t.at = Date.now(); assert.strictEqual(C.firewall('A'), null); t.at -= 90000000; assert(C.firewall('A').ok); assert.strictEqual(C.list.length, 1); C.list[0].to.A.s = 'done'; assert.strictEqual(C.clear({ auto: true }).n, 1); assert.strictEqual(C.list.length, 0); assert.strictEqual(C.firewall('A'), null); });
test('скриптът: маха само забраните за нашите програми, разрешава трите; без -office не прави нищо', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'plfw-')), exe = path.join(d, 'Users\\Иван\\AppData\\Local\\Programs\\pupikes-club-client-office'); fs.mkdirSync(exe, { recursive: true }); fs.mkdirSync(path.join(d, 'Users\\Public'));
  const app = (x) => 'v2.10|Action=' + x[0] + '|Active=TRUE|Dir=In|App=' + x[1] + '|Name=x|', R = { block1: ['Block', path.join(exe, 'pupikes-club-client-office.exe')], allow1: ['Allow', path.join(exe, 'pupikes-club-client-office.exe')], other: ['Block', 'C:\\igri\\pupikes-igra.exe'] };
  const stub = `[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false\n$env:SystemDrive = '${d}'\nfunction Get-Item($p) { $o = New-Object psobject; $o | Add-Member ScriptMethod GetValueNames { @(${Object.keys(R).map((k) => `'${k}'`).join(',')}) }; $o | Add-Member ScriptMethod GetValue { param($k) (@{ ${Object.entries(R).map(([k, x]) => `${k} = '${app(x)}'`).join('; ')} })[$k] }; $o }\nfunction Remove-NetFirewallRule($Name) { "- $Name" }\nfunction New-NetFirewallRule($Name, $DisplayName, $Direction, $Action, $Profile, $Program) { [Console]::WriteLine("+ $Direction $Action $Program") }\n`;
  const go = () => { const f = path.join(d, 't.ps1'); fs.writeFileSync(f, '\ufeff' + stub + FW.script()); try { return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/); } catch (e) { return [String(e.stdout).trim(), 'код ' + e.status]; } };
  const l = go(), base = path.join(d, 'Users\\Иван\\AppData\\Local\\Programs'); assert.deepStrictEqual(l, ['- block1', ...FW.APPS.map((a) => `+ Inbound Allow ${base}\\${a.toLowerCase()}\\${a}.exe`), 'OK: firewall, 3']);
  fs.rmSync(exe, { recursive: true }); assert.deepStrictEqual(go(), ['Pupikes-Club-Client-office: not found', 'код 1']); fs.rmSync(d, { recursive: true, force: true }); });
console.log(`== Общо: ${good} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
