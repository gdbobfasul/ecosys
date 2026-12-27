#!/bin/bash
# Version: 1.0252
##############################################################################
# KCY Ecosystem — ПЪЛНА ИНСТАЛАЦИЯ на нов сървър (едно действие)
#
# Последователност:
#   1) deploy (код + .env [+ асети по избор]) през 04-deploy → 05-server-install
#      (вдига chat/eco3/portals; npm install — ПИТА (дефолт Не); структурните въпроси са авто)
#   2) бази House-Look-Book + WhereNoBiz (по избор DROP — трие и създава от 0)
#   3) услуги House-Look-Book + WhereNoBiz + Find Best Price + (по избор) Pupikes Дом (systemd + nginx)
#   4) токен монитори (token / brch1 / multisig)
#
# По-сложните приложения (отделен билд/сървър-инсталация) — ЕДИН общ избор, не по едно:
#   1) всичко по подразбиране (билд+инсталация) · 2) питай за всяко · 0) нито едно.
#   Днес членът е Pupikes Дом (APK за 4 роли + APK/.exe Център · услуга kcy-pupikes-dom :3018 + /dom/);
#   нови подобни приложения се добавят в същия блок.
#
# Пита само 2 неща:
#   • "Да кача и асети?"      (дефолт Enter = НЕ)
#   • "Drop Databases?"       (дефолт Enter = НЕ изтрива базите)
#
# Стартира се от менюто (опция 2) или ръчно:
#   ./deploy-scripts/02-full-install.sh [target]
##############################################################################

# Прозорецът винаги остава отворен при грешка
# Без EXIT-пауза — менюто (run_cmd) прави паузата накрая; не спираме между под-скриптовете.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT" || exit 1

RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'
CYAN=$'\033[0;36m'; BOLD=$'\033[1m'; NC=$'\033[0m'

echo -e "${BOLD}${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${CYAN}║   ПЪЛНА ИНСТАЛАЦИЯ на нов сървър              ║${NC}"
echo -e "${BOLD}${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""
echo "  Качва кода + .env, прави npm install, създава базите,"
echo "  вдига всички услуги (chat/eco3/portals + HLB/WNB) и токен мониторите."
echo ""

# ── Настройки от миналото пускане (за „използвай старите") ──
ANSWERS_FILE="$PROJECT_ROOT/.full-install-answers"
LAST_TARGET=""; LAST_NPM=0; LAST_DROP=0; LAST_ANSWERS_V=""
LAST_BUILD=0; LAST_BUILD_LIST=""; LAST_BUILD_VARIANT="both"; LAST_BUILD_STORES="rustore huawei"
LAST_ASSETS=0; LAST_ASSET_LIST=""
LAST_UPDATE=0; LAST_UPDATE_LIST=""
LAST_BUILD_DOM=1; LAST_INSTALL_DOM=1   # Pupikes Дом: билд на апаве / инсталация на сървъра (по подр. ДА — пълна инсталация)
[ -f "$ANSWERS_FILE" ] && . "$ANSWERS_FILE"

# помощник: въпрос да/не с дефолт (0/1) → резултат в глобалната ANS
ask_yn() {
    # Показваме голямата буква = стойността по подразбиране (от миналото пускане), за да НЕ е
    # подвеждащо: default ДА → „[Y/n, Enter=ДА]"; default НЕ → „[y/N, Enter=НЕ]".
    local d_lbl="НЕ" yn="y/N"; [ "$2" = 1 ] && { d_lbl="ДА"; yn="Y/n"; }
    read -p "  $1 [$yn, Enter=$d_lbl]: " _r
    if [ -z "$_r" ]; then ANS="$2"; else case "${_r,,}" in y|yes|да|д) ANS=1;; *) ANS=0;; esac; fi
}
yn() { [ "$1" = 1 ] && echo ДА || echo НЕ; }
# Списък „приложения за Релийз" (видимите на pupikes.app) — от apk/catalog.json.
release_list() { node "$PROJECT_ROOT/deploy-scripts/release-apps.mjs" 2>/dev/null | tr '\n' ' ' | sed 's/ *$//'; }
# Четим етикет за обхват: „РЕЛИЙЗ ПРИЛОЖЕНИЯ (N)" / „ВСИЧКИ приложения" / „Избрани (N): имена…"
sdesc() { node "$PROJECT_ROOT/deploy-scripts/scope-desc.mjs" "$1" 2>/dev/null || echo "${1:-всички}"; }
# Обобщен четим обхват (билд+асети+обнови). Аргументи: bOn variant bList aOn aList uOn uList
scope_summary() {
    node "$PROJECT_ROOT/deploy-scripts/scope-summary.mjs" \
        --buildOn "${1:-0}" --variant "${2:-both}" --build "${3:-}" \
        --assetsOn "${4:-0}" --assets "${5:-}" --updateOn "${6:-0}" --update "${7:-}" 2>/dev/null
}
# Обхват: печата „__ALL__" (всички) | списък имена (избрани) | релийз списъка (по подр.). Подсказки→stderr.
ask_scope() {
    local title="${1:-Кои приложения?}" pick names rel
    { echo ""; echo "  $title"
      echo "    1) Само приложенията за Релийз (видимите на pupikes.app)  [по подразбиране]"
      echo "    2) ВСИЧКИ приложения"
      echo "    3) Избрани (едно или няколко имена)"
      echo "    0) Никое (пропусни тази стъпка)"
      read -p "  Избери [0-3, Enter=1]: " pick; } 1>&2
    case "$pick" in
        0) printf '__NONE__' ;;
        2) printf '__ALL__' ;;
        3) read -p "  Име(на) (интервал между тях): " names 1>&2; printf '%s' "$names" ;;
        *) rel="$(release_list)"; [ -z "${rel// /}" ] && printf '__ALL__' || printf '%s' "$rel" ;;
    esac
}

