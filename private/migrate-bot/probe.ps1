# migrate-bot · probe (Windows) — печата JSON с ресурсите на ТАЗИ машина.
# Пуска се НА целевия компютър, за да се реши какво да се пренесе и какъв локален ИИ е оптимален.
$ErrorActionPreference = 'SilentlyContinue'
$os   = 'windows'
$arch = $env:PROCESSOR_ARCHITECTURE
$cs   = Get-CimInstance Win32_ComputerSystem
$cores= [int]$cs.NumberOfLogicalProcessors
$ram  = [int][math]::Round($cs.TotalPhysicalMemory / 1GB)
$sys  = $env:SystemDrive.TrimEnd(':')
$disk = [int][math]::Round((Get-PSDrive -Name $sys).Free / 1GB)

$gpu='none'; $vram=0
try {
  $g = Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1
  if ($g) { $gpu = $g.Name; $vram = [int][math]::Round($g.AdapterRAM / 1GB) }
} catch {}
# AdapterRAM е ненадежден за карти >4GB (32-битов) → nvidia-smi дава точната стойност
try {
  $v = (& nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1)
  if ($v) { $vram = [int][math]::Round([double]($v -replace '[^\d]','') / 1024) }
} catch {}
if (-not $gpu) { $gpu = 'none' }

function Have($c) { if (Get-Command $c -ErrorAction SilentlyContinue) { 'true' } else { 'false' } }
$node = ''
try { $node = ((& node -v) -replace '^v','').Trim() } catch {}
$online = 'false'
try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 6 'https://registry.npmjs.org/' -ErrorAction Stop | Out-Null; $online = 'true' } catch {}

# ръчно сглобен JSON (без зависимости), екранирани кавички за имена на GPU
$gpuEsc = ($gpu -replace '"','').Trim()
Write-Output ("{""os"":""$os"",""arch"":""$arch"",""cpu_cores"":$cores,""ram_gb"":$ram,""disk_free_gb"":$disk,""gpu"":""$gpuEsc"",""vram_gb"":$vram,""has_node"":$(Have node),""node_ver"":""$node"",""has_git"":$(Have git),""has_npm"":$(Have npm),""has_ollama"":$(Have ollama),""online"":$online}")
