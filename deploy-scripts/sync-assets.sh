#!/bin/bash
# Version: 1.0204
##############################################################################
# KCY — Прехвърли САМО АСЕТИ (public/assets: видеа, картинки, css).
# Един скрипт: пита сървър → качва архив → overlay на /var/www/html/assets.
# БЕЗ рестарт (nginx сервира статично), БЕЗ реконфигурация.
#   ./deploy-scripts/sync-assets.sh [target]
##############################################################################
trap 'echo ""; echo "Натисни Enter за затваряне..."; read DUMMY' EXIT

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
# Прекъсваемо изчакване между мрежови опити (Ctrl+D = спри, Enter = веднага). Fallback: sleep.
. "$SCRIPT_DIR/lib/net-retry.sh" 2>/dev/null || true
command -v net_wait >/dev/null 2>&1 || net_wait() { sleep "${1:-15}"; return 0; }
cd "$PROJECT_ROOT"

RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
STAGING="/var/www/deploy"
PROJECT_DIR="/var/www/kcy-ecosystem"
REMOTE_SCRIPT="${PROJECT_DIR}/deploy-scripts/server/15-sync-assets.sh"

[ -d public/assets ] || { echo -e "${RED}Няма public/assets в проекта${NC}"; exit 1; }

# ── избор на target ──
[ -f .deploy-targets ] && source .deploy-targets
list_targets() { [ -f .deploy-targets ] && grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u; }

SERVER=""; USER=""; PORT=""
TNAME="$1"
if [ -z "$TNAME" ]; then
    echo ""; echo "  На кой сървър да прехвърля АСЕТИТЕ (видеа/картинки/css)?"
    IDX=1; declare -a ARR=()
    for t in $(list_targets); do
        sv="TARGET_${t}_SERVER"; lv="TARGET_${t}_LABEL"; pv="TARGET_${t}_PORT"
        echo "    $IDX) $t — ${!lv:-$t} (${!sv}:${!pv})"; ARR[$IDX]="$t"; IDX=$((IDX+1))
    done
    echo "    $IDX) custom (ръчно server/user/port)"; CI=$IDX
    echo ""; read -p "  Избери [1-${IDX}]: " PICK
    if [ "$PICK" = "$CI" ]; then
        read -p "  Server: " SERVER; read -p "  User: " USER; read -p "  Port: " PORT
    elif [ -n "${ARR[$PICK]}" ]; then TNAME="${ARR[$PICK]}"
    else echo "Отказано"; exit 0; fi
fi
if [ -n "$TNAME" ] && [ -z "$SERVER" ]; then
    sv="TARGET_${TNAME}_SERVER"; uv="TARGET_${TNAME}_USER"; pv="TARGET_${TNAME}_PORT"
    SERVER="${!sv}"; USER="${!uv}"; PORT="${!pv}"
fi
[ -z "$SERVER" ] && { echo "Няма сървър"; exit 1; }
USER="${USER:-deploy}"; PORT="${PORT:-2222}"
# лилав завършващ надпис при успех (prod→production, vm→virtual machine, друго→IP/хоста)
source "$(dirname "$0")/lib/banner.sh" 2>/dev/null && arm_done_banner "$TNAME" "$SERVER"

if ! timeout 3 bash -c "exec 3<>/dev/tcp/${SERVER}/${PORT}" 2>/dev/null; then
    for p in 22 2222; do timeout 3 bash -c "exec 3<>/dev/tcp/${SERVER}/${p}" 2>/dev/null && { PORT="$p"; break; }; done
fi
SSH="ssh -o ConnectTimeout=90 -o ServerAliveInterval=30 -p ${PORT}"
SCP="scp -o ConnectTimeout=90 -P ${PORT}"

echo ""; echo -e "  Target:  ${GREEN}${USER}@${SERVER}:${PORT}${NC}"
echo -e "  Режим:   ${GREEN}само АСЕТИ${NC} (public/assets), overlay, без рестарт"
echo ""

# ── архив само с public/assets (БЕЗ raw оригиналите — те са source, не за сървъра) ──
TAR="${HOME}/kcy-assets-$(date +%Y%m%d-%H%M%S).tar.gz"
echo -e "${YELLOW}[1/3] Архивиране на public/assets (без raw)...${NC}"
echo -e "  ${CYAN}работна папка: $PROJECT_ROOT${NC}"
# покажи примерен файл — за да видиш ТОЧНО какво се качва (размер = коя версия)
_smpl="public/assets/animations/Duel/Closes-Attacks/right-swordsman-Walks-StrikeButcher-StrikeTop-Mellee/right-swordsman-idle.webm"
[ -f "$_smpl" ] && echo -e "  ${CYAN}пример (right-swordsman-idle): $(du -h "$_smpl" | cut -f1) — $(date -r "$_smpl" '+%H:%M' 2>/dev/null)${NC}"
_APPEXC=""
if [ -n "${KCY_APPS_ONLY:-}" ]; then
    _APPEXC="$(mktemp 2>/dev/null || echo "$HOME/.kcy-appexc.$$")"
    bash deploy-scripts/lib/app-excludes.sh > "$_APPEXC" 2>/dev/null || true
    echo -e "  ${CYAN}Асети ограничени до приложения: ${KCY_APPS_ONLY} (споделените асети пак се качват)${NC}"