[ -f .deploy-targets ] && . .deploy-targets
resolve_target() {  # $1 = име на target → SRV/USR/PRT + t
    t="$1"; local s_var="TARGET_${t}_SERVER" u_var="TARGET_${t}_USER" p_var="TARGET_${t}_PORT"
    SRV="${!s_var}"; USR="${!u_var:-deploy}"; PRT="${!p_var:-22}"
}

# ── Първи въпрос: „Да използвам ли старите настройки?" (само ако има запис и няма подаден target) ──
USE_OLD=0
. "$SCRIPT_DIR/lib/resume.sh"
if [ -z "$1" ] && [ "$LAST_ANSWERS_V" = 4 ] && rs_offer 2; then USE_OLD=1
elif [ -f "$ANSWERS_FILE" ] && [ "$LAST_ANSWERS_V" = 4 ] && [ -z "$1" ]; then
    echo -e "  ${CYAN}Последно пускане:${NC} цел=${GREEN}${LAST_TARGET:-?}${NC} · билд=$(yn $LAST_BUILD) · npm=$(yn $LAST_NPM) · асети=$(yn $LAST_ASSETS) · drop=$(yn $LAST_DROP) · обнови апове=$(yn $LAST_UPDATE)"
    echo -e "  ${CYAN}Обхват:${NC}"
    scope_summary "$LAST_BUILD" "$LAST_BUILD_VARIANT" "$LAST_BUILD_LIST" "$LAST_ASSETS" "$LAST_ASSET_LIST" "$LAST_UPDATE" "$LAST_UPDATE_LIST" | sed "s/^/    ${GREEN}/;s/\$/${NC}/"
    read -p "  Да използвам ли старите настройки? [Y/n]: " _ro
    case "${_ro,,}" in n|no|не|н) USE_OLD=0;; *) USE_OLD=1;; esac
    echo ""
fi

# ── Избор на target ──
SRV=""; USR=""; PRT=""; t=""
if [ -n "$1" ] && [ -n "$(eval echo \${TARGET_${1}_SERVER:-})" ]; then
    resolve_target "$1"
elif [ "$USE_OLD" = 1 ] && [ -n "$LAST_TARGET" ] && [ -n "$(eval echo \${TARGET_${LAST_TARGET}_SERVER:-})" ]; then
    resolve_target "$LAST_TARGET"
elif [ "$USE_OLD" = 1 ] && [ "$LAST_TARGET" = "__both__" ]; then
    MULTI=1
else
    declare -a DT=(); IDX=1
    # Избор 1 (най-често): ДВЕТЕ едновременно — production по Tailscale (prodts) + виртуалната машина (vm).
    echo -e "    $IDX) ${GREEN}ДВЕТЕ едновременно${NC} — production по Tailscale (prodts) + виртуалната машина (vm)  ${YELLOW}(най-често)${NC}"
    DT[$IDX]="__both__"; IDX=$((IDX+1))
    if [ -f .deploy-targets ]; then
        for tt in $(grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u); do
            s_var="TARGET_${tt}_SERVER"; u_var="TARGET_${tt}_USER"; p_var="TARGET_${tt}_PORT"
            mark=""; [ "$tt" = "$LAST_TARGET" ] && mark=" ${YELLOW}(последно)${NC}"
            echo -e "    $IDX) ${GREEN}$tt${NC}  (${!u_var:-deploy}@${!s_var}:${!p_var:-22})$mark"
            DT[$IDX]="$tt"; IDX=$((IDX+1))
        done
    fi
    echo -e "    $IDX) ${GREEN}custom${NC} — ръчно server / user / port"
    CUSTOM_IDX=$IDX; echo ""
    read -p "  Избери сървър [1-${IDX}, Enter=1]: " PICK
    PICK="${PICK:-1}"
    if [ "$PICK" = "$CUSTOM_IDX" ]; then
        read -p "  Server (IP/hostname): " SRV; read -p "  Username: " USR; read -p "  SSH port: " PRT; t=""
    elif [ "${DT[$PICK]}" = "__both__" ]; then
        MULTI=1
    elif [ -n "${DT[$PICK]}" ]; then
        resolve_target "${DT[$PICK]}"
    else
        echo "  Невалиден избор."; exit 1
    fi
fi

