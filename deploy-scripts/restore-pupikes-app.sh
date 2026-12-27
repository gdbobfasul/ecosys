#!/bin/bash
# Version: 1.0252
##############################################################################
# Точка 113 — ВЪЗСТАНОВИ pupikes.app (403/404): каталог + приложения + парола +
# домейни/SSL, без билд и без пълен деплой. Безопасно за повторно пускане.
#   0) SSH ключът на тази машина → ако сървърът не го познава, пита паролата ВЕДНЪЖ
#   1) качва сървърните скриптове в staging (както точка 30)
#   2) sync-apps.sh — каталог + липсващите/променените инсталационни файлове
#   3) подава APK_GATE_USER/PASS от ЛОКАЛНИЯ private/configs/.env → 08-setup-domain.sh
#   4) проверява на живо: сайта, всяко приложение от каталога и паролата
##############################################################################
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.." || exit 1
RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
. "$SCRIPT_DIR/lib/resume.sh"
. "$SCRIPT_DIR/lib/eta.sh"
step() { echo ""; echo -e "${CYAN}━━━ $* ━━━${NC}"; rs_at "$*"; }
die()  { echo -e "${RED}✗ $*${NC}"; exit 1; }

STAGING="/var/www/deploy"
SITE="https://pupikes.app"
KEY="$HOME/.ssh/id_ed25519"
ENV_FILE="private/configs/.env"

[ -f .deploy-targets ] || die "Липсва .deploy-targets"
. ./.deploy-targets
[ -f apk/index.html ] && [ -f apk/catalog.json ] || die "Липсва каталогът apk/index.html / apk/catalog.json"

env_get() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r'; }
GATE_USER="$(env_get APK_GATE_USER)"; GATE_USER="${GATE_USER:-pupikes}"
GATE_PASS="$(env_get APK_GATE_PASS)"
[ -n "$GATE_PASS" ] || die "Няма APK_GATE_PASS в $ENV_FILE (точка 26 от менюто)"

MGR_PASS="$(env_get PUPIKES_MANAGER_DL_PASS)"   # бутоните „Изтегли Pupikes-Manager / Pupikes-Tools"

# Tailscale, ако е пуснат; иначе публичният адрес (същият сървър) — както в sync-apps.sh
TNAME="prodts"; SERVER="$TARGET_prodts_SERVER"; PORT="${TARGET_prodts_PORT:-2222}"
if [ -z "$SERVER" ] || ! timeout 4 bash -c "exec 3<>/dev/tcp/${SERVER}/${PORT}" 2>/dev/null; then
    TNAME="prod"; SERVER="$TARGET_prod_SERVER"; PORT="${TARGET_prod_PORT:-2222}"
fi
[ -n "$SERVER" ] || die "Няма production цел в .deploy-targets"
DEST="deploy@${SERVER}"
OPTS=(-o ConnectTimeout=30 -o ServerAliveInterval=15 -o StrictHostKeyChecking=accept-new)
[ -f "$KEY" ] && OPTS+=(-o IdentitiesOnly=yes -i "$KEY")
key_ok() { ssh -n -o BatchMode=yes "${OPTS[@]}" -p "$PORT" "$DEST" true 2>/dev/null; }

rs_offer 113; rs_begin 113 ""
step "0/4 Достъп до сървъра (${DEST}:${PORT})"
if key_ok; then
    echo -e "  ${GREEN}✓ ключът на тази машина е приет${NC}"
else
    [ -f "$KEY" ] || { mkdir -p "$HOME/.ssh"; ssh-keygen -q -t ed25519 -N "" -f "$KEY"; }
    [ -f "$KEY.pub" ] || ssh-keygen -y -f "$KEY" > "$KEY.pub"
    echo -e "  ${YELLOW}Сървърът още не познава този компютър. Ще поиска парола САМО сега.${NC}"
    echo "    1) имам паролата на root   [по подразбиране]"
    echo "    2) имам паролата на deploy"
    read -p "  Избери [1-2, Enter=1]: " WHO
    PW=(-o PreferredAuthentications=password,keyboard-interactive -o PubkeyAuthentication=no
        -o NumberOfPasswordPrompts=2 -o ConnectTimeout=30 -o StrictHostKeyChecking=accept-new -p "$PORT")
    # Добавя реда само ако го няма; не пипа другите ключове.
    ADD='umask 077; IFS= read -r K; D="$(getent passwd deploy | cut -d: -f6)/.ssh"; [ "$D" != "/.ssh" ] || exit 1
         mkdir -p "$D" && touch "$D/authorized_keys" || exit 1
         [ -z "$(tail -c1 "$D/authorized_keys")" ] || echo >> "$D/authorized_keys"
         grep -qxF "$K" "$D/authorized_keys" || printf "%s\n" "$K" >> "$D/authorized_keys"
         chmod 700 "$D"; chmod 600 "$D/authorized_keys"
         [ "$(id -u)" != 0 ] || chown -R deploy: "$D"'
    LOGIN="root"; [ "$WHO" = "2" ] && LOGIN="deploy"
    tr -d '\r' < "$KEY.pub" | ssh "${PW[@]}" "${LOGIN}@${SERVER}" "$ADD" \
        || die "Не успях да вляза като ${LOGIN}. Нищо на сървъра не е променено."
    key_ok || die "Ключът е добавен, но входът като deploy още се отказва."
    echo -e "  ${GREEN}✓ ключът е добавен — повече няма да пита за парола${NC}"
