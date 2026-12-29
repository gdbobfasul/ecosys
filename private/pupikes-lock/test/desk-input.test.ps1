# Чете ли услугата мястото на клика вярно на български, руски и киргизки Windows (число и текст). Мишката не се пипа.
param([string]$Exe = "$PSScriptRoot\..\..\pupikes-desk\service-winlogon\PupikesDeskService.exe")
Add-Type -AssemblyName System.Web.Extensions
$m = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes((Resolve-Path $Exe))).GetType('PupikesDesk.Agent').GetMethod('Dbl', [Reflection.BindingFlags]'NonPublic,Static')
$bad = 0
foreach ($c in 'en-US', 'bg-BG', 'ru-RU', 'ky-KG', 'de-DE') {
  [Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::GetCultureInfo($c)
  $d = (New-Object Web.Script.Serialization.JavaScriptSerializer).Deserialize('{"a":0.25,"b":"0.25","c":13,"d":1,"e":0.123456789012345}', [Collections.Generic.Dictionary[string, object]])
  foreach ($x in @('a', 0.25), @('b', 0.25), @('c', 13), @('d', 1), @('e', 0.123456789012345), @('none', 0)) { $r = $m.Invoke($null, @($d, $x[0])); if ([Math]::Abs($r - $x[1]) -gt 1e-9) { $bad++; "BAD $c $($x[0]) = $r" } }
}
if ($bad) { exit 1 }; 'OK'
