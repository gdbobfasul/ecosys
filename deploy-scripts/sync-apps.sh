#!/bin/bash
# Version: 1.0253
##############################################################################
# Pupikes — Прехвърли САМО приложенията (папката apk/: каталог + инсталационни
# файлове) към ЕДИН ИЛИ ПОВЕЧЕ сървъра, последователно. Архивира веднъж, качва
# към всеки target, активира през whitelist-нат сървърен приемник (17-sync-apps.sh)
# → overlay в /var/www/html/apk. БЕЗ рестарт (nginx сервира статично).
#
#   ./deploy-scripts/sync-apps.sh                 # пита (пресети: prod+vm, prod+…)
#   ./deploy-scripts/sync-apps.sh prod vm         # директно към тези цели, последователно
#   KCY_SYNC_FILES="apk/a.exe apk/b.exe"          # САМО тези файлове + списъка с версии (вика го upload-group.sh)
##############################################################################
trap '[ -n "$KCY_NO_PAUSE" ] || { echo ""; echo "Натисни Enter за затваряне..."; read DUMMY; }' EXIT

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
# Прекъсваемо изчакване между мрежови опити (Ctrl+D = спри, Enter = веднага). Fallback: sleep.
. "$SCRIPT_DIR/lib/net-retry.sh" 2>/dev/null || true
. "$SCRIPT_DIR/lib/eta.sh"   # процент и оставащо време
command -v net_wait >/dev/null 2>&1 || net_wait() { sleep "${1:-15}"; return 0; }
cd "$PROJECT_ROOT"

RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
STAGING="/var/www/deploy"
# Прогресът (проценти) отива ПРАВО на екрана: изходът на менюто минава през tee (лог) и там scp мълчи.
TTY=/dev/null; { : > /dev/tty; } 2>/dev/null && TTY=/dev/tty
PROJECT_DIR="/var/www/kcy-ecosystem"
REMOTE_SCRIPT="${KCY_REMOTE_SYNC:-${PROJECT_DIR}/deploy-scripts/server/17-sync-apps.sh}"

[ -d apk ] || { echo -e "${RED}Няма папка apk/ в проекта — първо билдни приложенията.${NC}"; exit 1; }
[ -f apk/index.html ] || echo -e "${YELLOW}! няма apk/index.html (каталожната страница) — качвам каквото има.${NC}"

[ -f .deploy-targets ] && source .deploy-targets
list_targets() { [ -f .deploy-targets ] && grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u; }
have_target() { local v="TARGET_${1}_SERVER"; [ -n "${!v}" ]; }

# ── избор на цели ──
declare -a TARGETS=()
if [ "$#" -gt 0 ]; then
    TARGETS=("$@")                                  # подадени наготово (напр. от билда)
else
    echo ""; echo "  Къде да кача приложенията (2 последователни места)?"
    echo "  (production ВИНАГИ през Tailscale — стабилно; пада на публичния само ако TS е спрян)"
    echo "    1) само production (Tailscale) — препоръчано"
    echo "    2) production (Tailscale) + виртуалната машина"
    echo "    3) само виртуалната машина"
    echo "    5) отказ"
    echo ""; read -p "  Избери [1-3/5, Enter=1]: " PICK
    case "$PICK" in
        2) TARGETS=(prodts vm) ;;
        3) TARGETS=(vm) ;;
        5) echo "Отказано"; exit 0 ;;
        *) TARGETS=(prodts) ;;
    esac
fi

# махни несъществуващи цели (напр. ако vm/prodts не са конфигурирани)
declare -a VALID=()
for t in "${TARGETS[@]}"; do
    if have_target "$t"; then VALID+=("$t"); else echo -e "${YELLOW}! целта '$t' не е в .deploy-targets — пропускам${NC}"; fi
done
[ "${#VALID[@]}" -eq 0 ] && { echo -e "${RED}Няма валидна цел.${NC}"; exit 1; }

# ── Покритие ПРЕДИ качване: кои апове изобщо нямат построен release APK (значи няма да се качат
#    и ще дадат 404 на сайта). Информативно — пропуска се, ако node липсва. ──
[ -n "$KCY_SYNC_FILES" ] || node deploy-scripts/apk-coverage.mjs --summary 2>/dev/null || true
echo ""

