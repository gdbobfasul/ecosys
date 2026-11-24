#!/usr/bin/env bash
# migrate-bot · probe (Linux/macOS/Git-Bash) — печата JSON с ресурсите на ТАЗИ машина.
# Пуска се НА целевия компютър (директно, или по SSH от migrate.sh), за да се реши
# какво да се пренесе и какъв локален ИИ модел е оптимален.
set +e
os="linux"; case "$(uname -s 2>/dev/null)" in Darwin) os="macos";; MINGW*|MSYS*|CYGWIN*) os="windows";; esac
arch="$(uname -m 2>/dev/null || echo unknown)"
cores="$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || echo 1)"

ram_gb=0
if [ -r /proc/meminfo ]; then
  ram_kb=$(awk '/MemTotal/{print $2}' /proc/meminfo 2>/dev/null); [ -n "$ram_kb" ] && ram_gb=$(( (ram_kb+524288)/1048576 ))
elif command -v sysctl >/dev/null 2>&1; then
  ram_b=$(sysctl -n hw.memsize 2>/dev/null || echo 0); ram_gb=$(( ram_b/1073741824 ))
fi

df_gb=$(df -k "$HOME" 2>/dev/null | awk 'NR==2{print int($4/1048576)}'); [ -z "$df_gb" ] && df_gb=0

gpu="none"; vram_gb=0
if command -v nvidia-smi >/dev/null 2>&1; then
  gpu="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1 | tr -d '\r' | sed 's/"//g')"
  vram_mb="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | head -1 | tr -dc '0-9')"
  [ -n "$vram_mb" ] && vram_gb=$(( vram_mb/1024 ))
elif [ "$os" = "macos" ]; then
  gpu="Apple GPU (unified)"; vram_gb=$ram_gb   # Apple Silicon ползва споделена памет
fi
[ -z "$gpu" ] && gpu="none"

have(){ command -v "$1" >/dev/null 2>&1 && echo true || echo false; }
node_ver="$(node -v 2>/dev/null | sed 's/^v//' | tr -d '\r')"
online=false
if command -v curl >/dev/null 2>&1; then curl -fsS -m 6 https://registry.npmjs.org/ >/dev/null 2>&1 && online=true
elif command -v wget >/dev/null 2>&1; then wget -q -T6 -O- https://registry.npmjs.org/ >/dev/null 2>&1 && online=true; fi

printf '{"os":"%s","arch":"%s","cpu_cores":%s,"ram_gb":%s,"disk_free_gb":%s,"gpu":"%s","vram_gb":%s,"has_node":%s,"node_ver":"%s","has_git":%s,"has_npm":%s,"has_ollama":%s,"online":%s}\n' \
  "$os" "$arch" "${cores:-1}" "${ram_gb:-0}" "${df_gb:-0}" "${gpu:-none}" "${vram_gb:-0}" \
  "$(have node)" "${node_ver:-}" "$(have git)" "$(have npm)" "$(have ollama)" "$online"
