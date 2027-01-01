#!/usr/bin/env node
// Version: 1.0253
// СЛЕД билд: node publish-desktop.cjs <папка> <изходна папка> <id> <Име>
// Готовите .exe → apk/<Име>-portable.exe и apk/<Име>-Setup.exe + бележка за версията (apk/other/desktop.json),
// по която gen-updates.mjs ги вписва в списъка за автоматичния ъпдейт. Качват ги точки 8, 88 и 113.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const [dir, outDir, id, name] = process.argv.slice(2);
const version = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'package.json'), 'utf8')).version;
const from = path.join(ROOT, dir, outDir);
const list = fs.readdirSync(from).filter((f) => f.endsWith('.exe') && f.includes(version))
  .map((f) => ({ f, t: fs.statSync(path.join(from, f)).mtimeMs })).sort((a, b) => b.t - a.t).map((x) => x.f);
const note = path.join(ROOT, 'apk/other/desktop.json');
fs.mkdirSync(path.dirname(note), { recursive: true });
let j = {}; try { j = JSON.parse(fs.readFileSync(note, 'utf8')); } catch {}
let n = 0;
// На сайта само като Setup (portable се прави в точка 7 и не се качва): старият portable се маха от apk/ и от бележките.
const SETUP_ONLY = /^Pupikes-(Manager|Install-n-Learn|Accounting|Club-Client-.*)$/.test(name);
if (SETUP_ONLY) { fs.rmSync(path.join(ROOT, 'apk', name + '-portable.exe'), { force: true }); delete j[name + '-portable.exe']; }
// Pupikes-SendTo се казваше PupikesSendTo: старите файлове и бележки пречат на новите
if (name === 'Pupikes-SendTo') for (const x of ['PupikesSendTo-portable.exe', 'PupikesSendTo-Setup.exe']) { fs.rmSync(path.join(ROOT, 'apk', x), { force: true }); delete j[x]; }
for (const kind of SETUP_ONLY ? ['setup'] : ['portable', 'setup']) {
  const f = list.find((x) => (kind === 'portable') === /portable/i.test(x));
  if (!f) continue;
  const to = name + (kind === 'portable' ? '-portable.exe' : '-Setup.exe');
  fs.copyFileSync(path.join(from, f), path.join(ROOT, 'apk', to));
  j[to] = { app: id, kind, version, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'apk', to))).digest('hex') };
  console.log('  ✓ .exe ' + version + ' → apk/' + to + ' (за pupikes.app)'); n++;
}
fs.writeFileSync(note, JSON.stringify(j, null, 1) + '\n');
if (!n) { console.error('  ✗ няма .exe за версия ' + version + ' в ' + dir + '/' + outDir); process.exit(1); }
