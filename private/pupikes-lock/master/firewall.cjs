// Version: 1.0253
/* Разрешение в защитната стена на Windows за нашите програми, които се свързват направо с друг компютър (SendTo, Desk, задачите за ИИ).
   Без него Windows пита на екрана при първата връзка, а в залата няма кой да отговори. -admin го праща сам, веднъж на компютър.
   Само тези три програми, само входящи връзки; другите правила не се пипат, освен забраните за същите програми, останали от затворен въпрос. */
'use strict';
const VER = '1', APPS = ['Pupikes-Club-Client-office', 'Pupikes-Desk', 'Pupikes-SendTo'];
const script = () => `$reg = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules'
$rules = (Get-Item $reg).GetValueNames() | ForEach-Object { [pscustomobject]@{ Id = $_; Text = [string](Get-Item $reg).GetValue($_) } } | Where-Object { $_.Text -like '*pupikes*' }
$n = 0
foreach ($u in Get-ChildItem "$env:SystemDrive\\Users" -Directory) {
  if (-not (Test-Path -LiteralPath "$($u.FullName)\\AppData\\Local\\Programs\\pupikes-club-client-office")) { continue }
  foreach ($a in ${APPS.map((a) => `'${a}'`).join(', ')}) {
    $exe = "$($u.FullName)\\AppData\\Local\\Programs\\$($a.ToLower())\\$a.exe"; $id = "PupikesClub-$($u.Name)-$a"
    foreach ($r in $rules) { if ($r.Text -like '*|Action=Block|*' -and $r.Text.ToLower().Contains('|app=' + $exe.ToLower() + '|')) { Remove-NetFirewallRule -Name $r.Id } }
    if ($rules | Where-Object { $_.Id -eq $id }) { Remove-NetFirewallRule -Name $id }
    New-NetFirewallRule -Name $id -DisplayName $a -Direction Inbound -Action Allow -Profile Any -Program $exe | Out-Null; $n++
  }
}
if (-not $n) { 'Pupikes-Club-Client-office: not found'; exit 1 }
"OK: firewall, $n"
exit 0`;
module.exports = { VER, APPS, script };
