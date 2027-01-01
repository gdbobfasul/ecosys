#!/bin/bash
# Version: 1.0253
##############################################################################
# KCY — ЕДИННА компилация на ВСИЧКИ клиентски приложения (един източник на истина).
#
# Вика се от:
#   • старт-меню точка 7 (интерактивният избор на обхват/вариант)
#   • 02-full-install.sh стъпка 0/5 (пълната инсталация — пълен билд)
#   • старт-меню точки 87 / 88 / 95 (деплой на SendTo / Desk / Дом — билд частта)
# Така „навсякъде, където деплой изисква билд" минава ПРЕЗ ТУК — няма дублирана логика.
#
# Обхват (BAC_SCOPE):
#   all      магазинни (rustore/huawei) + SendTo + Desk + Дом + новите .exe   [по подразбиране]
#   store    само магазинните апове
#   private  само частните (SendTo + Desk + Дом + новите .exe)
#   exe      само десктоп .exe-тата (SendTo + Desk + Дом-Център + новите)
#            новите = Club-Manager, Manager, Authenticator, Organizer, Chat, Install-n-Learn, AI, Tools (desktop/pupikes-apps)
#            all/private/apk билдват и Pupikes-Manager за телефон (последен — носи готовите телефонни файлове)
#   apk      само APK-тата (магазинни + частни)
#   sendto   само SendTo (.exe + APK)
#   desk     само Desk (.exe + APK)
#   dom      само Pupikes Дом (5 роли: APK + .exe)
#   apps     само изброените в BAC_APPS: club authenticator organizer chat install-n-learn ai accounting tools manager manager-phone
#
# Допълнителни env:
#   KCY_BUILD_VARIANT   debug | release | both   (за магазинните; дефолт debug)
#   KCY_STORES          "huawei" | "rustore" | "rustore huawei"  (за магазинните)
#   KCY_APPS_ONLY       ограничава магазинните до списък (иначе всички)
#   PUPIKES_DOM_DOMAIN  домейн за server.url на Дом (дефолт take.offbitch.com)
#
#   KCY_REBUILD=1       прави всичко наново; иначе се прави само промененото (отпечатъци: built.mjs)
#
# Нефатално: провал на един апп НЕ спира останалите (връща 0, за да продължи деплоят).
##############################################################################
set +e
RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'
CYAN=$'\033[0;36m'; GRAY=$'\033[0;90m'; BOLD=$'\033[1m'; NC=$'\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT" || exit 0
. "$SCRIPT_DIR/lib/resume.sh"
. "$SCRIPT_DIR/lib/eta.sh"
export KCY_ONLY_CHANGED=1
same()  { node "$SCRIPT_DIR/built.mjs" same "$1" >/dev/null; }   # 0 = кодът е същият и готовият файл е на място
built() { node "$SCRIPT_DIR/built.mjs" done "$1" || true; }

SCOPE="${BAC_SCOPE:-all}"
wanted() { [ "$SCOPE" != apps ] || case " $BAC_APPS " in *" $1 "*) true ;; *) false ;; esac; }
DOM_DOMAIN="${PUPIKES_DOM_DOMAIN:-take.offbitch.com}"

# Какво да билдна според обхвата
DO_STORE=0; DO_SENDTO=0; DO_DESK=0; DO_DOM=0; DO_APPS=0; DO_MPHONE=0; PRIV_ONLY=""
case "$SCOPE" in
    all)     DO_STORE=1; DO_SENDTO=1; DO_DESK=1; DO_DOM=1; DO_APPS=1; DO_MPHONE=1 ;;
    store)   DO_STORE=1 ;;
    private) DO_SENDTO=1; DO_DESK=1; DO_DOM=1; DO_APPS=1; DO_MPHONE=1 ;;
    exe)     DO_SENDTO=1; DO_DESK=1; DO_DOM=1; DO_APPS=1; PRIV_ONLY="exe" ;;   # магазинните са само APK → извън exe
    apk)     DO_STORE=1; DO_SENDTO=1; DO_DESK=1; DO_DOM=1; DO_MPHONE=1; PRIV_ONLY="apk" ;;
    sendto)  DO_SENDTO=1 ;;
    desk)    DO_DESK=1 ;;
    dom)     DO_DOM=1 ;;
    apps)    DO_APPS=1; case " $BAC_APPS " in *" manager-phone "*) DO_MPHONE=1 ;; esac ;;   # само изброените в BAC_APPS
    *)       echo -e "${YELLOW}! Непознат BAC_SCOPE='$SCOPE' — ползвам 'all'${NC}"; DO_STORE=1; DO_SENDTO=1; DO_DESK=1; DO_DOM=1; DO_APPS=1; DO_MPHONE=1 ;;