# ── Изгради списъка цели (една ИЛИ двете) ──
declare -a DEPLOY_SET=()
if [ "${MULTI:-0}" = 1 ]; then
    _bt="prod"; grep -q '^TARGET_prodts_SERVER=' .deploy-targets 2>/dev/null && _bt="prodts"
    for tgt in "$_bt" vm; do
        resolve_target "$tgt"; USR="${USR:-deploy}"; PRT="${PRT:-22}"
        [ -n "$SRV" ] && DEPLOY_SET+=("$SRV|$USR|$PRT|$tgt")
    done
    [ "${#DEPLOY_SET[@]}" -eq 0 ] && { echo "  Няма дефинирани цели за ДВЕТЕ (липсва .deploy-targets)."; exit 1; }
    t="__both__"
else
    USR="${USR:-deploy}"; PRT="${PRT:-22}"
    [ -z "$SRV" ] && { echo "  Няма сървър."; exit 1; }
    DEPLOY_SET+=("$SRV|$USR|$PRT|$t")
fi
# Завършващ банер: при „двете" показва двата адреса; иначе — единствения сървър.
if [ "${#DEPLOY_SET[@]}" -gt 1 ]; then
    _BANNER_SRV="$(for e in "${DEPLOY_SET[@]}"; do printf '%s ' "${e%%|*}"; done | sed 's/ $//')"
else
    _BANNER_SRV="${DEPLOY_SET[0]%%|*}"
fi
source "$(dirname "$0")/lib/banner.sh" 2>/dev/null && arm_done_banner "${t:-target}" "$_BANNER_SRV"

echo ""
if [ "${#DEPLOY_SET[@]}" -gt 1 ]; then
    echo -e "  Цели (ДВЕТЕ): ${GREEN}$(for e in "${DEPLOY_SET[@]}"; do IFS='|' read -r _s _u _p _t <<< "$e"; printf '%s(%s@%s:%s) ' "$_t" "$_u" "$_s" "$_p"; done)${NC}"
else
    echo -e "  Цел: ${GREEN}${USR}@${SRV}:${PRT}${NC}"
fi
echo ""

# ── Всички въпроси отпред (при „старите настройки" се приемат наготово) ──
if [ "$USE_OLD" = 1 ]; then
    NPM_BUILD=$LAST_NPM; DROP_DB=$LAST_DROP
    BUILD_APPS=$LAST_BUILD; BUILD_APPS_LIST="$LAST_BUILD_LIST"; BUILD_VARIANT="$LAST_BUILD_VARIANT"; BUILD_STORES="$LAST_BUILD_STORES"
    WITH_ASSETS=$LAST_ASSETS; ASSET_APPS_LIST="$LAST_ASSET_LIST"
    UPDATE_APPS=$LAST_UPDATE; UPDATE_APPS_LIST="$LAST_UPDATE_LIST"
    BUILD_DOM=$LAST_BUILD_DOM; INSTALL_DOM=$LAST_INSTALL_DOM
    echo -e "  ${CYAN}Ползвам старите настройки.${NC}"
else
    # Всяка ап-операция е ЕДИН директен избор „за кои приложения" (или 0 = пропусни) — без отделно да/не.
    _pk="$(ask_scope "БИЛДВАНЕ (подписани):")"
    if [ "$_pk" = "__NONE__" ]; then BUILD_APPS=0; BUILD_APPS_LIST=""; BUILD_VARIANT="both"; BUILD_STORES="rustore huawei"
    else
        BUILD_APPS=1; [ "$_pk" = "__ALL__" ] && BUILD_APPS_LIST="" || BUILD_APPS_LIST="$_pk"
        { echo "    Вариант на билда:"; echo "      1) Без дебъг (само подписан) — ПО-БЪРЗО"; echo "      2) С дебъг (подписан + дебъг)"; read -p "    Избери [1-2, Enter=1]: " _bv; } 1>&2
        [ "$_bv" = 2 ] && BUILD_VARIANT="both" || BUILD_VARIANT="release"
        { echo "    За кои магазини да се билдва:"; echo "      1) Само Huawei  [по подразбиране]"; echo "      2) Само RuStore"; echo "      3) Двата (Huawei + RuStore)"; read -p "    Избери [1-3, Enter=1 Huawei]: " _sv; } 1>&2
        case "$_sv" in 2) BUILD_STORES="rustore";; 3) BUILD_STORES="rustore huawei";; *) BUILD_STORES="huawei";; esac
    fi
    ask_yn "Да пребилдна ли npm пакетите (node_modules) на сървъра?" "$LAST_NPM"; NPM_BUILD=$ANS
    _pk="$(ask_scope "АКТУАЛИЗИРАНЕ на асети (видеа/картинки · общите винаги се качват)?")"
    if [ "$_pk" = "__NONE__" ]; then WITH_ASSETS=0; ASSET_APPS_LIST=""
    else WITH_ASSETS=1; [ "$_pk" = "__ALL__" ] && ASSET_APPS_LIST="" || ASSET_APPS_LIST="$_pk"; fi
    ask_yn "Drop Databases — трия ВСИЧКИ бази (chat/portals/eco3/HLB/WNB) и създавам от 0?" "$LAST_DROP"; DROP_DB=$ANS
    _pk="$(ask_scope "АКТУАЛИЗИРАМ (не трие старите):")"
    if [ "$_pk" = "__NONE__" ]; then UPDATE_APPS=0; UPDATE_APPS_LIST=""
    else UPDATE_APPS=1; [ "$_pk" = "__ALL__" ] && UPDATE_APPS_LIST="" || UPDATE_APPS_LIST="$_pk"; fi
    # ── По-сложните приложения (отделен билд И/ИЛИ отделна сървър-инсталация) ──
    # По подразбиране пълната инсталация билдва и инсталира ВСИЧКО. Тук е един общ избор за
    # всички такива приложения (не само за едно). Днес членът е Pupikes Дом; нови приложения
    # с подобна по-сложна логика се добавят в клон „2) поотделно" по-долу (и в default-а).
    echo -e "  ${CYAN}По-сложни приложения (отделен билд/сървър-инсталация — напр. Pupikes Дом):${NC}" 1>&2
    { echo "    1) Всичко по подразбиране — билдвай И инсталирай ВСИЧКО  [по подразбиране]";
      echo "    2) Питай ме за всяко поотделно";
      echo "    0) Нито едно (пропусни по-сложните)";
      read -p "    Избери [0-2, Enter=1]: " _cx; } 1>&2
    case "$_cx" in
        0) BUILD_DOM=0; INSTALL_DOM=0 ;;
        2) ask_yn "  → Pupikes Дом: да билдна ли приложенията (APK за 4 роли + APK/.exe Център)?" "$LAST_BUILD_DOM"; BUILD_DOM=$ANS
           ask_yn "  → Pupikes Дом: да инсталирам ли на сървъра (kcy-pupikes-dom :3018 + nginx /dom/)?" "$LAST_INSTALL_DOM"; INSTALL_DOM=$ANS ;;
        *) BUILD_DOM=1; INSTALL_DOM=1 ;;
    esac