# ── ДЕЛТА КАЧВАНЕ (мащабируемо). НЕ тарваме всичко наведнъж (расте → таймаут при 2-4+ GB), а
#    качваме само ПРОМЕНЕНИТЕ/новите release файлове спрямо това, което сървърът ВЕЧЕ има
#    (сравнение по sha1 през ssh — без нужда от rsync на клиента). Дори при 10 GB общо, ако са
#    се сменили 2 апа → качват се само те. Каталожните файлове вървят ВИНАГИ (малки). DEBUG — никога.
#    Кандидати: release .apk (по slug при KCY_APPS_ONLY) + десктоп .exe.
WEB_APK="/var/www/html/apk"
# НОВА структура: release APK са в apk/<магазин>/release/ ; каталог + .exe са в apk/ (най-горе).
# СЪРВЪРЪТ получава ПЛОСКО (само release, по basename) — затова качваме apk/*/release/*.apk + каталога.
# Списъкът „Още от Pupikes" (лапата) с цените: приложенията го теглят от https://pupikes.app/promo.json
[ -z "$KCY_SYNC_FILES" ] && [ -f app-shared/promo-catalog.json ] && cp -f app-shared/promo-catalog.json apk/promo.json
declare -a CAND_CAT=() CAND_BIN=()
while IFS= read -r f; do CAND_CAT+=("$f"); done < <(find apk -maxdepth 1 -type f ! -name '*.apk' ! -name '*.exe' ! -name '*.pack')
# САМО избраните магазини (KCY_STORES): избереш Huawei → нула RuStore в качването. По подр. двата.
STORES="${KCY_STORES:-rustore huawei}"
if [ -n "$KCY_APPS_ONLY" ]; then
    for nm in $KCY_APPS_ONLY; do
        slug="$(node deploy-scripts/apk-slug.mjs "$nm" 2>/dev/null)"; [ -z "$slug" ] && slug="$nm"
        # ТОЧЕН суфикс на магазина (НЕ „${slug}-*-release.apk" — то заглъща под-аповете:
        # напр. slug „Pupikes-Toolkit" хващаше и „Pupikes-Toolkit-Scraper-…" → двойно качване).
        for st in $STORES; do
            while IFS= read -r f; do CAND_BIN+=("$f"); done < <(find apk -type f -path '*/release/*' -name "${slug}-${st}-release.apk")
        done
        while IFS= read -r f; do CAND_BIN+=("$f"); done < <(find apk -maxdepth 1 -type f -name "${nm}-*.exe")
    done
    echo -e "  ${CYAN}само избрани: ${KCY_APPS_ONLY} · магазини: ${STORES}${NC}"
else
    for st in $STORES; do
        while IFS= read -r f; do CAND_BIN+=("$f"); done < <(find apk -type f -path '*/release/*' -name "*-${st}-release.apk")
    done
    while IFS= read -r f; do CAND_BIN+=("$f"); done < <(find apk -maxdepth 1 -type f \( -name '*.exe' -o -name '*.pack' \))   # .pack = снимките към уроците
fi
# дедупликация по basename (предпазна мрежа: един и същ APK да не влиза в списъка два пъти)
if [ "${#CAND_BIN[@]}" -gt 0 ]; then
    declare -A _seen_bn=(); declare -a _uniq_bin=()
    for f in "${CAND_BIN[@]}"; do b="$(basename "$f")"; [ -n "${_seen_bn[$b]:-}" ] && continue; _seen_bn["$b"]=1; _uniq_bin+=("$f"); done
    CAND_BIN=("${_uniq_bin[@]}")
fi

# За сайта върви изданието, което само се обновява (apk/<магазин>/site/) — ако е построено; иначе магазинното.
for i in "${!CAND_BIN[@]}"; do
    s="${CAND_BIN[$i]/\/release\//\/site\/}"; [ -f "$s" ] && CAND_BIN[$i]="$s"