fi

# Файловете за качване се добавят към плана от sync-apps.sh, щом се разбере кои липсват на сървъра.
eta_start 65 < <(printf '%s\t%s\n' scripts 25 compare 90 icons 60 apply 60 domains 90 check 60)
step "1/4 Сървърни скриптове → staging"
eta_step scripts "скриптовете за сървъра"
tar -czf - deploy-scripts/server deploy-scripts/lib | ssh "${OPTS[@]}" -p "$PORT" "$DEST" "
    set -e; mkdir -p ${STAGING}; cd ${STAGING}; tar -xzf -
    find deploy-scripts/server deploy-scripts/lib -name '*.sh' -exec sed -i 's/\r\$//' {} +
    chmod +x deploy-scripts/server/*.sh" || die "Скриптовете не се качиха"
echo -e "  ${GREEN}✓ качени${NC}"
# Правните страници (public/privacy) → staging; 08 (root) ги слага в /var/www/html/privacy.
if tar -czf - -C public privacy | ssh "${OPTS[@]}" -p "$PORT" "$DEST" "rm -rf ${STAGING}/legal-pages && mkdir -p ${STAGING}/legal-pages && tar -xzf - -C ${STAGING}/legal-pages"; then
    echo -e "  ${GREEN}✓ правните страници са качени${NC}"
else echo -e "  ${YELLOW}⚠ правните страници не се качиха — пусни точката пак${NC}"; fi

step "2/4 Каталог + приложения"
if rs_done apps && [ -z "$(find apk -type f \( -name '*.apk' -o -name '*.exe' \) -newer "$KCY_RS_FILE.apps" -print -quit 2>&1)" ]; then
    echo -e "  ${GREEN}✓ вече са качени при предишното пускане${NC}"; for k in compare icons apply; do eta_skip "$k"; done
elif KCY_NO_PAUSE=1 KCY_IN_FULL_INSTALL=1 KCY_STORES="rustore huawei" KCY_APPS_ONLY="" \
    KCY_REMOTE_SYNC="${STAGING}/deploy-scripts/server/17-sync-apps.sh" \
    bash "$SCRIPT_DIR/sync-apps.sh" "$TNAME"; then rs_mark apps; touch "$KCY_RS_FILE.apps"
else rs_fail apps; fi

step "3/4 Парола + домейни + SSL"
eta_step domains "домейните и сертификатите"
# През stdin (не като аргумент) → паролата не се вижда в списъка с процеси. 08 я вписва в .env и трие файла.
printf 'APK_GATE_USER=%s\nAPK_GATE_PASS=%s\nPUPIKES_MANAGER_DL_PASS=%s\n' "$GATE_USER" "$GATE_PASS" "$MGR_PASS" \
    | ssh "${OPTS[@]}" -p "$PORT" "$DEST" "umask 077; cat > ${STAGING}/.apk-gate" || die "Паролата не се предаде"
ssh -t "${OPTS[@]}" -p "$PORT" "$DEST" "sudo ${STAGING}/deploy-scripts/server/08-setup-domain.sh" \
    && rs_mark domains || rs_fail domains
rs_failed && [ "$(K=domains awk -F'\t' '$3==ENVIRON["K"]{x=$1} END{print x}' "$KCY_RS_FILE")" = F ] \
    && echo -e "  ${RED}✗ настройката на домейните върна грешка — виж горе${NC}"

step "4/4 Проверка на живо"
eta_step check "проверка на сайта"
SITE="$SITE" GATE_USER="$GATE_USER" GATE_PASS="$GATE_PASS" MGR_PASS="$MGR_PASS" node "$SCRIPT_DIR/check-pupikes-app.mjs"
RC=$?
[ -f "$SCRIPT_DIR/check-legal-links.mjs" ] && { echo ""; node "$SCRIPT_DIR/check-legal-links.mjs" \
    || echo -e "  ${YELLOW}⚠ има правни документи с проблем — виж горе${NC}"; }
eta_end
rs_failed && RC=1; rm -f "$KCY_RS_FILE.apps"
rs_end
exit "$RC"
