#!/bin/bash
# Version: 1.0253
# Точка 15: пуска Tailscale на сървъра с готовия server/11-setup-tailscale.sh (първо дава правото за него с 03, както точки 87 и 114; включва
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
SSH=(ssh -o ConnectTimeout=30 -o ServerAliveInterval=15 -p "$PORT"); D=/var/www/deploy/deploy-scripts/server
echo -e "${CYAN}  [1/3] Обновявам скриптовете на сървъра…${NC}"
for f in 03-kcy-admin-sudo.sh 11-setup-tailscale.sh; do
    tr -d '\r' < "deploy-scripts/server/$f" | "${SSH[@]}" "$USR@$HOST" "mkdir -p '$D' && cat > '$D/$f.new' && bash -n '$D/$f.new' && chmod 755 '$D/$f.new' && mv -f '$D/$f.new' '$D/$f'" \
        || { echo -e "${RED}✗ няма връзка със сървъра или $f не се записа${NC}"; exit 1; }
done
echo -e "${CYAN}  [2/3] Пускам Tailscale там. Покаже ли се връзка https://login.tailscale.com/… отвори я и потвърди.${NC}"
"${SSH[@]}" -t "$USR@$HOST" "sudo '$D/03-kcy-admin-sudo.sh' >/dev/null || { echo '✗ правата на сървъра (03) не се обновиха'; exit 1; }; sudo '$D/11-setup-tailscale.sh'" || { echo -e "${RED}✗ Tailscale на сървъра не тръгна — причината е горе${NC}"; exit 1; }
echo -e "${CYAN}  [3/3] Проверявам от този компютър ($TS)…${NC}"
for i in 1 2 3 4 5 6; do
    if timeout 6 bash -c "exec 3<>/dev/tcp/$TS/$PORT" 2>/dev/null; then echo -e "${GREEN}✓ Сървърът отговаря през Tailscale. Качванията вече минават оттам.${NC}"; exit 0; fi
    sleep 4
done
echo -e "${YELLOW}⚠ Tailscale на сървъра е пуснат, но оттук още не отговаря. Виж дали Tailscale върви и на този компютър.${NC}"; exit 1