done
# Телефонните версии на частните приложения (Desk/SendTo/Дом) — от точки 87/88/95/97.
if [ -z "$KCY_APPS_ONLY" ]; then for f in apk/other/site/*-release.apk; do [ -f "$f" ] && CAND_BIN+=("$f"); done; fi
# Само избрани файлове: другите приложения не се пипат; самата страница (index.html) върви винаги, на сайта се сменят само тези версии.
if [ -n "$KCY_SYNC_FILES" ]; then
    CAND_CAT=("apk/index.html"); CAND_BIN=(); [ "${KCY_SYNC_CATALOG:-0}" = 1 ] && CAND_CAT+=("apk/catalog.json")
    for f in $KCY_SYNC_FILES; do [ -s "$f" ] || { echo -e "${RED}✗ няма ${f} — първо създай инсталаторите${NC}"; exit 1; }; CAND_BIN+=("$f"); done
fi
# Списъкът с версии, по който приложенията разбират, че има ъпдейт (apk/updates.json).
node deploy-scripts/gen-updates.mjs "${CAND_BIN[@]}" || { echo -e "${RED}✗ списъкът с версиите не се направи — спирам, за да не остане разминат със сайта${NC}"; exit 1; }
[[ " ${CAND_CAT[*]} " == *" apk/updates.json "* ]] || CAND_CAT+=("apk/updates.json")

eta_start upload < <(printf '%s\t%s\n' compare 90 icons 60 apply 60)   # в точка 8 важи нейният план
eta_step compare "сравнявам файловете със сървъра"
# локални sha1 на бинарните кандидати (за сравнение със сървъра)
declare -A LH=()
for f in "${CAND_BIN[@]}"; do LH["$(basename "$f")"]="$(sha1sum "$f" | cut -d' ' -f1)"; done
echo ""; echo -e "  ${CYAN}[1] кандидати: ${#CAND_BIN[@]} release/exe + ${#CAND_CAT[@]} каталожни (качва се само делтата спрямо сървъра)${NC}"

# Отпечатъците на файлове в папка на сървъра → RH[име]. Връща 1, ако връзката не се вдигне: празен
# отговор от прекъсната връзка НЕ бива да се чете като „на сървъра няма нищо".
declare -A RH=()
remote_hashes() {   # <папка> <маска>
    local a out h n
    for a in 1 2 3 4 5 6; do
        out="$(limited 300 $SSH -n "${USER}@${SERVER}" "cd '$1' 2>/dev/null && sha1sum $2 2>/dev/null; echo KCY_OK")"
        case "$out" in *KCY_OK*)
            RH=(); while read -r h n; do [ -n "$n" ] && RH["$n"]="$h"; done <<< "$out"; return 0 ;; esac
        echo -e "      ${YELLOW}връзката прекъсна (опит $a) — пак след 10с…${NC}"; net_wait 10; [ $? -eq 2 ] && return 1
    done
    return 1
}
# Изпълнява команда с таван. Изтече ли времето, scp/sftp/ssh под нея се убиват ТВЪРДО: само с timeout
# scp остава да чака своя ssh, а той понякога не излиза, и качването стои с часове.
limited() {   # <секунди> <команда…>
    local lim="$1" me="$BASHPID" wd rc; shift
    (   trap 'exit 0' TERM; exec >/dev/null 2>&1
        end=$((SECONDS + lim)); while [ "$SECONDS" -lt "$end" ]; do sleep 1; done
        ps -ef | awk -v r="$me" 'NR>1{p[$2]=$3; c[$2]=$0} END{for(i in p){j=i;k=0;while(j in p&&j!=r&&k++<30)j=p[j]; if(j==r&&i!=r&&c[i]~/[ \/](scp|sftp|ssh)(\.exe)?( |$)/)print i}}' \
            | while read -r p; do /usr/bin/kill -f -9 "$p" || kill -9 "$p"; done
    ) & wd=$!
    "$@"; rc=$?
    kill "$wd" 2>/dev/null; wait "$wd" 2>/dev/null
    return "$rc"
}
# Качва един файл. Прекъснато качване продължава от мястото, до което е стигнало (sftp reput), и се сверява.
put_file() {   # <файл> <1 = на сървъра има започнат>
    local f="$1" part="$2" b a w=5 got lim; b="$(basename "$f")"
    # Увиснала връзка (стои отворена, а нищо не минава) не бива да държи цялото качване: таван 2 мин + 8 с на MB.
    lim=$((120 + $(stat -c%s "$f") / 131072))
    for a in 1 2 3 4 5 6 7 8 9 10; do
        if [ "$part" = 1 ]; then
            if printf 'progress\nreput "%s" "%s"\n' "$f" "${STAGE}/apk/${b}" | limited "$lim" $SFTP -b - "${USER}@${SERVER}" > "$TTY" 2>/dev/null; then :; fi
            got="$(limited 150 $SSH -n "${USER}@${SERVER}" "sha1sum '${STAGE}/apk/${b}' 2>/dev/null; stat -c 'SIZE %s' '${STAGE}/apk/${b}' 2>/dev/null; echo KCY_OK")"
            case "$got" in
                *"${LH[$b]}"*) return 0 ;;
                *KCY_OK*) # връзка има: ако е целият размер, но с друго съдържание → отначало
                    w=5; got="${got##*SIZE }"; got="${got%%[!0-9]*}"
                    if [ "${got:-0}" -ge "$(stat -c%s "$f")" ] || [ "${got:-0}" -eq 0 ]; then part=0; limited 60 $SSH -n "${USER}@${SERVER}" "rm -f '${STAGE}/apk/${b}'"; continue; fi ;;
            esac
        else
            limited "$lim" $SCP "$f" "${USER}@${SERVER}:${STAGE}/apk/${b}" > "$TTY" && return 0
            part=1
        fi
        [ "$a" = 10 ] && break
        echo -e "      ${YELLOW}прекъсна (опит $a от 10) — продължавам след ${w}с…${NC}"
        net_wait "$w"; [ $? -eq 2 ] && return 1
        w=$((w*2)); [ "$w" -gt 60 ] && w=60
    done
    return 1
}

# ── качи към всяка цел последователно ──
FAILED=()
for f in "${CAND_CAT[@]}"; do LH["$(basename "$f")"]="$(sha1sum "$f" | cut -d' ' -f1)"; done
for TNAME in "${VALID[@]}"; do
    sv="TARGET_${TNAME}_SERVER"; uv="TARGET_${TNAME}_USER"; pv="TARGET_${TNAME}_PORT"; lv="TARGET_${TNAME}_LABEL"
    SERVER="${!sv}"; USER="${!uv:-deploy}"; PORT="${!pv:-2222}"
    # production ВИНАГИ през Tailscale; ако TS е спрян (100.x недостъпен) → падни на публичния prod
    # (СЪЩИЯТ сървър, друг път). Така не удряме публичния fail2ban, освен когато няма избор.
    if [ "$TNAME" = "prodts" ] && ! timeout 4 bash -c "exec 3<>/dev/tcp/${SERVER}/${PORT}" 2>/dev/null; then
        if [ -n "${TARGET_prod_SERVER:-}" ]; then
            echo -e "  ${YELLOW}⚠ Tailscale (${SERVER}) недостъпен → падам на публичния път (${TARGET_prod_SERVER})${NC}"
            SERVER="${TARGET_prod_SERVER}"; USER="${TARGET_prod_USER:-deploy}"; PORT="${TARGET_prod_PORT:-2222}"
        fi
    fi
    echo ""; echo -e "${CYAN}══ $TNAME — ${!lv:-$TNAME} (${USER}@${SERVER}:${PORT}) ══${NC}"

    if ! timeout 3 bash -c "exec 3<>/dev/tcp/${SERVER}/${PORT}" 2>/dev/null; then
        for p in 22 2222; do timeout 3 bash -c "exec 3<>/dev/tcp/${SERVER}/${p}" 2>/dev/null && { PORT="$p"; break; }; done
    fi
    # keepalive държи връзката жива при мрежов трепет. (ControlMaster НЕ се ползва — този ssh на
    # Windows не мултиплексира надеждно. На Tailscale/VM няма fail2ban, тъй че файл-по-файл е ок.)
    SSH="ssh -o ConnectTimeout=90 -o ServerAliveInterval=30 -p ${PORT}"
    SCP="scp -o ConnectTimeout=90 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 -o TCPKeepAlive=yes -P ${PORT}"
    SFTP="sftp -o ConnectTimeout=90 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 -o TCPKeepAlive=yes -P ${PORT}"

    # Първи контакт — опитваме докато успеем или Ctrl+C (KCY_NET_MAX_ATTEMPTS=N за CI/краен брой).
    _nm="${KCY_NET_MAX_ATTEMPTS:-0}"; _a=0; _mk=0
    while :; do
        _a=$((_a+1)); $SSH -n "${USER}@${SERVER}" "mkdir -p ${STAGING}" && { _mk=1; break; }
        [ "$_nm" -gt 0 ] && [ "$_a" -ge "$_nm" ] && break
        echo -e "${YELLOW}  … няма достъп до ${STAGING} (опит ${_a}) — пак след 15с… (Ctrl+C/Ctrl+D за спиране)${NC}"; net_wait 15; [ $? -eq 2 ] && break
    done
    if [ "$_mk" != 1 ]; then echo -e "${RED}  ✗ няма достъп до ${STAGING}${NC}"; FAILED+=("$TNAME"); continue; fi

    # ДЕЛТА: вземи sha1 на вече качените release/exe на ТОЗИ сървър, тарни само различните/новите.
    if ! remote_hashes "$WEB_APK" '*-release.apk *.exe *.pack lesson-pics.json'; then echo -e "${RED}  ✗ сървърът не отговаря — пусни пак${NC}"; FAILED+=("$TNAME"); continue; fi
    declare -A SH=(); for b in "${!RH[@]}"; do SH["$b"]="${RH[$b]}"; done
    declare -a FILES=("${CAND_CAT[@]}")
    for f in "${CAND_BIN[@]}"; do b="$(basename "$f")"; [ "${SH[$b]:-x}" = "${LH[$b]}" ] || FILES+=("$f"); done
    _nbin=$(( ${#FILES[@]} - ${#CAND_CAT[@]} ))
    echo -e "${YELLOW}  [2] Делта за ${TNAME}: ${_nbin} нови/променени release + ${#CAND_CAT[@]} каталожни${NC}"
    # Качваме ФАЙЛ ПО ФАЙЛ в staging папка (НЕ един голям тар). Папката ОСТАВА при прекъсване → следващото
    # пускане продължава оттам. На сайта отива само пълен и сверен комплект (иначе updates.json би сочил липсващи).
    STAGE="${STAGING}/apk-stage"
    # Избраните имат своя папка, за да не изтрият започнатото общо качване; каквото то вече е качило, се взима оттам.
    if [ -n "$KCY_SYNC_FILES" ]; then
        STAGE="${STAGING}/apk-stage-izbrani"; _take=""; for f in "${CAND_BIN[@]}"; do _take+=" $(printf '%q' "$(basename "$f")")"; done
        $SSH -n "${USER}@${SERVER}" "mkdir -p '${STAGE}/apk' && cd '${STAGING}/apk-stage/apk' 2>/dev/null && for b in${_take}; do [ -f \"\$b\" ] && [ ! -e '${STAGE}/apk/'\"\$b\" ] && cp -p \"\$b\" '${STAGE}/apk/'; done; true"
    fi
    if ! $SSH -n "${USER}@${SERVER}" "mkdir -p '${STAGE}/apk' && rm -f ${STAGING}/pupikes-apps-*-${TNAME}.tgz" || ! remote_hashes "${STAGE}/apk" '*'; then
        echo -e "${RED}  ✗ сървърът не отговаря — пусни пак${NC}"; FAILED+=("$TNAME"); continue; fi
    # Останали от предишно пускане, които вече не са за качване → махат се, за да не върнат стара версия на сайта.
    declare -A WANT=(); for f in "${FILES[@]}"; do WANT["$(basename "$f")"]=1; done
    _old=""; for b in "${!RH[@]}"; do [ -n "${WANT[$b]:-}" ] || _old+=" $(printf '%q' "$b")"; done
    if [ -n "$_old" ] && ! $SSH -n "${USER}@${SERVER}" "cd '${STAGE}/apk' && rm -f --$_old"; then
        echo -e "${RED}  ✗ сървърът не отговаря — пусни пак${NC}"; FAILED+=("$TNAME"); continue; fi
    # По-малките първо (каталог + леки апове) → бърз видим напредък; големите игри накрая.
    IFS=$'\n' FILES=($(for f in "${FILES[@]}"; do printf '%s\t%s\n' "$(stat -c%s "$f" 2>/dev/null || echo 0)" "$f"; done | sort -n | cut -f2-)); unset IFS
    ntot=${#FILES[@]}; ni=0; nfail=0
    echo -e "  ${CYAN}качвам ${ntot} файла ФАЙЛ ПО ФАЙЛ (големите APK отнемат време — прогрес по-долу)${NC}"
    # План: секунди на MB от предишното качване (първия път — 5).
    _rate="$(cat "$ETA_DIR/upload.rate" 2>/dev/null)"; _rate="${_rate:-5}"; _upb=0; _ups=0
    eta_add < <(for f in "${FILES[@]}"; do b="$(basename "$f")"; [ "${RH[$b]:-}" = "${LH[$b]}" ] || printf 'up:%s:%s\t%s\n' "$TNAME" "$b" "$(stat -c%s "$f")"; done \
        | awk -F'\t' -v r="$_rate" '{printf "%s\t%d\t=\n", $1, $2/1048576*r+3}')
    eta_step compare -; [ -n "$ETA_LINE" ] && echo -e "  ${CYAN}⏱ ${ETA_LINE}${NC}"
    for f in "${FILES[@]}"; do
        ni=$((ni+1)); b="$(basename "$f")"; sz="$(du -h "$f" 2>/dev/null | cut -f1)"
        if [ "${RH[$b]:-}" = "${LH[$b]}" ]; then echo -e "    ${GREEN}✓ [${ni}/${ntot}] ${b} (${sz}) — вече е качен${NC}"; continue; fi
        _pt=0; [ -n "${RH[$b]:-}" ] && case "$b" in *.apk|*.exe|*.pack) _pt=1 ;; esac
        eta_step "up:$TNAME:$b" -
        echo -e "    ${CYAN}↑ [${ni}/${ntot}] ${b} (${sz})…$([ "$_pt" = 1 ] && echo ' (започнат — продължавам)')${ETA_LINE:+  ⏱ $ETA_LINE}${NC}"
        _t0=$(date +%s)
        put_file "$f" "$_pt" && { [ "$_pt" = 1 ] || { _upb=$((_upb+$(stat -c%s "$f"))); _ups=$((_ups+$(date +%s)-_t0)); }; } || { echo -e "      ${RED}✗ ${b} не се качи${NC}"; nfail=1; break; }
    done
    # Скоростта за следващия път (само ако е качено достатъчно, за да е вярна).
    [ "$_upb" -gt 30000000 ] && mkdir -p "$ETA_DIR" && awk -v s="$_ups" -v b="$_upb" 'BEGIN{printf "%.2f\n", s*1048576/b}' > "$ETA_DIR/upload.rate"
    # Сверка на целия комплект преди да отиде на сайта.
    if [ "$nfail" -eq 0 ]; then
        if remote_hashes "${STAGE}/apk" '*'; then
            for f in "${FILES[@]}"; do b="$(basename "$f")"; [ "${RH[$b]:-}" = "${LH[$b]}" ] || { echo -e "      ${RED}✗ ${b} не е цял на сървъра${NC}"; nfail=$((nfail+1)); }; done
        else nfail=1; fi
    fi
    if [ "$nfail" -gt 0 ]; then
        echo -e "  ${YELLOW}⚠ Качването не е довършено. Сайтът НЕ е променен, каченото е запазено — пусни същата точка пак и ще продължи оттук.${NC}"
        FAILED+=("$TNAME (недовършено — пусни пак)"); continue
    fi

    eta_step icons "иконите"
    # Икони на приложенията (apk/icons/*.png) — качват се В ПОДПАПКА (пътят се пази), защото
    # началната страница и админът ги четат от /icons/<ап>.png. Основният цикъл сплесква по basename,
    # затова тук отделен трансфер със запазен път apk/icons/.
    if [ -z "$KCY_SYNC_FILES" ] && [ -d apk/icons ]; then
        $SSH "${USER}@${SERVER}" "mkdir -p '${STAGE}/apk/icons'" >/dev/null 2>&1
        _ic=0; ICONS=(); for f in apk/icons/*; do [ -f "$f" ] && ICONS+=("$f"); done; _it=${#ICONS[@]}
        # По 10 в една връзка (една по една = ~5 с на икона) + процент на екрана.
        for ((i=0; i<_it; i+=10)); do
            part=("${ICONS[@]:i:10}")
            printf '\r  ↑ икони: %d%% (%d/%d)…   ' $((i*100/_it)) "$i" "$_it" > "$TTY"
            for a in 1 2 3; do $SCP -q "${part[@]}" "${USER}@${SERVER}:${STAGE}/apk/icons/" && { _ic=$((_ic+${#part[@]})); break; }; sleep 3; done
        done
        printf '\r%50s\r' '' > "$TTY"
        [ "$_ic" -lt "$_it" ] && echo -e "  ${YELLOW}⚠ $((_it-_ic)) икони не се качиха — пусни пак${NC}"
        echo -e "  ${CYAN}↑ икони: ${_ic} файла → apk/icons/${NC}"
    fi

    eta_step apply "слагане на сайта"
    # Сглоби apk/-архива НА СЪРВЪРА (бързо, локален диск) → подай на приемника. Така работи и със
    # СТАРИЯ приемник (очаква архив), без нужда от нов деплой. Само 1 малка ssh команда, не трансфер.
    REMOTE_TAR="${STAGING}/pupikes-apps-$(date +%s)-${TNAME}.tgz"
    if ! $SSH "${USER}@${SERVER}" "cd '${STAGE}' && tar czf '${REMOTE_TAR}' apk && { [ \"\$(df -Pk . | awk 'NR==2{print \$4}')\" -gt 6000000 ] || rm -rf apk; }"; then
        echo -e "  ${RED}✗ $TNAME — сглобяването на архива на сървъра се провали${NC}"; FAILED+=("$TNAME"); continue
    fi

    # Приемникът в staging се опреснява от проекта, за да важат и последните промени в него (спрени файлове и др.).
    case "$REMOTE_SCRIPT" in "$STAGING"/*)
        tr -d '\r' < deploy-scripts/server/17-sync-apps.sh | $SSH "${USER}@${SERVER}" "mkdir -p '${REMOTE_SCRIPT%/*}' && cat > '${REMOTE_SCRIPT}.new' && bash -n '${REMOTE_SCRIPT}.new' && chmod 755 '${REMOTE_SCRIPT}.new' && mv -f '${REMOTE_SCRIPT}.new' '${REMOTE_SCRIPT}'" \
            || echo -e "  ${YELLOW}! сървърният скрипт не се опресни — ползвам стария${NC}" ;;
    esac
    echo -e "${YELLOW}  [3] Прилагане на сървъра (overlay в /var/www/html/apk)...${NC}"
    if ssh -t -o ConnectTimeout=90 -o ServerAliveInterval=15 -p ${PORT} "${USER}@${SERVER}" "sudo ${REMOTE_SCRIPT} '${REMOTE_TAR}'"; then
        echo -e "  ${GREEN}✓ $TNAME — приложенията са прехвърлени${NC}"
        $SSH -n "${USER}@${SERVER}" "rm -rf '${STAGE}'" >/dev/null 2>&1
    else
        echo -e "  ${RED}✗ $TNAME — сървърната стъпка върна грешка${NC}"; FAILED+=("$TNAME")
    fi
done

eta_end
echo ""
if [ "${#FAILED[@]}" -eq 0 ]; then
    echo -e "${GREEN}✓ ГОТОВО — приложенията са качени на: ${VALID[*]}${NC}"
else
    echo -e "${RED}✗ Неуспешни: ${FAILED[*]}${NC}"
    echo -e "${YELLOW}  Ако иска и отказва парола (ПЪРВО ползване): пусни веднъж деплой на проекта + опцията за обновяване на правата (sudoers), после пак.${NC}"
fi

# ── В КРАЯ: правните документи на приложенията важат ли ОНЛАЙН (200, не 404) и конкретни ли са? ──
# Изисквано от Huawei/RuStore; хваща 404/чуждо ВЕДНАГА след качване на приложенията.
if [ -z "${KCY_IN_FULL_INSTALL:-}${KCY_SYNC_FILES:-}" ] && [ -f "deploy-scripts/check-legal-links.mjs" ] && command -v node >/dev/null 2>&1; then
  echo ""
  echo -e "${CYAN}═══ Правни документи (Privacy/Terms) — онлайн проверка ═══${NC}"
  # shellcheck disable=SC2086
  node deploy-scripts/check-legal-links.mjs ${KCY_APPS_ONLY:-} || \
    echo -e "  ${YELLOW}⚠ правни документи с проблем (липсва/чуждо/404) — виж горе; пусни точка 12 и провери пак${NC}"
fi

[ "${#FAILED[@]}" -eq 0 ]   # изходът казва дали качването е пълно (точките помнят завършените стъпки)
