// Version: 1.0253
/* 🩺 Логовете при срив: един скрипт за -office и -home, само чете и върви с правата на влезлия човек. Изходът е по редове, текста на езика го прави -admin (renderer/app.js):
   E|вид|кога|колко пъти|докога е работил|подробности   S|състояние   L|ред от client.log. Старите клиенти връщат най-много 4000 знака, затова се побира в 3700. */
'use strict';
module.exports = { title: '🩺 Pupikes-Club: logs', as: 'user', script: String.raw`# Показва на клуба защо компютърът или програма е забила през последните 7 дни: събитията на Windows, дисковете, паметта и последните редове от дневника на Pupikes-Club. Само чете, нищо не променя.
# Показывает клубу, почему за последние 7 дней зависал компьютер или программа: события Windows, диски, память и последние строки журнала Pupikes-Club. Только читает, ничего не меняет.
$ErrorActionPreference = 'SilentlyContinue'; $from = (Get-Date).AddDays(-7); $ev = New-Object Collections.ArrayList
function Add-Ev($k, $t, $d, $a) { [void]$ev.Add([pscustomobject]@{ k = $k; t = $t; a = (("$a" -replace '[^\d.: ]', '') -replace '\s+\.', '').Trim(); d = ((("$d" -replace '[\u200e\u200f|]', '') -replace '\s+', ' ').Trim()) }) }
$sys = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Level = 1, 2, 3; StartTime = $from } -MaxEvents 3000)
$app = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1000, 1001, 1002; StartTime = $from } -MaxEvents 1000)
$off = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 1074; StartTime = $from } -MaxEvents 3)
$last = @($sys | Where-Object { $_.Id -eq 6008 }); $k41 = @($sys | Where-Object { $_.Id -eq 41 -and $_.ProviderName -like '*Kernel-Power' })
function Near($list, $e) { $list | Where-Object { [math]::Abs(($_.TimeCreated - $e.TimeCreated).TotalMinutes) -lt 5 } | Select-Object -First 1 }
function Alive($e) { $x = Near $last $e; if ($x) { "$($x.Properties[1].Value)" + ' ' + $x.Properties[0].Value } }
foreach ($e in $sys) {
  $p = $e.ProviderName; $v = @($e.Properties | ForEach-Object { $_.Value })
  if ($k41 -contains $e) { if ([int64]$v[0]) { Add-Ev 'bsod' $e.TimeCreated ('0x{0:x8}' -f [int64]$v[0]) (Alive $e) } else { Add-Ev 'power' $e.TimeCreated '' (Alive $e) } }
  elseif ($p -like '*WER-SystemErrorReporting') { if (-not (Near $k41 $e)) { Add-Ev 'bsod' $e.TimeCreated ("$($v[0])" -split ' ')[0] (Alive $e) } }
  elseif ($e.Id -eq 6008) { if (-not (Near $k41 $e)) { Add-Ev 'power' $e.TimeCreated '' "$($v[1]) $($v[0])" } }
  elseif ($p -eq 'Display' -or $p -match '^(nvlddmkm|amdkmdag|amdwddmg|amduw23g|igfx)') { Add-Ev 'gpu' $e.TimeCreated "$p $($e.Id)" }
  elseif ($p -like '*WHEA-Logger') { Add-Ev 'hw' $e.TimeCreated "WHEA $($e.Id)" }
  elseif (($p -match '^(disk|stornvme|storahci|iaStor\w*)$' -and 7, 9, 11, 15, 51, 52, 129, 153, 154 -contains $e.Id) -or ($p -match 'Ntfs$' -and 50, 55, 57, 137, 140 -contains $e.Id)) { Add-Ev 'disk' $e.TimeCreated "$p $($e.Id) $(@($v | Where-Object { "$_" -match '^\\Device|^[A-Z]:' })[0])" }
  elseif ($p -like '*Kernel-Power' -and 86, 88 -contains $e.Id) { Add-Ev 'heat' $e.TimeCreated "$($e.Id)" }
  elseif ($p -eq 'Service Control Manager' -and 7031, 7034 -contains $e.Id) { Add-Ev 'svc' $e.TimeCreated $v[0] }
  elseif ($p -like '*WindowsUpdateClient' -and $e.Id -eq 20) { Add-Ev 'upd' $e.TimeCreated $v[1] }
  elseif ($p -like '*Resource-Exhaustion-Detector') { Add-Ev 'mem' $e.TimeCreated "$($e.Id)" }
}
foreach ($e in $app) {
  $v = @($e.Properties | ForEach-Object { "$($_.Value)" })
  if ($e.Id -eq 1000 -and $e.ProviderName -eq 'Application Error') { Add-Ev 'app' $e.TimeCreated "$($v[0]) $($v[1]) 0x$($v[6]) $($v[3])" }
  elseif ($e.Id -eq 1002) { Add-Ev 'hang' $e.TimeCreated "$($v[0]) $($v[1])" }
  elseif ($e.Id -eq 1001 -and $v[2] -eq 'LiveKernelEvent') { Add-Ev 'gpu' $e.TimeCreated "LiveKernelEvent $($v[5])" }
}
foreach ($e in $off) { $w = "$($e.Properties[0].Value)" -replace ' \(.*$', ''; Add-Ev 'off' $e.TimeCreated ($(if ("$($e.Properties[4].Value)") { "$($e.Properties[4].Value) " }) + ($w -split '\\')[-1]) }
$out = New-Object Collections.ArrayList
$rank = @{ bsod = 0; power = 0; gpu = 0; hw = 0; heat = 0; disk = 0; mem = 0; svc = 1; upd = 1; off = 2; hang = 3; app = 3 }
$g = @($ev | Group-Object k, d, a | ForEach-Object { $x = $_.Group | Sort-Object t -Descending | Select-Object -First 1; [pscustomobject]@{ k = $x.k; t = $x.t; d = $x.d; a = $x.a; n = $_.Count } } | Sort-Object @{ e = { $rank[$_.k] } }, @{ e = 't'; Descending = $true })
$pick = @($g | Where-Object { $rank[$_.k] -eq 0 } | Select-Object -First 10) + @($g | Where-Object { $rank[$_.k] -eq 1 } | Select-Object -First 5) + @($g | Where-Object { $rank[$_.k] -eq 2 } | Select-Object -First 2) + @($g | Where-Object { $rank[$_.k] -eq 3 } | Select-Object -First 4)
foreach ($x in $pick) { $d = $x.d; if ($d.Length -gt 110) { $d = $d.Substring(0, 110) }; [void]$out.Add("E|$($x.k)|$($x.t.ToString('dd.MM HH:mm:ss'))|$($x.n)|$($x.a)|$d") }
$os = Get-CimInstance Win32_OperatingSystem; $c = Get-PSDrive ($env:SystemDrive[0])
[void]$out.Add("S|Windows $($os.Version), started $($os.LastBootUpTime.ToString('dd.MM HH:mm:ss')), now $((Get-Date).ToString('dd.MM HH:mm:ss'))")
[void]$out.Add("S|RAM $([math]::Round($os.FreePhysicalMemory/1MB,1)) GB free / $([math]::Round($os.TotalVisibleMemorySize/1MB,1)) GB; $env:SystemDrive $([math]::Round($c.Free/1GB)) GB free / $([math]::Round(($c.Free+$c.Used)/1GB)) GB")
foreach ($d in @(Get-PhysicalDisk | Select-Object -First 4)) { [void]$out.Add("S|Disk $($d.FriendlyName), $([math]::Round($d.Size/1GB)) GB: $($d.HealthStatus)") }
$bb = Get-CimInstance Win32_BaseBoard | Select-Object -First 1; [void]$out.Add("S|Board $($bb.Manufacturer) $($bb.Product), BIOS $((Get-CimInstance Win32_BIOS).SMBIOSBIOSVersion)")
foreach ($d in @(Get-CimInstance Win32_VideoController | Select-Object -First 2)) { [void]$out.Add("S|GPU $($d.Name), driver $($d.DriverVersion)") }
# Какво го бави сега: 5 секунди процесор и дискове
$p1 = @{}; foreach ($x in Get-Process) { $p1[$x.Id] = $x.CPU }; $dk = @{}; $cp = @()
foreach ($i in 1..4) { Start-Sleep -Milliseconds 1200; $cp += (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime; foreach ($x in Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk | Where-Object { $_.Name -ne '_Total' }) { $dk[$x.Name] = @($dk[$x.Name]) + [math]::Max(0, 100 - [int]$x.PercentIdleTime) } }
$top = @(Get-Process | Where-Object { $p1.ContainsKey($_.Id) } | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ n = $_.Name; s = [math]::Round(($_.Group | ForEach-Object { $_.CPU - $p1[$_.Id] } | Measure-Object -Sum).Sum, 1) } } | Sort-Object s -Descending | Select-Object -First 5 | Where-Object { $_.s -gt 0 } | ForEach-Object { "$($_.n) $($_.s)s" })
[void]$out.Add("S|Now: CPU $([math]::Round(($cp | Measure-Object -Average).Average)) %" + (@($dk.Keys | Sort-Object | ForEach-Object { ", disk $_ busy $([math]::Round(($dk[$_] | Where-Object { $_ -ne $null } | Measure-Object -Average).Average)) %" }) -join ''))
if ($top.Count) { [void]$out.Add('S|Busiest: ' + ($top -join ', ')) }
$nv = "$env:SystemRoot\System32\nvidia-smi.exe"; if (Test-Path $nv) { $x = & $nv --query-gpu=temperature.gpu,utilization.gpu,clocks.gr,power.draw --format=csv,noheader | Select-Object -First 1; if ($x) { $x = "$x" -split ', *'; [void]$out.Add("S|GPU now: $($x[0]) C, load $($x[1]), $($x[2]), $($x[3])") } }
$sr = @(Select-String -LiteralPath "$env:SystemRoot\Logs\CBS\CBS.log" -Pattern '\[SR\] (Verify complete|Cannot repair member file|Repairing corrupted file|Repaired file)'); if ($sr.Count) { [void]$out.Add("S|sfc $($sr[-1].Line.Substring(0, 16)): repaired $(@($sr | Where-Object { $_.Line -match 'Repair(ing|ed) ' }).Count), could not repair $(@($sr | Where-Object { $_.Line -match 'Cannot repair' }).Count)") }
$s = $out -join [char]10; $f = Get-ChildItem "$env:APPDATA\*\client.log" | Where-Object { $_.DirectoryName -match 'Pupikes' } | Sort-Object LastWriteTime | Select-Object -Last 1
if ($f) { $l = @(Get-Content -LiteralPath $f.FullName -Tail 20000 -Encoding UTF8 | Where-Object { $_ -notmatch '\[blocker\]' } | Select-Object -Last 25 | ForEach-Object { $x = $_ -replace '[\r\n]', ''; if ($x.Length -gt 150) { $x = $x.Substring(0, 150) }; 'L|' + $x }); while ($l.Count -and ($s.Length + ($l -join [char]10).Length) -gt 3700) { $l = @($l | Select-Object -Skip 1) }; if ($l.Count) { $s += [char]10 + ($l -join [char]10) } }
$s; exit 0` };