esac
# Ръчен override на формата за частните (exe|apk), независимо от обхвата — ползва се от 87/88.
[ -n "${BAC_PRIV_ONLY:-}" ] && PRIV_ONLY="$BAC_PRIV_ONLY"
# Изрично изключване на Pupikes Дом от билда (напр. точка 2 билдва Дом в отделна стъпка с отделен въпрос).
[ "${BAC_NO_DOM:-0}" = 1 ] && DO_DOM=0

echo -e "${BOLD}${CYAN}━━━ Компилация на клиентските приложения (обхват: ${SCOPE}) ━━━${NC}"

# ── План за „колко остава" (времената се помнят от миналия път; числата тук важат само първия) ──
eta_plan() {
    local d _v="${KCY_BUILD_VARIANT:-debug}" _n
    if [ "$DO_STORE" = 1 ]; then
        if [ "$_v" = debug ]; then printf 'store:debug\t2400\n'
        else for d in rustore/*/ huawei/*/; do d="${d%/}"; [ -f "$d/package.json" ] && [ -f "$d/capacitor.config.json" ] && basename "$d"; done | awk -v v="$_v" '!s[$0]++{print "rel:"$0":"v"\t75"}'; fi
    fi
    [ "$DO_SENDTO" = 1 ] && printf 'app:private/pupikes-sendto:%s\t90\n' "$PRIV_ONLY"
    [ "$DO_DESK" = 1 ] && printf 'app:private/pupikes-desk:%s\t90\n' "$PRIV_ONLY"
    [ "$DO_MPHONE" = 1 ] && [ "$PRIV_ONLY" != exe ] && printf 'app:manager-phone\t60\n'
    if [ "$DO_APPS" = 1 ] && [ "$PRIV_ONLY" != apk ]; then printf 'app:club\t60\n'; [ "$SCOPE" = apps ] || printf 'app:club-portable\t45\nexe:install-n-learn:portable\t30\nexe:manager:portable\t60\n'; for _n in authenticator organizer chat install-n-learn ai accounting tools manager; do printf 'exe:%s\t60\n' "$_n"; done; fi
    [ "$DO_DOM" = 1 ] && printf 'app:dom:%s\t300\n' "$PRIV_ONLY"
}
eta_start 97 < <(eta_plan)

# ─────────────────────────── 1) Магазинни апове ───────────────────────────
if [ "$DO_STORE" = 1 ]; then
    echo ""
    echo -e "${CYAN}▶ Магазинни апове (rustore/huawei) — вариант: ${KCY_BUILD_VARIANT:-debug} · магазини: ${KCY_STORES:-rustore huawei}${NC}"
    case "${KCY_BUILD_VARIANT:-debug}" in
        release) KCY_BUILD_VARIANT=release bash "$SCRIPT_DIR/release-apks.sh" \
                    || echo -e "  ${YELLOW}! магазинният билд върна грешка — продължавам${NC}" ;;
        both)    KCY_BUILD_VARIANT=both    bash "$SCRIPT_DIR/release-apks.sh" \
                    || echo -e "  ${YELLOW}! магазинният билд върна грешка — продължавам${NC}" ;;
        *)       eta_step store:debug "магазинните приложения"; bash "$SCRIPT_DIR/build-mobile-apps.sh" all \
                    || echo -e "  ${YELLOW}! магазинният билд върна грешка — продължавам${NC}" ;;
    esac
fi