fi
RESET=""; [ "$DROP_DB" = 1 ] && RESET=" --reset"
# Pupikes-Club-Manager сървърна част (relay) — следва избора за по-сложните приложения (по подр. ДА, като Дом).
INSTALL_LOCK="${INSTALL_DOM:-1}"

# ── Запази отговорите за следващия път (вкл. обхватите на всяка операция) ──
cat > "$ANSWERS_FILE" <<EOF
# Авто-запис от 02-full-install.sh — отговорите от последното пускане.
LAST_TARGET="$t"
LAST_NPM=$NPM_BUILD
LAST_DROP=$DROP_DB
LAST_BUILD=$BUILD_APPS
LAST_BUILD_LIST="$BUILD_APPS_LIST"
LAST_BUILD_VARIANT="$BUILD_VARIANT"
LAST_BUILD_STORES="${BUILD_STORES:-rustore huawei}"
LAST_ASSETS=$WITH_ASSETS
LAST_ASSET_LIST="$ASSET_APPS_LIST"
LAST_UPDATE=$UPDATE_APPS
LAST_UPDATE_LIST="$UPDATE_APPS_LIST"
LAST_BUILD_DOM=$BUILD_DOM
LAST_INSTALL_DOM=$INSTALL_DOM
LAST_ANSWERS_V=4
EOF

echo ""
echo -e "  ${YELLOW}npm пакети: $(yn $NPM_BUILD)  ·  Drop бази: $(yn $DROP_DB)  ·  Дом билд: $(yn ${BUILD_DOM:-0})  ·  Дом на сървъра: $(yn ${INSTALL_DOM:-0})${NC}"
scope_summary "$BUILD_APPS" "$BUILD_VARIANT" "$BUILD_APPS_LIST" "$WITH_ASSETS" "$ASSET_APPS_LIST" "$UPDATE_APPS" "$UPDATE_APPS_LIST" | sed "s/^/  ${GREEN}/;s/\$/${NC}/"
echo -e "  ${CYAN}[checkpoint] Пълна инсталация започва: $(date '+%H:%M:%S') → ${SRV}${NC}"

rs_begin 2 "цел: $([ "$t" = __both__ ] && echo "двата сървъра" || echo "${t:-$SRV}") · билд: $(yn $BUILD_APPS) · Drop бази: $(yn $DROP_DB) · обнови приложенията: $(yn $UPDATE_APPS)"
SSH_OPTS="-o ConnectTimeout=90 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -p ${PRT}"
# Анти-fail2ban: пинваме САМО deploy ключа (иначе agent-ът пробва всички → бан).
[ -f "$HOME/.ssh/id_ed25519" ] && SSH_OPTS="-o IdentitiesOnly=yes -i $HOME/.ssh/id_ed25519 $SSH_OPTS"
REMOTE_BASE="/var/www/deploy/deploy-scripts/server"
PROJECT_DIR="/var/www/kcy-ecosystem"

