# Version: 1.0252
# Пуска скрипт в отделен PowerShell. Връща изходния код и последния текст; след $min минути го спира.
function Invoke-Club([string]$text, [string]$dir, [int]$min) {
  $u = New-Object Text.UTF8Encoding $true
  $b = Join-Path $dir 'body.ps1'; $w = Join-Path $dir 'wrap.ps1'; $o = Join-Path $dir 'out.txt'; $e = Join-Path $dir 'err.txt'
  [IO.File]::WriteAllText($b, $text, $u)
  [IO.File]::WriteAllText($w, @'
param($body)
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}
$ProgressPreference = 'SilentlyContinue'; $ErrorActionPreference = 'Stop'; $global:LASTEXITCODE = 0
try { & $body | Out-String -Stream -Width 200 } catch { 'ERROR: ' + $_; exit 1 }
exit $global:LASTEXITCODE
'@, $u)
  $i = Join-Path $dir 'in.txt'; [IO.File]::WriteAllText($i, '')      # празен вход: програма, която пита нещо, не чака вечно
  $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $p = Start-Process $ps -ArgumentList ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $w + '" "' + $b + '"') -WorkingDirectory $dir -WindowStyle Hidden -RedirectStandardInput $i -RedirectStandardOutput $o -RedirectStandardError $e -PassThru
  $null = $p.Handle; $late = -not $p.WaitForExit($min * 60000); if ($late) { & "$env:SystemRoot\System32\taskkill.exe" /PID $p.Id /T /F | Out-Null; $p.WaitForExit(5000) | Out-Null }
  $t = ''; foreach ($f in $o, $e) { try { $s = New-Object IO.FileStream $f, 'Open', 'Read', 'ReadWrite'; $r = New-Object IO.StreamReader $s, ([Text.Encoding]::UTF8); $t += $r.ReadToEnd(); $r.Close() } catch {} }
  $t = $t.Trim(); if ($t.Length -gt 4000) { $t = $t.Substring($t.Length - 4000) }
  $c = 1; if (-not $late) { $c = $p.ExitCode }
  return @{ code = $c; late = $late; log = $t }
}
function Save-Club($o, [string]$file) { [IO.File]::WriteAllText("$file.tmp", (ConvertTo-Json $o -Compress), (New-Object Text.UTF8Encoding $false)); if (Test-Path -LiteralPath $file) { [IO.File]::Delete($file) }; [IO.File]::Move("$file.tmp", $file) }