# ─── Хелпър за Electron+Capacitor апп (SendTo / Desk) → <dir>/release/ ───
# PD_ONLY: "exe" само .exe · "apk" само APK · празно = и двете. Нефатално.
build_ecap_app() {
    local dir="$1" label="$2" pub="$3" pc="${4:-$3}"   # pub = име на APK-то в apk/, pc = на .exe (ако е друго)
    local key="app:$1:${PRIV_ONLY}"
    echo ""
    echo -e "${CYAN}▶ ${label} (${dir})${NC}"
    if rs_done "$key" "$dir" app-shared/auto-update app-shared/android-apk; then eta_skip "$key"; echo -e "  ${GREEN}✓ вече е билднат при предишното пускане${NC}"; return 0; fi
    if same "$key"; then eta_skip "$key"; rs_mark "$key"; echo -e "  ${GREEN}✓ няма промяна — остава готовият файл${NC}"; return 0; fi
    rs_at "билд на ${label}"; eta_step "$key" "$label"
    if ! command -v npm >/dev/null 2>&1; then
        echo -e "  ${YELLOW}! npm липсва — прескачам ${label}.${NC}"; return 0
    fi
    if [ ! -d "$PROJECT_ROOT/$dir" ]; then
        echo -e "  ${YELLOW}! Няма папка ${dir} — прескачам.${NC}"; return 0
    fi
    ( cd "$PROJECT_ROOT/$dir" || exit 0
      set -o pipefail; _bad=0   # без pipefail „| tail" скрива провалите
      [ -f build-tools/stamp-version.cjs ] && node build-tools/stamp-version.cjs || true
      echo -e "  ${GRAY}  npm install…${NC}"
      npm install --no-audit --no-fund 2>&1 | tail -3 || echo -e "  ${YELLOW}  ! npm install даде грешка${NC}"
      node "$SCRIPT_DIR/desktop-prebuild.cjs" "$dir" electron/pupikes-updater || exit 1   # ъпдейтър + версия (вдига я само при променен код)
      if [ "${PRIV_ONLY}" != "apk" ]; then
          echo -e "  ${GRAY}  Windows .exe (electron-builder) → release/…${NC}"
          npm run dist 2>&1 | tail -4 || { _bad=1; echo -e "  ${YELLOW}  ! .exe билдът се провали — пропуснато${NC}"; }
      fi
      if [ "${PRIV_ONLY}" = "exe" ]; then
          : # само .exe
      elif [ -n "${ANDROID_HOME:-}" ] || [ -n "${ANDROID_SDK_ROOT:-}" ]; then
          echo -e "  ${GRAY}  Android APK → release/…${NC}"
          # постоянен подпис, разрешения, ъпдейтър; копира и в apk/other/site за точка 8
          node "$PROJECT_ROOT/app-shared/android-apk/build.cjs" "$dir" "$pub" 2>&1 | tail -4 || { _bad=1; echo -e "  ${YELLOW}  ! APK билдът се провали — пропуснато${NC}"; }
      else
          echo -e "  ${YELLOW}  APK пропуснат: няма Android SDK (ANDROID_HOME) на тази машина.${NC}"
      fi
      [ -d release ] && { echo -e "  ${GREEN}  Готово в ${dir}/release/:${NC}"; ls -1 release 2>/dev/null | grep -vi '^readme' | sed 's/^/      • /' || true; }
      # Най-новият portable .exe → apk/<pub> (оттам точка 8 / sync-apps го качва на pupikes.app,
      # където се сваля от картата на приложението; описан е в apk/catalog.json → files.windows).
      if [ -n "$pub" ]; then
          [ "${PRIV_ONLY}" = "apk" ] || node "$SCRIPT_DIR/publish-desktop.cjs" "$dir" release "${dir##*/}" "$pc" || _bad=1
      fi
      exit "$_bad"
    ) && { rs_mark "$key"; built "$key"; } || rs_fail "$key"
    return 0
}

[ "$DO_SENDTO" = 1 ] && build_ecap_app "private/pupikes-sendto" "Pupikes SendTo" "PupikesSendTo" "Pupikes-SendTo"      # APK-то остава със старото име на файла
[ "$DO_DESK"   = 1 ] && build_ecap_app "private/pupikes-desk"   "Pupikes Desk"   "Pupikes-Desk"

