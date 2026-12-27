# Version: 1.0252
# В залата: изпълнява командите на клуба с права SYSTEM. Стои в Program Files, където само администратор пише.
# Всеки на компютъра може да остави файл в in\, затова подписът, кодът, срокът и „само веднъж“ се проверяват тук, не в клиентската програма.
param([string]$Base = $PSScriptRoot, [int]$Minutes = 120)
$ErrorActionPreference = 'Stop'
. (Join-Path $Base 'core.ps1')
$cfg = [IO.File]::ReadAllText("$Base\runner.json") | ConvertFrom-Json
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider; $rsa.PersistKeyInCsp = $false
$rsa.FromXmlString("<RSAKeyValue><Modulus>$($cfg.mod)</Modulus><Exponent>$($cfg.exp)</Exponent></RSAKeyValue>")
$in = "$Base\in"; $out = "$Base\out"; $work = "$Base\work"; $done = "$Base\done.txt"
# Прекъснато от спиране на тока или рестарт
foreach ($d in Get-ChildItem -LiteralPath $work -Directory) { if (-not (Test-Path -LiteralPath "$out\$($d.Name).json")) { Save-Club @{ job = $d.Name; code = 1; late = $false; log = 'INTERRUPTED' } "$out\$($d.Name).json" }; Remove-Item -LiteralPath $d.FullName -Recurse -Force -ErrorAction SilentlyContinue }
Get-ChildItem -LiteralPath $out -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } | Remove-Item -Force -ErrorAction SilentlyContinue
$idle = 0
while ($idle -lt 3) {
  $files = @(Get-ChildItem -LiteralPath $in -File -Filter '*.json' | Sort-Object LastWriteTime)
  if (-not $files.Count) { $idle++; Start-Sleep -Seconds 1; continue }
  $idle = 0
  foreach ($f in $files) {
    $j = $null
    try {
      if ($f.Length -gt 1MB) { throw 'size' }
      $m = [IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json; $b = [Convert]::FromBase64String($m.p)
      if (-not $rsa.VerifyData($b, 'SHA256', [Convert]::FromBase64String($m.sig))) { throw 'sign' }
      $j = [Text.Encoding]::UTF8.GetString($b) | ConvertFrom-Json
    } catch { if ($f.LastWriteTime -gt (Get-Date).AddSeconds(-5)) { Start-Sleep -Milliseconds 500; continue } }        # може още да се записва
    Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
    if (-not $j -or $j.v -ne 1 -or $j.code -cne $cfg.code -or $j.as -cne 'admin' -or $j.job -notmatch '^[\w-]{3,60}$') { continue }
    $res = "$out\$($j.job).json"
    if ((Test-Path -LiteralPath $done) -and ([IO.File]::ReadAllLines($done) -ccontains $j.job)) { continue }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($now -ge $j.exp -or ($cfg.until -and $now -ge $cfg.until) -or $now -le ($j.exp - 172800000)) { Save-Club @{ job = $j.job; code = 1; late = $false; log = 'CLOCK' } $res; continue }
    [IO.File]::AppendAllText($done, "$($j.job)`r`n"); $d = "$work\$($j.job)"; New-Item -ItemType Directory $d | Out-Null
    try { $r = Invoke-Club $j.script $d $Minutes } catch { $r = @{ code = 1; late = $false; log = "$_" } }
    $r.job = $j.job; Save-Club $r $res; Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue
  }
}
