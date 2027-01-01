// Version: 1.0253
/* „⚙ Настрой“ в залата: компютърът казва кои приложения са инсталирани на него и едно се избира от списъка. Само чете: инсталираните програми и менюто Start,
   без обновявания, общи библиотеки и системни неща. Отговорът е до 4000 знака, затова имената идват събити: „APPS:<брой>:<gzip, base64>“. */
'use strict';
const zlib = require('zlib');
const run = () => ({ preset: 'hasapp', title: '⚙ ?', as: 'user', script: String.raw`$ErrorActionPreference = 'SilentlyContinue'
$u = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$a = @(Get-ItemProperty "HKLM:\$u", 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', "HKCU:\$u" | Where-Object { $_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName } | ForEach-Object { ([string]$_.DisplayName).Trim() })
$s = @(Get-StartApps | Where-Object { $_.AppID -notmatch '^\{|^Microsoft\.Windows|^windows\.|://' -and $_.Name -notmatch 'uninstall|readme|release notes|documentation|manual|website' } | ForEach-Object { ([string]$_.Name).Trim() })
$z = @{}; $l = @(@(foreach ($x in @($a) + @($s)) { if ($x -and $x.Length -le 90 -and $x -notmatch 'Redistributable|^Update for|^Security Update|Language Pack|\(KB\d+\)' -and -not $z[$x.ToLower()]) { $z[$x.ToLower()] = 1; $x } }) | Sort-Object)
if (-not $l.Count) { 'APPS:0:'; exit 0 }
$n = $l.Count; do { $m = New-Object IO.MemoryStream; $g = New-Object IO.Compression.GZipStream $m, ([IO.Compression.CompressionMode]::Compress); $b = [Text.Encoding]::UTF8.GetBytes(($l[0..($n - 1)] -join [char]10)); $g.Write($b, 0, $b.Length); $g.Close(); $o = [Convert]::ToBase64String($m.ToArray()); $n -= 10 } while ($o.Length -gt 3700 -and $n -gt 0)
"APPS:$($l.Count):$o"
exit 0` });
/** Имената от отговора; null, ако отговорът не е такъв. */
const parse = (log) => { const m = /^APPS:(\d+):(\S*)/m.exec(String(log || '')); if (!m) return null; if (!m[2]) return []; try { return zlib.gunzipSync(Buffer.from(m[2], 'base64'), { maxOutputLength: 200000 }).toString('utf8').split('\n').map((x) => x.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 90)).filter(Boolean).slice(0, 600); } catch { return null; } };
module.exports = { run, parse };