# ─── Pupikes-Manager за телефон: носи SendTo, Desk, Authenticator и Chat → билдва се след тях ───
if [ "$DO_MPHONE" = 1 ] && [ "$PRIV_ONLY" != "exe" ]; then
    echo ""; echo -e "${CYAN}▶ Pupikes-Manager за телефон (desktop/pupikes-apps/manager-phone)${NC}"
    if rs_done "app:manager-phone" desktop/pupikes-apps/manager-phone desktop/pupikes-apps/manager app-shared private/pupikes-sendto private/pupikes-desk rustore/authenticator rustore/chat; then eta_skip "app:manager-phone"; echo -e "  ${GREEN}✓ вече е билднат при предишното пускане${NC}"
    elif same "app:manager-phone"; then eta_skip "app:manager-phone"; rs_mark "app:manager-phone"; echo -e "  ${GREEN}✓ няма промяна — остава готовият файл${NC}"
    elif [ -z "${ANDROID_HOME:-}${ANDROID_SDK_ROOT:-}" ]; then echo -e "  ${YELLOW}! няма Android SDK (ANDROID_HOME) — пропуснат${NC}"
    else
        rs_at "билд на Pupikes-Manager за телефон"; eta_step "app:manager-phone" "Pupikes-Manager за телефон"
        node "$PROJECT_ROOT/app-shared/android-apk/build.cjs" desktop/pupikes-apps/manager-phone Pupikes-Manager 2>&1 | tail -8
        [ "${PIPESTATUS[0]}" = 0 ] && { rs_mark "app:manager-phone"; built "app:manager-phone"; } || { rs_fail "app:manager-phone"; echo -e "  ${YELLOW}! Pupikes-Manager за телефон не се билдна${NC}"; }
    fi
fi

# ─── Club-Manager + Manager, Authenticator, Organizer, Chat, Learn (само .exe; сами се копират в apk/) ───
# Pupikes-Manager носи всички останали в инсталатора си → билдва се последен.
if [ "$DO_APPS" = 1 ] && [ "$PRIV_ONLY" != "apk" ]; then
    echo ""
    if command -v node >/dev/null 2>&1; then
        wanted club && echo -e "${CYAN}▶ Pupikes-Club-Manager-admin + Client-office + Client-home (private/pupikes-lock)${NC}"
        if ! wanted club; then eta_skip "app:club"
        elif rs_done "app:club" private/pupikes-lock app-shared/auto-update; then eta_skip "app:club"; echo -e "  ${GREEN}✓ вече е билднат при предишното пускане${NC}"
        elif same "app:club" && same "app:club-clients"; then eta_skip "app:club"; rs_mark "app:club"; echo -e "  ${GREEN}✓ няма промяна — остава готовият файл${NC}"
        else
        rs_at "билд на Pupikes-Club-Manager"; eta_step "app:club" "Pupikes-Club-Manager"
        ( cd "$PROJECT_ROOT/private/pupikes-lock" || exit 1
          [ -d node_modules ] || npm install --no-audit --no-fund 2>&1 | tail -3
          node "$SCRIPT_DIR/desktop-prebuild.cjs" private/pupikes-lock shared/pupikes-updater || exit 1
          # Променено ли е само в -admin, -office и -home остават готовите: не се сменя версията им и не се качват пак
          _only=""; if same "app:club-clients"; then _only=admin; echo -e "  ${GREEN}✓ -office и -home: няма промяна — остават готовите${NC}"; fi
          npm run dist -- $_only >release-build.log 2>&1 || { tail -5 release-build.log; exit 1; }
          rm -f release-build.log   # build-variants.cjs сам слага клиентските в apk/; админската остава в release/
        ) && { rs_mark "app:club"; built "app:club"; built "app:club-clients"; } || { rs_fail "app:club"; echo -e "  ${YELLOW}  ! Club-Manager не се билдна — пропуснато${NC}"; }
        fi
        # Portable на -office и -home: само в точка 7 (всички приложения). Остават в private/pupikes-lock/release, не се качват на сайта.
        if [ "$SCOPE" != apps ]; then
            if same "app:club-portable"; then eta_skip "app:club-portable"
            else
                eta_step "app:club-portable" "portable на клуба"
                ( cd "$PROJECT_ROOT/private/pupikes-lock" && node build-variants.cjs office home --portable ) && built "app:club-portable" || echo -e "  ${YELLOW}! portable на клуба не се направи — пропуснато${NC}"
            fi
        fi
        # Програмите: готовите от предишното пускане се прескачат. Manager носи всички → зависи от кода на всички.
        _todo=()
        for _n in authenticator organizer chat install-n-learn ai accounting tools manager; do
            wanted "$_n" || { eta_skip "exe:$_n"; continue; }
            case "$_n" in
                authenticator)   _src=(rustore/authenticator) ;;
                accounting)      _src=(private/pupikes-lock/shared) ;;
                install-n-learn) _src=(private/pupikes-lock private/migrate-bot/app-install.mjs) ;;
                tools)           _src=(rustore/services-toolkit) ;;
                manager)         _src=(desktop/pupikes-apps private/pupikes-lock private/pupikes-desk private/pupikes-sendto rustore/authenticator) ;;
                *)               _src=() ;;
            esac
            if rs_done "exe:$_n" "desktop/pupikes-apps/$_n" desktop/pupikes-apps/build.cjs app-shared/auto-update "${_src[@]}"; then eta_skip "exe:$_n"; echo -e "  ${GREEN}✓ ${_n}: вече е билдната при предишното пускане${NC}"
            elif same "exe:$_n"; then eta_skip "exe:$_n"; rs_mark "exe:$_n"; echo -e "  ${GREEN}✓ ${_n}: няма промяна — остава готовият файл${NC}"
            else _todo+=("$_n"); rs_fail "exe:$_n"; fi   # „провалена", докато build.cjs не я отбележи като готова
        done
        [ "${#_todo[@]}" -eq 0 ] || { rs_at "билд на програмите: ${_todo[*]}"; node "$PROJECT_ROOT/desktop/pupikes-apps/build.cjs" "${_todo[@]}"; } || echo -e "  ${YELLOW}  ! някоя от програмите не се билдна — виж горе${NC}"
        # Portable на Install-n-Learn и Manager: и те само в точка 7, при portable на клуба (не се качват).
        if [ "$SCOPE" != apps ]; then for _n in install-n-learn manager; do
            if same "exe:$_n:portable"; then eta_skip "exe:$_n:portable"; continue; fi
            eta_step "exe:$_n:portable" "portable на $_n"
            node "$PROJECT_ROOT/desktop/pupikes-apps/build.cjs" "$_n" --portable && built "exe:$_n:portable" || echo -e "  ${YELLOW}! portable на $_n не се направи — пропуснато${NC}"
        done; fi
    else echo -e "  ${YELLOW}! node липсва — прескачам desktop/pupikes-apps.${NC}"; fi
