// Version: 1.0253
/* „Инсталирай всички“: какво е всеки компютър — части, памет по плочки, дискове с дяловете, Windows, мрежа и какво работи на него в момента.
   Скриптът само чете. Отговорът на клиентите е до 4000 знака, затова пътува събит: „PCALL:<gzip, base64>“; вътре са редове A|вид|данни… */
'use strict';
const zlib = require('zlib');
const script = String.raw`# Показва на клуба какъв е компютърът: части, памет, дискове, Windows, мрежа и имената на програмите, които работят сега. Само чете.
# Показывает клубу, что это за компьютер: комплектующие, память, диски, Windows, сеть и названия работающих сейчас программ. Только читает.
$ErrorActionPreference = 'SilentlyContinue'; $out = New-Object Collections.ArrayList
function Add-A { [void]$out.Add('A|' + ((@($args) | ForEach-Object { ("$_" -replace '[|\r\n]', ' ' -replace '\s+', ' ').Trim() }) -join '|')) }
function Gb($n) { [math]::Round([double]$n / 1GB, 1).ToString([Globalization.CultureInfo]::InvariantCulture) }
$os = Get-CimInstance Win32_OperatingSystem; $r = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
Add-A os ($os.Caption -replace 'Microsoft |Майкрософт ', '') $r.DisplayVersion "$($os.BuildNumber).$($r.UBR)" $os.OSArchitecture $os.InstallDate.ToString('dd.MM.yyyy') $os.LastBootUpTime.ToString('dd.MM.yyyy HH:mm')
$cs = Get-CimInstance Win32_ComputerSystem; $bi = Get-CimInstance Win32_BIOS; $pr = Get-CimInstance Win32_ComputerSystemProduct
Add-A pc $env:COMPUTERNAME $cs.Manufacturer $cs.Model $bi.SerialNumber $pr.UUID
$b = Get-CimInstance Win32_BaseBoard | Select-Object -First 1; Add-A board $b.Manufacturer $b.Product $b.Version $b.SerialNumber $bi.SMBIOSBIOSVersion $(if ($bi.ReleaseDate) { $bi.ReleaseDate.ToString('dd.MM.yyyy') })
foreach ($c in @(Get-CimInstance Win32_Processor)) { Add-A cpu $c.Name $c.NumberOfCores $c.NumberOfLogicalProcessors $c.MaxClockSpeed $c.SocketDesignation }
$ma = Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1; Add-A mem (Gb ($os.TotalVisibleMemorySize * 1KB)) (Gb (($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) * 1KB)) $ma.MemoryDevices (Gb ($(if ($ma.MaxCapacityEx) { $ma.MaxCapacityEx } else { $ma.MaxCapacity }) * 1KB))
foreach ($m in @(Get-CimInstance Win32_PhysicalMemory)) { Add-A ram ("$($m.BankLabel) $($m.DeviceLocator)") (Gb $m.Capacity) $m.ConfiguredClockSpeed $m.Speed $m.SMBIOSMemoryType $m.Manufacturer $m.PartNumber $m.SerialNumber }
$vr = @(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*')
foreach ($v in @(Get-CimInstance Win32_VideoController | Where-Object { $_.PNPDeviceID -like 'PCI*' } | Select-Object -First 4)) { $q = ($vr | Where-Object { $_.DriverDesc -eq $v.Name } | Select-Object -First 1).'HardwareInformation.qwMemorySize'; Add-A gpu $v.Name $v.DriverVersion $(if ($q) { Gb $q }) $(if ($v.CurrentHorizontalResolution) { "$($v.CurrentHorizontalResolution)x$($v.CurrentVerticalResolution) $($v.CurrentRefreshRate)Hz" }) }
$pd = @(Get-PhysicalDisk); $map = @{}; foreach ($l in @(Get-CimInstance Win32_LogicalDiskToPartition)) { $map[$l.Antecedent.DeviceID] = $l.Dependent.DeviceID }
$ld = @(Get-CimInstance Win32_LogicalDisk); $pt = @(Get-CimInstance Win32_DiskPartition | Sort-Object DiskIndex, Index)
foreach ($d in @(Get-CimInstance Win32_DiskDrive | Sort-Object Index | Select-Object -First 8)) { $p = $pd | Where-Object { "$($_.DeviceId)" -eq "$($d.Index)" } | Select-Object -First 1; Add-A disk $d.Index $d.Model (Gb $d.Size) $(if ("$($p.MediaType)" -match 'SSD|HDD') { $p.MediaType }) $p.BusType $p.HealthStatus $d.SerialNumber
  foreach ($x in @($pt | Where-Object { $_.DiskIndex -eq $d.Index })) { $n = $map[$x.DeviceID]; $v = $ld | Where-Object { $n -and $_.DeviceID -eq $n } | Select-Object -First 1; Add-A part $d.Index $n $v.VolumeName $v.FileSystem (Gb $x.Size) $(if ($v) { Gb $v.FreeSpace }) } }
foreach ($m in @(Get-CimInstance -Namespace root\wmi WmiMonitorID | Select-Object -First 4)) { Add-A mon (-join ($m.UserFriendlyName | Where-Object { $_ } | ForEach-Object { [char]$_ })) (-join ($m.SerialNumberID | Where-Object { $_ } | ForEach-Object { [char]$_ })) }
$ip = @(Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.IPEnabled }); foreach ($n in @(Get-CimInstance Win32_NetworkAdapter | Where-Object { $_.PNPDeviceID -match '^(PCI|USB)\\' -and $_.MACAddress } | Select-Object -First 4)) { $a = $ip | Where-Object { $_.Index -eq $n.Index } | Select-Object -First 1; Add-A net $n.Name $n.MACAddress (@($a.IPAddress | Where-Object { $_ -match '^\d+\.' }) -join ' ') $(if ($a -and $n.Speed) { [math]::Round($n.Speed / 1e6) }) }
$sys = '^(svchost|csrss|smss|wininit|winlogon|services|lsass|LsaIso|System|Idle|Registry|Secure System|Memory Compression|fontdrvhost|dwm|explorer|conhost|spoolsv|MsMpEng|NisSrv|MpDefenderCoreService|SecurityHealthService|SearchIndexer|WUDFHost|audiodg|dllhost|WmiPrvSE|sihost|taskhostw|RuntimeBroker|TrustedInstaller|TiWorker|ctfmon|powershell|wlanext|dasHost|SgrmBroker|vmms|vmcompute|MoUsoCoreWorker|uhssvc|TextInputHost|SearchProtocolHost|SearchFilterHost|AggregatorHost|OpenConsole|Defender\w+|DynamicDependencyLifetimeManagerShadow|ShellExperienceHost|StartMenuExperienceHost|SearchApp|SearchHost|ApplicationFrameHost|SystemSettings|LockApp|backgroundTaskHost|CompPkgSrv|smartscreen)$'
$win = "$env:SystemRoot\*"; $pp = @(Get-Process | Where-Object { $_.ProcessName -notmatch $sys -and ($_.MainWindowHandle -ne 0 -or -not $_.Path -or $_.Path -notlike $win) } | Group-Object ProcessName | ForEach-Object { New-Object PSObject -Property @{ N = $_.Name; M = [math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB); W = [int](@($_.Group | Where-Object { $_.MainWindowHandle -ne 0 }).Count -gt 0) } } | Sort-Object @{ Expression = 'W'; Descending = $true }, @{ Expression = 'M'; Descending = $true })
$t = @("A|run|$($pp.Count)") + @($pp | ForEach-Object { '|' + ($_.N -replace '[|=\r\n]', ' ') + '=' + $_.M + '=' + $_.W }); $s = ($out -join [char]10) + [char]10; $n = $t.Count
do { $m = New-Object IO.MemoryStream; $g = New-Object IO.Compression.GZipStream $m, ([IO.Compression.CompressionMode]::Compress); $y = [Text.Encoding]::UTF8.GetBytes($s + (-join $t[0..($n - 1)])); $g.Write($y, 0, $y.Length); $g.Close(); $o = [Convert]::ToBase64String($m.ToArray()); $n -= 5 } while ($o.Length -gt 3700 -and $n -gt 0)
"PCALL:$o"`;
const DDR = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5' };
const junk = (s) => (/^(to be filled.*|default string|system (serial|product|manufacturer|version).*|not (applicable|specified)|none|unknown|undefined|n\/a|0+|f+|x\.x|123456789\d*)$/i.test(s) ? '' : s);
const nv = (name, v) => (/nvidia/i.test(name) ? v.replace(/\D/g, '').slice(-5).replace(/^(\d{3})(\d\d)$/, '$1.$2') : v);
/** Отчетът като данни за екрана; null, ако отговорът не е такъв. Идва от друг компютър: взима се само каквото е с очаквания вид. */
function parse(log) {
  const m = /^PCALL:([\w+/=]+)/m.exec(String(log || '')); if (!m) return null; let t; try { t = zlib.gunzipSync(Buffer.from(m[1], 'base64'), { maxOutputLength: 200000 }).toString('utf8'); } catch { return null; }
  const R = { os: [], pc: [], board: [], cpu: [], mem: [], ram: [], gpu: [], disk: [], part: [], mon: [], net: [], run: [] }, num = (x) => (Number.isFinite(parseFloat(x)) ? parseFloat(x) : null);
  for (const l of t.split('\n').slice(0, 200)) { const [a, k, ...v] = l.split('|'); if (a === 'A' && Object.hasOwn(R, k)) R[k].push(v.slice(0, 401).map((x) => x.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 120))); } if (!R.os.length) return null;
  const one = (k) => R[k][0] || [], J = (x) => junk(x || ''), [os, pc, b, mem, run] = ['os', 'pc', 'board', 'mem', 'run'].map(one);
  return { os: { name: os[0] || '', ver: os[1] || '', build: os[2] || '', bits: os[3] || '', since: os[4] || '', boot: os[5] || '' }, pc: { host: pc[0] || '', model: [J(pc[1]), J(pc[2])].filter(Boolean).join(' '), sn: J(pc[3]), id: pc[4] || '' }, board: { name: [J(b[0]), J(b[1])].filter(Boolean).join(' '), rev: J(b[2]), sn: J(b[3]), bios: [b[4], b[5]].filter(Boolean).join(' · ') },
    cpu: R.cpu.map((c) => ({ name: c[0] || '', cores: num(c[1]), threads: num(c[2]), mhz: num(c[3]), socket: J(c[4]) })), mem: { all: num(mem[0]), used: num(mem[1]), slots: num(mem[2]), max: num(mem[3]) },
    ram: R.ram.map((r) => ({ slot: r[0] || '', gb: num(r[1]), mhz: num(r[2]) || num(r[3]), rated: num(r[3]), type: DDR[r[4]] || '', by: J(r[5]), part: J(r[6]), sn: J(r[7]) })), gpu: R.gpu.map((g) => ({ name: g[0] || '', drv: nv(g[0] || '', g[1] || ''), gb: num(g[2]), res: g[3] || '' })),
    disk: R.disk.map((d) => ({ i: d[0], name: d[1] || '', gb: num(d[2]), type: [d[3], d[4]].filter(Boolean).join(' '), health: d[5] || '', sn: J(d[6]), parts: R.part.filter((p) => p[0] === d[0]).map((p) => ({ l: p[1] || '', name: p[2] || '', fs: p[3] || '', gb: num(p[4]), free: num(p[5]) })) })),
    mon: R.mon.map((x) => ({ name: x[0] || '', sn: J(x[1]) })).filter((x) => x.name), net: R.net.map((n) => ({ name: (n[0] || '').replace(/ #\d+$/, ''), mac: n[1] || '', ip: n[2] || '', mb: num(n[3]) })),
    run: { n: num(run[0]) || 0, list: run.slice(1).map((x) => x.split('=')).filter((x) => x.length === 3 && x[0]).map((x) => [x[0], num(x[1]) || 0, x[2] === '1']) } };
}
module.exports = { title: '🔎 Pupikes-Club: PC', as: 'user', now: true, script, parse };