fi
tar -czf "$TAR" ${_APPEXC:+--exclude-from=$_APPEXC} --exclude='public/assets/animations/raw' public/assets || { echo -e "${RED}tar се провали${NC}"; exit 1; }
echo -e "  ${GREEN}✓ $(du -h "$TAR" | cut -f1)${NC}"

# ── качване ──
echo -e "${YELLOW}[2/3] Качване...${NC}"
# Опитваме докато успеем или Ctrl+C (KCY_NET_MAX_ATTEMPTS=N за CI/краен брой).
_NET_MAX="${KCY_NET_MAX_ATTEMPTS:-0}"; _a=0; _mkok=0
while :; do
    _a=$((_a+1)); $SSH -n "${USER}@${SERVER}" "mkdir -p ${STAGING}" && { _mkok=1; break; }
    [ "$_NET_MAX" -gt 0 ] && [ "$_a" -ge "$_NET_MAX" ] && break
    echo -e "  ${YELLOW}няма достъп до ${STAGING} (опит ${_a}) — пак след 15с… (Ctrl+C/Ctrl+D за спиране)${NC}"; net_wait 15; [ $? -eq 2 ] && break
done
[ "$_mkok" = 1 ] || { echo -e "${RED}няма достъп до ${STAGING}${NC}"; rm -f "$TAR"; exit 1; }
REMOTE_TAR="${STAGING}/$(basename "$TAR")"
OK=false; a=0
while :; do
    a=$((a+1)); $SCP "$TAR" "${USER}@${SERVER}:${REMOTE_TAR}" && { OK=true; break; }
    [ "$_NET_MAX" -gt 0 ] && [ "$a" -ge "$_NET_MAX" ] && break
    echo "  опит $a неуспешен, чакам 15с… (Ctrl+C/Ctrl+D за спиране)"; net_wait 15; [ $? -eq 2 ] && break
done
$OK || { echo -e "${RED}scp се провали${NC}"; rm -f "$TAR"; exit 1; }
echo -e "  ${GREEN}✓ Качено${NC}"

# ── активиране ──
# 15-sync-assets.sh вече е инсталиран на сървъра и е whitelist-нат. Подаваме архива.
echo -e "${YELLOW}[3/3] Прилагане на сървъра (overlay в /var/www/html/assets)...${NC}"
ssh -t -o ConnectTimeout=90 -p ${PORT} "${USER}@${SERVER}" "sudo ${REMOTE_SCRIPT} '${REMOTE_TAR}'"
RC=$?
rm -f "$TAR"
echo ""
if [ $RC -eq 0 ]; then
    echo -e "${GREEN}✓ ГОТОВО — асетите са прехвърлени. Рестарт не е нужен.${NC}"
else
    echo -e "${RED}✗ Сървърната стъпка върна грешка (${RC}).${NC}"
    echo ""
    echo -e "${YELLOW}═══════════════════════════════════════════════════════════════════${NC}"
    echo -e "${YELLOW}  Ако грешката е 'sudo: a password is required' — нормално е${NC}"
    echo -e "${YELLOW}  при ПЪРВО ползване. Прехвърлянето на асети още не е${NC}"
    echo -e "${YELLOW}  разрешено без парола на сървъра. Направи това ВЕДНЪЖ:${NC}"
    echo -e "${YELLOW}═══════════════════════════════════════════════════════════════════${NC}"
    echo ""
    echo -e "  ${CYAN}1)${NC} Пусни ${GREEN}опция 4 (Deploy проекта) → prod${NC}"
    echo -e "     Това качва новите deploy-scripts/ на сървъра"
    echo -e "     (вкл. сорс, асети и обновените sudo права)."
    echo ""
    echo -e "  ${CYAN}2)${NC} После пусни ${GREEN}опция 30 (Update sudoers на сървъра)${NC}."
    echo ""
    echo -e "  ${CYAN}3)${NC} След това пусни пак ${GREEN}опция 6 (Прехвърли само АСЕТИ)${NC} — вече без парола."
    echo ""
fi
