// Version: 1.0253
/* „⚙ Настрой“ в залата: преди да тръгне, компютърът казва има ли такава програма. Търси в инсталираните програми и в менюто Start, само чете.
   Отговор: „APP: <името ѝ в Windows>“ или „NO APP“. */
'use strict';
module.exports = (app) => ({ preset: 'hasapp', title: '⚙ ? ' + String(app).slice(0, 60), as: 'user', script: String.raw`$ErrorActionPreference = 'SilentlyContinue'
$q = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(String(app).slice(0, 80), 'utf8').toString('base64')}')).Trim()
$u = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$n = @(Get-ItemProperty "HKCU:\$u", "HKLM:\$u", 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' | ForEach-Object { [string]$_.DisplayName })
$n += @(Get-ChildItem "$env:ProgramData\Microsoft\Windows\Start Menu", "$env:APPDATA\Microsoft\Windows\Start Menu" -Recurse -Filter *.lnk | ForEach-Object { $_.BaseName })
$n += @(Get-StartApps | ForEach-Object { [string]$_.Name })
$f = $n | Where-Object { $_ -and $_.IndexOf($q, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | Sort-Object Length | Select-Object -First 1
if ($f) { "APP: $f" } else { 'NO APP' }
exit 0` });