fi

# ─────────────────────── Pupikes Дом (5 роли обвивки) ───────────────────────
if [ "$DO_DOM" = 1 ]; then
    echo ""
    echo -e "${CYAN}▶ Pupikes Дом — обвивки (private/pupikes-dom/apps) · домейн: ${DOM_DOMAIN}${NC}"
    if ! command -v npm >/dev/null 2>&1; then
        echo -e "  ${YELLOW}! npm липсва — прескачам Дом.${NC}"
    elif [ ! -d "$PROJECT_ROOT/private/pupikes-dom/apps" ]; then
        echo -e "  ${YELLOW}! Няма private/pupikes-dom/apps — прескачам.${NC}"
    elif rs_done "app:dom:${PRIV_ONLY}" private/pupikes-dom/apps app-shared/auto-update; then eta_skip "app:dom:${PRIV_ONLY}"; echo -e "  ${GREEN}✓ вече е билднат при предишното пускане${NC}"
    elif same "app:dom:${PRIV_ONLY}"; then eta_skip "app:dom:${PRIV_ONLY}"; rs_mark "app:dom:${PRIV_ONLY}"; echo -e "  ${GREEN}✓ няма промяна — остава готовият файл${NC}"
    else
        rs_at "билд на Pupikes Дом"; eta_step "app:dom:${PRIV_ONLY}" "Pupikes Дом"
        ( cd "$PROJECT_ROOT/private/pupikes-dom/apps" || exit 0
          [ -d node_modules ] || npm install --no-audit --no-fund 2>&1 | tail -3
          node "$SCRIPT_DIR/desktop-prebuild.cjs" private/pupikes-dom/apps electron/pupikes-updater --gated
          case "$PRIV_ONLY" in
              exe) node build.cjs --only exe --domain "$DOM_DOMAIN" ;;
              apk) node build.cjs --only apk --domain "$DOM_DOMAIN" ;;
              *)   node build.cjs --domain "$DOM_DOMAIN" ;;
          esac ) && { rs_mark "app:dom:${PRIV_ONLY}"; built "app:dom:${PRIV_ONLY}"; } || { rs_fail "app:dom:${PRIV_ONLY}"; echo -e "  ${YELLOW}  ! Дом билдът върна грешка — провери Node/Android SDK${NC}"; }
    fi
fi

echo ""
eta_end
echo -e "${GREEN}✓ Компилацията приключи (обхват: ${SCOPE}). Артефактите са в release/ на всяко приложение.${NC}"
exit 0
