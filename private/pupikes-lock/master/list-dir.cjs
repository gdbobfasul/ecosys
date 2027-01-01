// Version: 1.0253
/* „Покажи какво има“: компютър в залата казва какво има в една папка. Само чете. Първо папките, после файловете, най-новите отгоре;
   отговорът на компютъра е до 4000 знака, затова при много файлове идват най-новите, а N е колко са общо.
   Ред: „N|общо“, „D|име“, „F|байтове|име“; „NO DIR“, ако такава папка няма. */
'use strict';
const script = (p) => String.raw`$ErrorActionPreference = 'SilentlyContinue'
$d = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(p, 'utf8').toString('base64')}'))
if (-not (Test-Path -LiteralPath $d -PathType Container)) { 'NO DIR'; exit 0 }
$a = @(Get-ChildItem -LiteralPath $d -Force | Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::System) } | Sort-Object @{e={$_.PSIsContainer};Descending=$true}, @{e={$_.LastWriteTime};Descending=$true})
"N|$($a.Count)"; $n = 0
foreach ($x in $a) { $l = if ($x.PSIsContainer) { "D|$($x.Name)" } else { "F|$($x.Length)|$($x.Name)" }; if ($l.Length -gt 190) { continue }; $n += $l.Length + 2; if ($n -gt 3700) { break }; $l }
exit 0`;
const parse = (log) => {
  const t = String(log || ''); if (/^NO DIR/m.test(t)) return { none: true }; const n = /^N\|(\d+)/m.exec(t); if (!n) return null;
  return { total: Number(n[1]), list: t.split(/\r?\n/).map((l) => /^(?:D\|(.+)|F\|(\d+)\|(.+))$/.exec(l)).filter(Boolean).map((m) => (m[1] ? { name: m[1], dir: true } : { name: m[3], size: Number(m[2]) })) };
};
module.exports = { parse, run: (p) => ({ preset: 'ls', title: '📂 ? ' + p.slice(0, 70), as: 'user', free: true, script: script(p) }) };
