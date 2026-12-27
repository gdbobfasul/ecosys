#!/bin/bash
# Version: 1.0253
# Точка 15: пуска Tailscale на сървъра с готовия server/11-setup-tailscale.sh (инсталира го, ако липсва; включва
# услугата, също и след рестарт; при нужда показва връзка за вход) и проверява оттук дали сървърът отговаря.
#   tailscale-on.sh [prod|vm]
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
[ -f .deploy-targets ] && . ./.deploy-targets
W="$1"
if [ -z "$W" ]; then
    echo ""; echo "  На коя машина да пусна Tailscale?"
    echo "    1) сървърът на сайта (ams-chat)  [по подразбиране]"
    echo "    2) виртуалната машина (kcy-srv) — трябва да е включена и в същата мрежа"
    read -r -p "  Избери [1-2, Enter=1]: " W; case "${W:-1}" in 1) W=prod ;; 2) W=vm ;; *) echo "  Отказано"; exit 0 ;; esac
fi
# Влиза се по обикновения адрес: през Tailscale няма как, щом е спрян.
case "$W" in
    prod) T=prod; TS="$TARGET_prodts_SERVER" ;;
    vm)   T=vmlan; TS="$TARGET_vm_SERVER" ;;
    *) echo -e "${RED}✗ непозната машина: $W${NC}"; exit 2 ;;
esac
s="TARGET_${T}_SERVER"; u="TARGET_${T}_USER"; p="TARGET_${T}_PORT"; HOST="${!s}"; USR="${!u:-deploy}"; PORT="${!p:-2222}"
[ -n "$HOST" ] || { echo -e "${RED}✗ няма адрес за $T в .deploy-targets${NC}"; exit 1; }
SSH=(ssh -o ConnectTimeout=30 -o ServerAliveInterval=15 -p "$PORT"); R=/var/www/deploy/deploy-scripts/server/11-setup-tailscale.sh
echo -e "${CYAN}  [1/3] Обновявам скрипта на сървъра…${NC}"
tr -d '\r' < deploy-scripts/server/11-setup-tailscale.sh | "${SSH[@]}" "$USR@$HOST" "mkdir -p '${R%/*}' && cat > '$R.new' && bash -n '$R.new' && chmod 755 '$R.new' && mv -f '$R.new' '$R'" \
    || { echo -e "${RED}✗ няма връзка със сървъра или файлът не се записа${NC}"; exit 1; }
echo -e "${CYAN}  [2/3] Пускам Tailscale там. Покаже ли се връзка https://login.tailscale.com/… отвори я и потвърди.${NC}"
"${SSH[@]}" -t "$USR@$HOST" "sudo '$R'" || { echo -e "${RED}✗ Tailscale на сървъра не тръгна — причината е горе${NC}"; exit 1; }
echo -e "${CYAN}  [3/3] Проверявам от този компютър ($TS)…${NC}"
for i in 1 2 3 4 5 6; do
    if timeout 6 bash -c "exec 3<>/dev/tcp/$TS/$PORT" 2>/dev/null; then echo -e "${GREEN}✓ Сървърът отговаря през Tailscale. Качванията вече минават оттам.${NC}"; exit 0; fi
    sleep 4
done
echo -e "${YELLOW}⚠ Tailscale на сървъра е пуснат, но оттук още не отговаря. Виж дали Tailscale върви и на този компютър.${NC}"; exit 1
