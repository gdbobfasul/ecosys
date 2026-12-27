# Version: 1.0252
# Разрешението в залата (едно „Да“ на компютър). $Base, $Files (име → base64) и $Json ги слага client/run.cjs отпред.
$ErrorActionPreference = 'Stop'
$task = 'PupikesClubRunner'
Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
foreach ($d in $Base, "$Base\in", "$Base\out", "$Base\work") { New-Item -ItemType Directory -Force $d | Out-Null }
$ic = "$env:SystemRoot\System32\icacls.exe"
& $ic "$Base\work" /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null; if ($LASTEXITCODE) { exit 1 }
& $ic "$Base\in" /grant '*S-1-5-32-545:(WD)' | Out-Null; if ($LASTEXITCODE) { exit 1 }              # другите само оставят файл, не пипат чуждите
foreach ($n in $Files.Keys) { [IO.File]::WriteAllBytes("$Base\$n", [Convert]::FromBase64String($Files[$n])) }
$ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$a = New-ScheduledTaskAction -Execute $ps -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $Base + '\runner.ps1"')
$p = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances Queue -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName $task -Action $a -Principal $p -Settings $s -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null
$c = New-Object -ComObject Schedule.Service; $c.Connect()
$c.GetFolder('\').GetTask($task).SetSecurityDescriptor('D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;GRGX;;;AU)', 0)    # клиентската програма може само да я пусне
[IO.File]::WriteAllText("$Base\runner.json", $Json, (New-Object Text.UTF8Encoding $false))                  # последно: значи всичко е сложено
exit 0
