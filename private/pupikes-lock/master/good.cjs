// Version: 1.0253
/* „Добри команди“ в прозореца „Инсталирай“: готовите от този файл (проверени) и добавените от човека (store.good.own).
   Промяна на готова става негов запис със същия номер; изтрита готова се помни в store.good.off и може да се върне. */
'use strict';
const READY = [
  { id: 'g1', k: 'gdMic', tab: 'tbHw', script: String.raw`$st = @{1='OK';2='DISABLED';4='MISSING';8='UNPLUGGED'}
$c = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion'
$n = '{a45c254e-df1c-4efd-8020-67d146a850e0},2'
$d = '{b3f8fa53-0004-438e-9003-51a46e139bfc},6'
foreach ($x in Get-ChildItem "$c\MMDevices\Audio\Capture") {
$s = (Get-ItemProperty $x.PSPath).DeviceState -band 15
$p = Get-ItemProperty "$($x.PSPath)\Properties" -EA 0
if ($s -ne 4) { "$($st[[int]$s]): $($p.$n) / $($p.$d)" } }
$m = 'CapabilityAccessManager\ConsentStore\microphone'
"Windows: $((Get-ItemProperty "$c\$m" -EA 0).Value)"
$u = 'Software\Microsoft\Windows\CurrentVersion'
foreach ($h in Get-ChildItem Registry::HKEY_USERS -EA 0) {
$q = "Registry::$($h.Name)\$u\$m"
if (Test-Path $q) { $a = (Get-ItemProperty $q -EA 0).Value
$b = (Get-ItemProperty "$q\NonPackaged" -EA 0).Value
"User: $a, programs: $b" } }
Get-PnpDevice -Class MEDIA -PresentOnly | % { "$($_.Status): $($_.FriendlyName)" }
Get-Service Audiosrv | % { "Audio: $($_.Status)" }` },
  { id: 'g2', k: 'gdMicFix', tab: 'tbHw', script: String.raw`$c = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion'
$m = 'CapabilityAccessManager\ConsentStore\microphone'
Set-ItemProperty "$c\$m" Value Allow
$u = 'Software\Microsoft\Windows\CurrentVersion'
foreach ($h in Get-ChildItem Registry::HKEY_USERS -EA 0) {
$q = "Registry::$($h.Name)\$u\$m"
if (Test-Path $q) { Set-ItemProperty $q Value Allow
if (Test-Path "$q\NonPackaged") { Set-ItemProperty "$q\NonPackaged" Value Allow } } }
Get-PnpDevice -Class MEDIA -PresentOnly | ? { $_.Problem -eq 'CM_PROB_DISABLED' } | Enable-PnpDevice -Confirm:$false -EA 0
Restart-Service AudioEndpointBuilder -Force
Start-Service Audiosrv
Get-Service Audiosrv | % { "Audio: $($_.Status)" }` },
  { id: 'g3', k: 'gdStop', tab: 'tbErr', script: String.raw`$d = (Get-Date).AddDays(-3)
$i = 1,41,42,107,1001,1074,6006,6008
$q = @{LogName='System';Id=$i;StartTime=$d}
$e = @(Get-WinEvent -FilterHashtable $q -EA 0 | ? {
$_.Id -ne 1 -or $_.ProviderName -like '*Power-Trou*' })
"Now $(Get-Date -f 'dd.MM HH:mm'), on since " +
(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('dd.MM HH:mm')
foreach ($x in $e[0..13]) { if ($x) { $m = ''
if ($x.Id -eq 41) { $z = ([xml]$x.ToXml()).Event.EventData.Data
foreach ($v in $z) { if ($v.Name -match 'Bugcheck.?ode|ButtonT|SleepIn') {
$m += "$($v.Name)=$($v.'#text') " } } }
else { $m = "$($x.Message)" -replace '\s+',' ' }
if ($m.Length -gt 170) { $m = $m.Substring(0,170) }
"$($x.TimeCreated.ToString('dd.MM HH:mm')) $($x.Id) $m" } }
$q = @{LogName='System';StartTime=$d;Level=1,2,3
ProviderName='Microsoft-Windows-WHEA-Logger','nvlddmkm'}
$w = @(Get-WinEvent -FilterHashtable $q -EA 0)
"Hardware errors: $($w.Count)"
foreach ($x in $w[0..3]) { if ($x) {
"$($x.TimeCreated.ToString('dd.MM HH:mm')) $($x.ProviderName) $($x.Id)" } }
$n = 'SUB_SLEEP STANDBYIDLE','SUB_SLEEP HIBERNATEIDLE'
foreach ($s in $n) { $a = $s.Split(' ')
$r = @(powercfg /q SCHEME_CURRENT $a[0] $a[1] | Select-String '0x\w+\s*$')
if ($r.Count -ge 2) { $k = $r[-2].Matches[0].Value.Trim()
"$($a[1]): $([Convert]::ToInt32($k,16) / 60) min" } }` },
  { id: 'g4', k: 'gdTime', tab: 'tbWin', script: String.raw`Set-Service w32time -StartupType Automatic
Start-Service w32time
w32tm /config /update /manualpeerlist:"time.windows.com,0x9 pool.ntp.org,0x9" /syncfromflags:manual
w32tm /resync /force
Get-Date` },
  { id: 'g5', k: 'gdFix', tab: 'tbWin', script: String.raw`dism /norestart /online /cleanup-image /restorehealth
sfc /scannow
chkdsk C: /scan` },
  { id: 'g6', k: 'gdPca', tab: 'tbDll', script: String.raw`$p = '\Microsoft\Windows\Application Experience\'
foreach ($n in 'PcaPatchDbTask','PcaWallpaperAppDetect') {
Stop-ScheduledTask -TaskPath $p -TaskName $n
$t = Disable-ScheduledTask -TaskPath $p -TaskName $n
"$n $($t.State) $($t.Settings.Enabled)" }` },
].map((x) => ({ lang: 'ps', as: 'admin', ...x }));
// Разделите в „Инсталирай“: командата стои и зад плюса на този таб. Изборът на човека е в store.good.tab, '' = само в „Добри команди“.
const TABS = ['tbBios', 'tbWin', 'tbHw', 'tbSw', 'tbDll', 'tbErr', 'qkLast', 'hpLin'];
const get = (store) => ({ own: [], off: [], seq: 0, ...store.good, tab: { ...((store.good || {}).tab) } });
function act(store, q = {}) {
  const g = get(store), id = String(q.id || ''), ready = READY.some((x) => x.id === id);
  if (q.do === 'save') {
    const script = String(q.script || '').replace(/\r\n?/g, '\n').trim(), name = String(q.name || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 80); if (!script || !name || script.length > 100000) return { ok: false, error: 'empty' };
    const at = g.own.findIndex((x) => x.id === id), x = { id: at >= 0 || ready ? id : 'u' + ++g.seq, name, lang: ['ps', 'cmd', 'reg', 'bash'].includes(q.lang) ? q.lang : 'ps', as: q.as === 'user' ? 'user' : 'admin', script }; if (at < 0 && g.own.length >= 300) return { ok: false, error: 'empty' };
    if (at >= 0) g.own[at] = x; else g.own.push(x); if (q.tab != null) g.tab[x.id] = TABS.includes(q.tab) ? q.tab : ''; store.good = g;
  } else if (q.do === 'drop') { g.own = g.own.filter((x) => x.id !== id); if (ready && !g.off.includes(id)) g.off.push(id); delete g.tab[id]; store.good = g; }
  else if (q.do === 'tab') { if (!ready && !g.own.some((x) => x.id === id)) return { ok: false, error: 'empty' }; g.tab[id] = TABS.includes(q.tab) ? q.tab : ''; store.good = g; }
  else if (q.do === 'back') { g.off = []; store.good = g; }
  const mine = new Set(g.own.map((x) => x.id)); return { ok: true, off: g.off.length, list: [...g.own, ...READY.filter((x) => !mine.has(x.id) && !g.off.includes(x.id))].map((x) => ({ ...x, tab: g.tab[x.id] != null ? g.tab[x.id] : (READY.find((y) => y.id === x.id) || {}).tab || '' })) };
}
module.exports = { act, READY, TABS };