step()  { rs_at "$*"; echo ""; echo -e "${BOLD}${CYAN}━━━ $* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; echo ""; command -v progress_step >/dev/null 2>&1 && progress_step fullinstall "$*"; }
rstep() { # дистанционна стъпка с проверка на изхода
    local label="$1" k="r:${t:-$SRV}:$1" c; shift; c="$*"
    if [ "${RS_REDO:-0}" = 0 ] && rs_done "$k"; then echo -e "  ${GREEN}✓ ${label} — вече е направено при предишното пускане${NC}"; return 0; fi
    rs_ever "$k" && c="${c% --reset}"   # веднъж създадена наново база НЕ се трие втори път при продължаване
    echo -e "  ${CYAN}→ ${label}${NC}"
    if ssh -t $SSH_OPTS "${USR}@${SRV}" "$c"; then
        echo -e "  ${GREEN}✓ ${label}${NC}"; rs_mark "$k"
    else
        rs_fail "$k"
        echo -e "  ${RED}✗ ${label} — грешка (виж изхода по-горе). Продължавам нататък.${NC}"
    fi
}

# Индикатор за напредък (лента + % + ~оставащи минути), самокалибриращ се ПО СЕКЦИИ.
# Планът зависи от ВКЛЮЧЕНИТЕ опции: изпълняват се само тези секции → общото време се коригира
# (напр. без качване на приложения → секцията „Обновяване" не влиза → по-малко общо време).
_PROG_PLAN=""
[ "${BUILD_APPS:-0}" = 1 ] && _PROG_PLAN="0/5"   # билдът е ВЕДНЪЖ (локално, не per server)
for _pe in "${DEPLOY_SET[@]}"; do
  IFS='|' read -r _ _ _ _pt <<< "$_pe"           # името на целта (prodts/vm) → per-server времена
  _PROG_PLAN="$_PROG_PLAN 1/5#${_pt} 2/5#${_pt} 3/5#${_pt} 4/5#${_pt} 5/5#${_pt}"
  [ "${UPDATE_APPS:-0}" = 1 ] && _PROG_PLAN="$_PROG_PLAN Обновяване#${_pt}"
done
# Броят магазини влияе силно на билд-времето (1 магазин ≈ ½ от 2) → влиза в профила, за да се
# калибрира ОТДЕЛНО за 1 срещу 2 магазина (оценката „общо ~Xм" отчита избора).
_nstores=0; for _s in ${BUILD_STORES:-rustore huawei}; do _nstores=$((_nstores+1)); done
_PROG_PROFILE="b${BUILD_APPS:-0}n${NPM_BUILD:-0}a${WITH_ASSETS:-0}d${DROP_DB:-0}s${_nstores}$([ "$RS_RESUME" = 1 ] && echo r)"   # опциите+магазини влияят на времената
# Брой приложения за качване → показва се в дъното на лентата (Targets: N)
if [ "${UPDATE_APPS:-0}" = 1 ]; then
  if [ -n "$UPDATE_APPS_LIST" ]; then _upn=0; for _u in $UPDATE_APPS_LIST; do _upn=$((_upn+1)); done; export KCY_PROGRESS_TARGETS="$_upn"
  else export KCY_PROGRESS_TARGETS="всички"; fi
else export KCY_PROGRESS_TARGETS="0"; fi

# ── Реалистична оценка на БИЛДА (доминиращата секция) — скалира с БРОЯ APK-та ──
# Билдът = (брой апове) × (брой магазини) APK-та (напр. 58 × 2 = 116). Всяко APK отнема ~еднакво,
# затова учим СЕКУНДИ/APK и ги множим → „общо ~" отразява реалния обем, а не стар малък резултат.
# Фиксиран режиен буфер (проверка среда + икони + SendTo/Desk) се държи отделно от сек/APK.
_PU_FIXED=90
if [ "${BUILD_APPS:-0}" = 1 ]; then
  if [ -n "$BUILD_APPS_LIST" ]; then _napps=0; for _a in $BUILD_APPS_LIST; do _napps=$((_napps+1)); done
  else _napps=$(ls -d "$PROJECT_ROOT"/rustore/*/ 2>/dev/null | wc -l | tr -d ' '); fi
  [ "${_napps:-0}" -lt 1 ] && _napps=1
  _units=$(( _napps * _nstores )); [ "$_units" -lt 1 ] && _units=1
  _PU_FILE="${HOME:-/tmp}/.kcy-progress/perapk-${BUILD_VARIANT:-release}"
  _perapk=$(cat "$_PU_FILE" 2>/dev/null)
  case "$_perapk" in ''|*[!0-9]*) _perapk=$([ "${BUILD_VARIANT:-}" = both ] && echo 34 || echo 20); export KCY_PROGRESS_ROUGH=1 ;; esac
  export KCY_PROGRESS_SEED="0/5=$(( _units * _perapk + _PU_FIXED ))"
fi
source "$SCRIPT_DIR/lib/progress.sh" 2>/dev/null && progress_start fullinstall "$_PROG_PLAN" "$_PROG_PROFILE"

# ══ 1/5  DEPLOY (код+.env [+асети], npm ПИТА, бази chat/portals/eco3 [+DROP], chat/eco3/portals услуги) ══
# 0/5 БИЛД на приложенията (по избор — отговорът е взет в началото)
# Домейнът на Дом по подразбиране = главният домейн на целта (или take.offbitch.com).
_PD_DOM="${PUPIKES_DOM_DOMAIN:-${MAIN_DOMAIN:-take.offbitch.com}}"
if [ "$BUILD_APPS" = 1 ] && rs_done build rustore huawei desktop private app-shared; then
    echo -e "  ${GREEN}✓ билдът вече е направен при предишното пускане${NC}"
elif [ "$BUILD_APPS" = 1 ]; then
    # ПЪЛЕН билд през единния build-all-clients.sh (точка 112): магазинни + SendTo + Desk.
    # Pupikes Дом се билдва ОТДЕЛНО (BAC_NO_DOM=1 тук) — контролира се от собствения въпрос по-долу.
    step "0/5  ПЪЛЕН билд на приложенията (вариант: ${BUILD_VARIANT} · магазини: ${BUILD_STORES:-rustore huawei} · обхват: $(sdesc "$BUILD_APPS_LIST") + SendTo/Desk)"
    _bt0=$SECONDS
    if BAC_SCOPE=all BAC_NO_DOM=1 KCY_APPS_ONLY="$BUILD_APPS_LIST" KCY_BUILD_VARIANT="$BUILD_VARIANT" KCY_STORES="${BUILD_STORES:-rustore huawei}" KCY_IN_FULL_INSTALL=1 PUPIKES_DOM_DOMAIN="$_PD_DOM" bash ./deploy-scripts/build-all-clients.sh; then
        rs_failed || rs_mark build
        echo -e "  ${GREEN}✓ билдът готов (клиенти: apk/ + SendTo/Desk → release/)${NC}"
    else
        echo -e "  ${RED}✗ билдът върна грешка — продължавам с деплоя${NC}"
    fi
    # Учене: реални секунди/APK → точна оценка следващия път (без фиксирания режиен буфер).
    _bt=$(( SECONDS - _bt0 ))
    if [ "$RS_RESUME" != 1 ] && [ "${_units:-0}" -ge 1 ] && [ -n "${_PU_FILE:-}" ] && [ "$_bt" -gt $(( _PU_FIXED + 20 )) ]; then
        mkdir -p "${HOME:-/tmp}/.kcy-progress" 2>/dev/null
        _pu=$(( (_bt - _PU_FIXED) / _units )); [ "$_pu" -lt 1 ] && _pu=1
        echo "$_pu" > "$_PU_FILE" 2>/dev/null || true
    fi
fi
# 0b/5  Билд на Pupikes Дом (отделно, по собствен въпрос) — APK за 4 роли + APK/.exe за Център.
if [ "${BUILD_DOM:-0}" = 1 ]; then
    step "0/5  Билд на Pupikes Дом (APK за 4 роли + APK/.exe Център · домейн: ${_PD_DOM})"
    if BAC_SCOPE=dom KCY_IN_FULL_INSTALL=1 PUPIKES_DOM_DOMAIN="$_PD_DOM" bash ./deploy-scripts/build-all-clients.sh; then
        echo -e "  ${GREEN}✓ Pupikes Дом билднат → private/pupikes-dom/apps/release/${NC}"
    else
        echo -e "  ${RED}✗ билдът на Дом върна грешка — продължавам${NC}"
    fi
fi

# ── Сървърната инсталация се изпълнява за ВСЯКА избрана цел (една ИЛИ двете: prodts + vm). ──
# Билдът на приложенията горе (0/5) е ВЕДНЪЖ — тук само деплой + бази + услуги за всяка цел.
_multi=0; [ "${#DEPLOY_SET[@]}" -gt 1 ] && _multi=1
for _entry in "${DEPLOY_SET[@]}"; do
  IFS='|' read -r SRV USR PRT t <<< "$_entry"
  SSH_OPTS="-o ConnectTimeout=90 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -p ${PRT}"
  [ -f "$HOME/.ssh/id_ed25519" ] && SSH_OPTS="-o IdentitiesOnly=yes -i $HOME/.ssh/id_ed25519 $SSH_OPTS"
  if [ "$_multi" = 1 ]; then
    echo ""
    echo -e "${BOLD}${CYAN}╔══════════════════════════════════════════════╗${NC}"
    echo -e "${BOLD}${CYAN}║  ЦЕЛ: ${t}  →  ${USR}@${SRV}:${PRT}${NC}"
    echo -e "${BOLD}${CYAN}╚══════════════════════════════════════════════╝${NC}"
  fi

  # Времената на секциите се пазят ПО СЪРВЪР (prod ≠ VM) — задаваме контекста за тази цел.
  command -v progress_context >/dev/null 2>&1 && progress_context fullinstall "$t"

_dk="deploy:${t:-$SRV}"; RS_REDO=0
if rs_done "$_dk" .; then echo -e "  ${GREEN}✓ кодът и основните услуги вече са на ${t:-$SRV} от предишното пускане${NC}"
else
# Кодът е сменен след предишния деплой → качва се пак и услугите след него се минават наново, но БЕЗ второ триене на базите.
_dd=$DROP_DB; rs_ever "$_dk" && { RS_REDO=1; _dd=0; }
step "1/5  Deploy + npm + бази chat/portals/eco3${RESET:+ (DROP)} + услуги chat/eco3/portals"
# KCY_IN_FULL_INSTALL=1 → 04 да НЕ възстановява failover тук (правим го накрая на 02, след услугите)
if ! KCY_AUTO_DEFAULTS=1 KCY_AUTO_NPM=$NPM_BUILD KCY_WITH_ASSETS=$WITH_ASSETS KCY_DROP_DB=$_dd DEPLOY_NO_PAUSE=1 \
        KCY_SUPPRESS_DONE=1 KCY_IN_FULL_INSTALL=1 KCY_APPS_ONLY="$ASSET_APPS_LIST" \
        bash ./deploy-scripts/04-deploy.sh "$SRV" "$USR" "$PRT"; then
    rs_fail "$_dk"
    if [ "$_multi" = 1 ]; then
        echo -e "${RED}✗ Deploy-ът към ${t} се провали — прескачам към следващата цел.${NC}"; continue
    fi
    echo -e "${RED}✗ Deploy-ът се провали — спирам пълната инсталация.${NC}"
    exit 1
fi
rs_mark "$_dk"
fi

# Чат админи/модератори от .env — ПАС 1/2 (веднага след качване на код+.env).
# Подсигурява акаунтите дори ако вътрешният пас в 05/07 е бил пропуснат (код/.env race).
rstep "Чат админи/модератори от .env (пас 1/2)" "sudo ${REMOTE_BASE}/07-setup-database.sh --admins-only"

# ══ 2/4  БАЗИ House-Look-Book + WhereNoBiz + Find Best Price ══
step "2/5  Бази House-Look-Book + WhereNoBiz + Find Best Price${RESET:+   (DROP — създава от 0)}"
rstep "HLB база (houselookbook)" "sudo ${REMOTE_BASE}/16-setup-app-databases.sh houselookbook${RESET}"
rstep "WNB база (wherenobiz)"     "sudo ${REMOTE_BASE}/17-setup-wherenobiz-database.sh${RESET}"
rstep "FBP база (findbestprice)"  "sudo ${REMOTE_BASE}/16-setup-app-databases.sh findbestprice${RESET}"

# Админите/модераторите от .env се попълват ВЪТРЕ в DB-скриптовете 16/17 (които вече
# вървят като root → не искат отделен `sudo node`, който не може да се whitelist-не безопасно).
# 16 houselookbook → HLB; 17 → WNB. Затова тук НЯМА отделни редове за HLB/WNB админи.

# ECO-3 (поддържа SQLite И PostgreSQL по ECO3_DB_TYPE) — един скрипт прави трите неща в ред:
# създава базата → попълва админи/модератори от .env → стартира kcy-eco3.
rstep "ECO-3 база + админи/модератори + услуга" "sudo ${REMOTE_BASE}/20-setup-eco3-database.sh${RESET}"

# ══ 3/4  УСЛУГИ House-Look-Book + WhereNoBiz + Find Best Price ══
step "3/5  Услуги House-Look-Book + WhereNoBiz + Find Best Price (systemd + nginx)"
rstep "HLB услуга (kcy-hlb)" "sudo ${REMOTE_BASE}/18-setup-houselookbook-service.sh"
rstep "WNB услуга (kcy-wnb)" "sudo ${REMOTE_BASE}/19-setup-wherenobiz-service.sh"
rstep "FBP услуга (kcy-fbp)" "sudo ${REMOTE_BASE}/21-setup-fbp-service.sh"
# Pupikes Дом — услуга kcy-pupikes-dom (:3018) + nginx /dom/ (по собствен въпрос в началото).
# 35 сам създава базата (SQLite по подр.) + услугата + nginx; файловете идват от деплоя по-горе.
if [ "${INSTALL_DOM:-0}" = 1 ]; then
    rstep "Pupikes Дом услуга (kcy-pupikes-dom :3018 + /dom/)" "sudo ${REMOTE_BASE}/35-setup-pupikes-dom-service.sh"
fi
# Pupikes-Club-Manager — СЪРВЪРНАТА част: relay kcy-pupikes-lock-relay (ws :7712) + nginx /lock/ (wss).
# Агентите по машините + операторският GUI се връзват тук (zero-touch, по интернет).
if [ "${INSTALL_LOCK:-0}" = 1 ]; then
    rstep "Pupikes-Club-Manager relay (kcy-pupikes-lock-relay ws :7712 + /lock/)" "sudo ${REMOTE_BASE}/36-setup-pupikes-lock-relay.sh"
    rstep "Pupikes-Authenticator синхронизиране (kcy-pupikes-authsync ws :7714 + /authsync/)" "sudo ${REMOTE_BASE}/37-setup-pupikes-authsync.sh"
fi

# ══ 4/5  ТОКЕН МОНИТОРИ ══
step "4/5  Токен монитори (token / brch1 / multisig)"
for k in token brch1 multisig; do
    rstep "монитор ${k} (kcy-tokmon-${k})" "sudo ${REMOTE_BASE}/31-setup-token-monitor.sh ${k}"
done

# ══ Guard на токените (kcy-token-guard) — денонощна авто-защита за ВСИЧКИ токени ══
# (12.09.2026) Инсталира се на ВСЕКИ сървър (prod И vm) в стандартния service-loop на 05-server-install.sh (по-горе),
# идемпотентно при всеки деплой. Тук само задаваме РОЛЯТА: prod = основен (чете Telegram команди), vm = резервен
# (failover; без Telegram — за да не се изпълняват командите два пъти). Подписва с ОГРАНИЧЕН операторски ключ
# (TOKEN_GUARD_OPERATOR_KEY в .env); сийдът/трезорът НИКОГА не са на сървъра.
if [ "$t" = "vm" ]; then
    step "Guard роля: РЕЗЕРВЕН на vm (failover)"
    rstep "Token Guard роля backup" "sudo ${REMOTE_BASE}/33-setup-token-guard.sh --role backup </dev/null"
else
    step "Guard роля: ОСНОВЕН на продукцията"
    rstep "Token Guard роля primary" "sudo ${REMOTE_BASE}/33-setup-token-guard.sh --role primary </dev/null"
fi

# ══ Домейни и SSL (nginx блокове на приложните домейни + пренасочвания + Let's Encrypt) ══
# (11.09.2026) Преди се пускаше ръчно (точка 33) след деплой; сега е част от точка 2. САМО за продукцията:
# сертификатите и публичните домейни са там; на vm не се пуска (виж паметта kcy-app-domains-ssl).
if [ "$t" = "prodts" ] || [ "$t" = "prod" ]; then
    step "Домейни и SSL (08-setup-domain.sh — само продукция)"
    rstep "Домейни/пренасочвания/SSL" "sudo ${REMOTE_BASE}/08-setup-domain.sh </dev/null"
fi

# ══ 5/5  FAILOVER — авто-възстановяване (ако е бил активен преди деплоя) ══
# ПОСЛЕДНО, след всички nginx промени (05/услуги/монитори), иначе 18/19 конфликтват.
step "5/5  Failover (авто-възстановяване, ако е бил активен)"
rstep "Failover restore" "sudo ${REMOTE_BASE}/12-setup-failover.sh --auto-restore"

# Чат админи/модератори от .env — ПАС 2/2 (НАКРАЯ: всичко е качено, услугите работят).
# Гарантира, че админът и модераторите на чата ще съществуват, дори ако пас 1 е пропуснат.
rstep "Чат админи/модератори от .env (пас 2/2)" "sudo ${REMOTE_BASE}/07-setup-database.sh --admins-only"

# ── Обновяване на приложенията на сървъра (по избор — отговорът е взет в началото) ──
# Само по-новите се качват върху старите; старите приложения НЕ се трият (наслагване + проверка
# по съдържание). Ако версиите са същите → нищо не се презаписва.
if [ "$UPDATE_APPS" = 1 ]; then
    step "Обновяване на приложенията на pupikes.app (само по-новите · обхват: ${UPDATE_APPS_LIST:-всички})"
    if [ -n "$t" ]; then
        KCY_NO_PAUSE=1 KCY_APPS_ONLY="$UPDATE_APPS_LIST" KCY_STORES="${BUILD_STORES:-rustore huawei}" KCY_IN_FULL_INSTALL=1 bash ./deploy-scripts/sync-apps.sh "$t" \
            && rs_mark "apps:$t" || rs_fail "apps:$t"
    else
        echo -e "  ${YELLOW}! custom цел без име — качи приложенията ръчно към този сървър${NC}"
    fi
fi

done   # ← край на цикъла по цели (една ИЛИ двете: prodts + vm)
rs_end

command -v progress_finish >/dev/null 2>&1 && progress_finish fullinstall ok

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✓ ПЪЛНАТА ИНСТАЛАЦИЯ ЗАВЪРШИ${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo ""
echo -e "  Услуги:   ${CYAN}kcy-chat, kcy-eco3, kcy-portals, kcy-hlb, kcy-wnb, kcy-fbp$([ "${INSTALL_DOM:-0}" = 1 ] && echo ", kcy-pupikes-dom")$([ "${INSTALL_LOCK:-0}" = 1 ] && echo ", kcy-pupikes-lock-relay, kcy-pupikes-authsync")${NC}"
echo -e "  Монитори: ${CYAN}kcy-tokmon-token, kcy-tokmon-brch1, kcy-tokmon-multisig${NC}"
echo -e "            (чакат адрес на токена в .env — бездействат докато не го впишеш)"
echo ""
echo -e "  Следва (по желание): опция 33 — домейн/SSL (nginx + Let's Encrypt)."
echo ""

# ── ПРОВЕРКА НАКРАЯ: правните документи важат ли ОНЛАЙН (200 + на ТОВА приложение)? ──
if [ -f deploy-scripts/check-legal-links.mjs ] && command -v node >/dev/null 2>&1; then
    echo -e "${BOLD}${CYAN}━━━ Правни документи (Privacy/Terms) — онлайн проверка ━━━${NC}"
    node deploy-scripts/check-legal-links.mjs || echo -e "  ${RED}⚠ правни документи с проблем — виж горе; пусни точка 33 и провери пак${NC}"
    echo ""
fi
# ── ПРОВЕРКА НАКРАЯ: сървисите на ВСИЧКИ приложения живи ли са (истински JSON, не SPA HTML)? ──
if [ -f deploy-scripts/check-all-app-services.mjs ] && command -v node >/dev/null 2>&1; then
    echo -e "${BOLD}${CYAN}━━━ Сървиси на приложенията — живи ли са ━━━${NC}"
    node deploy-scripts/check-all-app-services.mjs || echo -e "  ${RED}⚠ очакван сървис е ДОЛУ — виж горе (пусни пак точка 2 или провери услугата)${NC}"
    echo ""
fi
