# migrate-bot · bootstrap (Windows) — пуска се НА целевата машина.
# Проверява ресурсите → инсталира само нужното (winget) → разархивира сорса →
# npm ci → Claude Code CLI → Ollama + оптимален локален модел → проверка.
# Нефатално където е възможно; СПИРА чисто при напълно невъзможни случаи.
# Акаунтът НЕ се клонира — влизаш САМ накрая с `claude`.
param(
  [string]$From = "",
  [string]$Dest = "$env:USERPROFILE\kcy-ecosystem",
  [switch]$DryRun
)
$ErrorActionPreference = 'Continue'
$HereDir = Split-Path -Parent $MyInvocation.MyCommand.Path
function Say($m){ Write-Host $m }
function Die($m){ Write-Host "⛔ $m" -ForegroundColor Red; exit 2 }
function Run($cmd){ if($DryRun){ Write-Host "   [dry-run] $cmd" } else { Invoke-Expression $cmd } }
function Have($c){ [bool](Get-Command $c -ErrorAction SilentlyContinue) }

Say "== migrate-bot bootstrap (цел, Windows) =="

# 1) Ресурси
$probePs = Join-Path $HereDir 'probe.ps1'
if(-not (Test-Path $probePs)){ Die "липсва probe.ps1 до bootstrap (разархивира ли се kit-ът?)" }
# MIGRATE_PROBE_OVERRIDE: само за тест — подава готов probe JSON вместо реалния.
if($env:MIGRATE_PROBE_OVERRIDE){ $PROBE = $env:MIGRATE_PROBE_OVERRIDE } else { $PROBE = & powershell -ExecutionPolicy Bypass -File $probePs }
Say "Ресурси: $PROBE"
$p = $null; try { $p = $PROBE | ConvertFrom-Json } catch { Die "probe даде невалиден JSON" }

# ── Твърди гейтове (напълно невъзможно) ──
if([int]$p.disk_free_gb -lt 3){ Die "Недостатъчен диск ($($p.disk_free_gb) GB) — трябват ≳3 GB само за сорса." }
if(($p.online -eq $false) -and ($p.has_node -eq $false)){ Die "Офлайн И без Node.js — не мога да сваля/инсталирам Node. Донеси Node офлайн или дай интернет." }

# 2) winget наличен?
$WG = Have 'winget'
Say "winget: $(if($WG){'да'}else{'липсва — инсталирай App Installer от Microsoft Store'})"
function WinInstall($id){ if($WG){ Run "winget install -e --id $id --accept-source-agreements --accept-package-agreements" } else { Say "  ! инсталирай ръчно: $id" } }

# 3) Node (20+), git
$needNode = $false
if($p.has_node -eq $false){ $needNode = $true }
elseif($p.node_ver -and ([int]($p.node_ver.Split('.')[0]) -lt 20)){ $needNode = $true; Say "Node $($p.node_ver) е стар — ъпгрейд." }
if($needNode){ Say "Инсталирам Node LTS…"; WinInstall 'OpenJS.NodeJS.LTS' }
if(-not (Have 'git')){ Say "git…"; WinInstall 'Git.Git' }
# build tools за native npm модули (по избор; node-gyp иска VS Build Tools)
if(-not $DryRun -and -not (Have 'node')){
  # освежи PATH в текущата сесия след инсталация
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User')
}
if(-not (Have 'node') -and -not $DryRun){ Die "Node не се инсталира (рестартирай терминала за PATH и пусни пак). Claude Code го изисква." }

# 4) План (имаме Node) — модел + контекст
$MODEL = ''; $CTX = '8192'
$planMjs = Join-Path $HereDir 'plan.mjs'
if((Have 'node') -and (Test-Path $planMjs)){
  try { $MODEL = ($PROBE | & node $planMjs --field local_ai.model) } catch {}
  try { $c = ($PROBE | & node $planMjs --field local_ai.num_ctx); if($c){ $CTX = $c } } catch {}
}
Say "Локален ИИ модел по ресурси: $(if($MODEL){$MODEL}else{'(няма — малко памет)'})"

# 5) Разархивирай сорса (tar е наличен в Windows 10+)
if($From -ne ''){
  if(-not (Test-Path $From)){ Die "Няма архив: $From" }
  Say "Разархивирам сорса → $Dest"; Run "New-Item -ItemType Directory -Force -Path '$Dest' | Out-Null"; Run "tar -xzf '$From' -C '$Dest'"
} else {
  $Dest = (Resolve-Path (Join-Path $HereDir '..\..')).Path; Say "Ползвам наличния сорс: $Dest"
}

# 6) Зависимости на проекта
if(Test-Path (Join-Path $Dest 'package.json')){
  Say "npm ci (зависимости)…"; Push-Location $Dest; Run "npm ci"; if($LASTEXITCODE -ne 0){ Run "npm install" }; Pop-Location
} else { Say "  ! няма package.json в $Dest — пропускам npm" }

# 7) Claude Code CLI („ботът")
Say "Claude Code CLI…"; Run "npm install -g @anthropic-ai/claude-code"

# 8) Локален ИИ (безплатен, офлайн, без лимити)
if($MODEL){
  if(-not (Have 'ollama')){ Say "Ollama…"; WinInstall 'Ollama.Ollama'
    if(-not $DryRun){ $env:Path = [System.Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path','User') } }
  if((Have 'ollama') -or $DryRun){
    Say "Дърпам модела $MODEL (еднократно)…"; Run "ollama pull $MODEL"
    $mf = Join-Path $env:TEMP 'kcy-local.Modelfile'
    if(-not $DryRun){ "FROM $MODEL`nPARAMETER num_ctx $CTX" | Set-Content -Encoding ascii $mf }
    Run "ollama create kcy-local -f '$mf'"
    Say "  Локален ИИ готов: пусни го с  ollama run kcy-local"
  } else { Say "  ! Ollama не се инсталира — Claude Code работи, локалният асистент липсва" }
} else { Say "Локален модел пропуснат (малко памет). Claude Code пак работи." }

# 9) Проверка
Say ""; Say "== Проверка =="
$okb = $true
if(Have 'node'){ Say "  + node $(node -v)" } else { Say "  x node"; $okb = $false }
if(Have 'git'){ Say "  + git" } else { Say "  ! git липсва" }
if(Have 'claude'){ Say "  + claude" } else { Say "  x claude"; $okb = $false }
if(Have 'ollama'){ Say "  + ollama" } else { Say "  ! ollama липсва (ок, ако памет е малко)" }
Say ""
if($okb -or $DryRun){
  Say "+ Готово. Сега влез в акаунта си САМ:  cd '$Dest' ; claude"
  Say "  (ключове/логин ги въвеждаш ТИ, на място — нищо не е клонирано.)"
} else { Die "Нещо липсва (виж x горе). Рестартирай терминала (PATH) и пусни пак — скриптът е идемпотентен." }
