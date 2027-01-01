#!/bin/bash
# Version: 1.0253
##############################################################################
# KCY Ecosystem — Start Menu
# Един menu item = един реален скрипт. Параметрите се питат след избор.
# Usage: ./deploy-scripts/00-menu.sh
##############################################################################

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

# Централно логване + сума на грешките за всяка точка (лог в private/bug-bot/start-menu-logs/ +
# лилав банер с броя грешки накрая). Виж lib/run-logger.sh.
[ -f "$SCRIPT_DIR/lib/run-logger.sh" ] && . "$SCRIPT_DIR/lib/run-logger.sh"
. "$SCRIPT_DIR/lib/resume.sh"   # „Да продължа ли от последното място?" за дългите точки

# Домейни от ЕДИННАТА конфигурация (private/configs/domains.conf) — нищо хардкоднато.
[ -f "private/configs/domains.conf" ] && . "private/configs/domains.conf"
# Зареди deploy таргетите (адреси/портове) — за да се показват в пикерите (опция 3/4 и т.н.)
[ -f .deploy-targets ] && . .deploy-targets

RED=$'\033[0;31m'; GREEN=$'\033[0;32m'
YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'
MAGENTA=$'\033[0;35m'; GRAY=$'\033[0;37m'
BLUE=$'\033[1;34m'; PINK=$'\033[38;5;218m'   # номерата на точките · заглавията на групите
BOLD=$'\033[1m'; NC=$'\033[0m'

trap 'echo ""; echo "Натисни Enter за затваряне..."; read DUMMY' EXIT
trap 'trap - EXIT; exit 129' HUP   # затворен с хиксчето прозорец: излиза веднага, без „Натисни Enter“

press_enter() { [ "${KCY_NO_PAUSE:-0}" = "1" ] && return 0; echo ""; read -p "Натисни Enter да продължиш... " _; }
run_cmd()     { echo ""; echo -e "${YELLOW}► $*${NC}"; echo ""; "$@"; press_enter; }

# Обхват на приложенията за билд/качване/деплой. Печата на STDOUT: „__ALL__" (всички) ИЛИ списък
# имена (интервал). Подсказките отиват на STDERR, за да не влизат в резултата. „Релийз" = видимите
# на pupikes.app (apk/catalog.json show:true). „Избрани" приема и ЕДНО име (както в точка 57).
release_scope() {
  local title="${1:-Кои приложения?}" pick names rel
  { echo ""; echo "  $title"
    echo "    1) Само приложенията за Релийз (видимите на pupikes.app)"
    echo "    2) ВСИЧКИ приложения"
    echo "    3) Избрани — едно или няколко имена (поименно, както в 57)"
    read -p "  Избери [1-3, Enter=1]: " pick
  } 1>&2
  case "$pick" in
    2) printf '__ALL__' ;;
    3) read -p "  Име(на) (интервал между тях, напр. newslator market-pulse): " names 1>&2; printf '%s' "$names" ;;
    *) rel="$(node "$SCRIPT_DIR/release-apps.mjs" 2>/dev/null | tr '\n' ' ')"
       if [ -z "${rel// /}" ]; then echo "  (не намерих релийз списъка → ВСИЧКИ)" 1>&2; printf '__ALL__'
       else echo "  → Релийз приложения ($(echo "$rel" | wc -w)): $rel" 1>&2; printf '%s' "$rel"; fi ;;
  esac
}

# ── ОБОБЩЕНИЕ след всеки отдалечен (SSH) скрипт от менюто ────────────────────
# Печата в КРАЯ ясен ред: коя опция/скрипт е пуснат, на кой сървър е качено/
# изпълнено, дроп на база данни (да/не) и резултат. Ползва глобалните CURRENT_OPT,
# PICK_SRV / PICK_USER / PICK_PORT, REMOTE, RC и DB_DROP_INFO (сетват се в блока).
# Връща ЗАГЛАВИЕТО на точка от менюто (от MENU_INDEX, пълнен от item()). По CURRENT_OPT по подр.
# Така завършващите съобщения говорят за ТОЧКАТА (какво прави), а НЕ за името на скрипта-файл.
menu_title() {
    # ВАЖНО: item() подава номерата С водещ интервал за подравняване (" 2") — затова
    # сравняваме БЕЗ интервали и от двете страни, иначе заглавието „не се намира" и
    # банерът изписваше безсмисленото „ТОЧКА 2 — точка 2".
    local n="${1:-$CURRENT_OPT}" e num rest
    n="${n// /}"
    for e in "${MENU_INDEX[@]}"; do
        num="${e%%|*}"; num="${num// /}"
        if [ "$num" = "$n" ]; then rest="${e#*|}"; printf '%s' "${rest%%|*}"; return; fi
    done
    printf 'точка %s' "$n"
}

# Интелигентно завършващо съобщение: ТОЧКАТА от менюто (номер + какво прави) + МАШИНАТА,
# на която се изпълни — НИКОГА името на скрипта-файл. За локални точки подай втори аргумент
# (напр. 'тази машина (локално)'); по подразбиране е избраният сървър PICK_SRV.
menu_done() {
    local rc="${1:-0}" where="${2:-${PICK_SRV:-тази машина}}"
    if [ "${rc}" -eq 0 ]; then
        echo -e "  ${GREEN}✓ Точка ${CURRENT_OPT:-?} — $(menu_title) · приключи успешно на ${BOLD}${where}${NC}${GREEN}.${NC}"
    else
        echo -e "  ${RED}✗ Точка ${CURRENT_OPT:-?} — $(menu_title) · грешка (exit ${rc}) на ${where}.${NC}"
    fi
}

print_run_summary() {
    local bar="════════════════════════════════════════════════════════════════"
    echo ""
    echo -e "${BOLD}${CYAN}${bar}${NC}"
    echo -e "${BOLD}${CYAN}▶  ТОЧКА ${CURRENT_OPT:-?} — $(menu_title)${NC}"
    echo -e "    Машина:      ${BOLD}${PICK_SRV}${NC}  ${GRAY}(${PICK_USER}@${PICK_SRV}:${PICK_PORT})${NC}"
    echo -e "    База данни:  ${DB_DROP_INFO:-не}"
    if [ "${RC:-1}" -eq 0 ]; then
        echo -e "    Резултат:    ${GREEN}✓ успех (exit 0) — точка ${CURRENT_OPT:-?} приключи на ${PICK_SRV}${NC}"
    else
        echo -e "    Резултат:    ${RED}✗ грешка (exit ${RC}) — точка ${CURRENT_OPT:-?} на ${PICK_SRV}${NC}"
    fi
    echo -e "${BOLD}${CYAN}${bar}${NC}"
}

# Избор на сървър (prod/vm/custom) от .deploy-targets — пази същия избор като опция 2/3.
# При успех сетва PICK_SRV / PICK_USER / PICK_PORT и връща 0; при отказ връща 1.
pick_target() {
    PICK_SRV=""; PICK_USER=""; PICK_PORT=""
    # Зареди TARGET_* променливите — иначе ${!s_var} indirect expansion връща празно.
    [ -f .deploy-targets ] && . .deploy-targets
    local IDX=1; local -a DT=()
    if [ -f .deploy-targets ]; then
        for t in $(grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u); do
            local s_var="TARGET_${t}_SERVER" u_var="TARGET_${t}_USER" p_var="TARGET_${t}_PORT" desc
            case "$t" in
                prod) desc="production сървър (живият сайт)";;
                vm)   desc="тестова виртуална машина";;
                *)    desc="$t";;
            esac
            echo -e "    $IDX) ${GREEN}$t${NC} — $desc  (${!u_var:-deploy}@${!s_var}:${!p_var:-22})" >&2
            DT[$IDX]="$t"; IDX=$((IDX+1))
        done
    fi
    echo -e "    $IDX) ${GREEN}custom${NC} — ръчно server/user/port" >&2
    local CUSTOM_IDX=$IDX PICK
    read -p "  Избери сървър [1-${IDX}]: " PICK
    [ -z "$PICK" ] && return 1
    if [ "$PICK" = "$CUSTOM_IDX" ]; then
        read -p "  Server (IP/hostname): " PICK_SRV
        read -p "  Username: " PICK_USER
        read -p "  SSH port: " PICK_PORT
    elif [ -n "${DT[$PICK]}" ]; then
        local t="${DT[$PICK]}" s_var u_var p_var
        s_var="TARGET_${t}_SERVER"; u_var="TARGET_${t}_USER"; p_var="TARGET_${t}_PORT"
        PICK_SRV="${!s_var}"; PICK_USER="${!u_var:-deploy}"; PICK_PORT="${!p_var:-22}"
    else
        return 1
    fi
    [ -z "$PICK_USER" ] && PICK_USER=deploy
    [ -z "$PICK_PORT" ] && PICK_PORT=22
    return 0
}

# Компилира клиентските приложения ЛОКАЛНО (на тази Windows машина) и слага готовото в <app>/release/.
# Нефатално: ако липсва npm/toolchain/интернет за някоя форма — предупреждава и връща 0, за да продължи
# деплоят на сървъра. Викa се в началото на точки 87 (sendto) и 115 (desk) → „едно действие = всичко готово".
build_pupikes_client() {
    local app="$1"   # "sendto" | "desk"
    # Делегира към единния build-all-clients.sh (точка 7), за да НЯМА дублирана билд-логика.
    # PD_ONLY (по избор, "exe"|"apk") се предава през BAC_PRIV_ONLY.
    BAC_SCOPE="$app" BAC_PRIV_ONLY="${PD_ONLY:-}" bash "$SCRIPT_DIR/build-all-clients.sh"
    return 0
}

ask_choice() {
    local prompt="$1"; shift
    echo "" >&2
    echo "  $prompt" >&2
    local i=1
    local choices=("$@")
    for o in "${choices[@]}"; do echo "    $i) $o" >&2; i=$((i+1)); done
    echo "    0) Cancel" >&2
    read -p "    Избери [1-${#choices[@]}, 0]: " idx >&2
    if [[ "$idx" =~ ^[0-9]+$ ]] && [ "$idx" -ge 1 ] && [ "$idx" -le ${#choices[@]} ]; then
        echo "${choices[$((idx-1))]}"
    fi
}

# Заглавия с букви 14 пункта, а текстът остава нормален. Терминалът сам не може (само двойно по-големи) → прозорецът
# на Git Bash ги показва като картинки, нарисувани веднъж от lib/menu-titles.ps1. В друг прозорец: обикновен ред.
TITLES_DIR="private/bug-bot/built/menu-titles"; declare -A TITLE_PNG=(); TITLE_LIST=""
titles_load() {   # рисува наново само ако някое заглавие е сменено
    [ "$TERM_PROGRAM" = mintty ] || return
    local k w b; TITLE_LIST=""; TITLE_COLLECT=1; menu_body >/dev/null; TITLE_COLLECT=""
    mkdir -p "$TITLES_DIR"
    if [ ! -s "$TITLES_DIR/out.txt" ] || [ "$SCRIPT_DIR/lib/menu-titles.ps1" -nt "$TITLES_DIR/out.txt" ] || [ "$TITLE_LIST" != "$(cat "$TITLES_DIR/in.txt" 2>/dev/null)"$'\n' ]; then
        printf '%s' "$TITLE_LIST" > "$TITLES_DIR/in.txt"; rm -f "$TITLES_DIR/out.txt"
        powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$SCRIPT_DIR/lib/menu-titles.ps1")" "$(cygpath -w "$PWD/$TITLES_DIR/in.txt")" "$(cygpath -w "$PWD/$TITLES_DIR/out.txt")" >/dev/null 2>&1 </dev/null
    fi
    TITLE_PNG=(); [ -s "$TITLES_DIR/out.txt" ] || return
    while IFS=$'\t' read -r k w b; do [ "$w" -lt $(( COLUMNS * 8 )) ] && TITLE_PNG["$k"]="$b"; done < "$TITLES_DIR/out.txt"
}
# big_title <item|group> <номер> <текст>
big_title() {
    if [ -n "$TITLE_COLLECT" ]; then TITLE_LIST+="$1"$'\t'"$2"$'\t'"$3"$'\n'; return; fi
    local b="${TITLE_PNG["$1|$2|$3"]}"
    if [ -n "$b" ]; then printf '\033]1337;File=inline=1;height=2;preserveAspectRatio=1:%s\a' "$b"
    elif [ "$1" = item ]; then printf "  ${BLUE}%2s)${NC}  ${BOLD}%s${NC}\n" "$2" "$3"
    else echo "${PINK}  $3${NC}"; fi
}

# Print one menu item with 2-line description
MENU_INDEX=()   # пълни се от item() при всяко показване — за търсачката (виж search_menu)
item() {
    local num="$1"; local title="$2"; local desc1="$3"; local desc2="$4"; local note="$5"
    MENU_INDEX+=("${num}|${title}|${desc1} ${desc2} ${note}")
    big_title item "${num// /}" "$title"
    [ -n "$desc1" ] && echo -e "         ${GRAY}${desc1}${NC}"
    [ -n "$desc2" ] && echo -e "         ${GRAY}${desc2}${NC}"
    [ -n "$note" ] && echo -e "         ${YELLOW}${note}${NC}"
    echo ""
}

# Заглавие на група точки: номера, име и какво има вътре.
group() {
    echo -e "${PINK}════════════════════════════════════════════════════════════════════${NC}"
    big_title group "$1" "ТОЧКИ $1: $2"
    echo "  $3"
    echo ""
}

# Търсачка в менюто: филтрира опциите по дума (номер/заглавие/описание). Викана с „/дума".
search_menu() {
    local term="$1"
    [ -z "$term" ] && { echo "  Напиши дума след /, напр. /домейн"; return; }
    echo ""
    echo -e "  ${BOLD}${CYAN}Резултати за: ${term}${NC}"
    echo ""
    local found=0 entry num rest title
    for entry in "${MENU_INDEX[@]}"; do
        if printf '%s' "$entry" | grep -iq -- "$term"; then
            num="${entry%%|*}"; rest="${entry#*|}"; title="${rest%%|*}"
            printf "    ${BLUE}%2s)${NC}  %s\n" "$num" "$title"
            found=$((found+1))
        fi
    done
    [ "$found" = 0 ] && echo -e "    ${GRAY}(нищо намерено за: ${term})${NC}"
    echo ""
    echo -e "  ${GRAY}Намерени: ${found}. Въведи номер, за да пуснеш опцията.${NC}"
}

show_menu() {
    COLUMNS="$(stty size </dev/tty 2>/dev/null | cut -d" " -f2)"; COLUMNS="${COLUMNS:-100}"
    titles_load; clear; menu_body
}
menu_body() {
    MENU_INDEX=()   # нулирай индекса преди всяко изреждане (за търсачката)
    echo -e "${MAGENTA}╔════════════════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${MAGENTA}║         KCY Ecosystem — Admin Menu        $(date '+%Y-%m-%d %H:%M:%S')          ║${NC}"
    echo -e "${MAGENTA}╚════════════════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    group "1-19" "ЦЕЛИЯТ САЙТ И ВСИЧКИ ПРИЛОЖЕНИЯ НАВЕДНЪЖ" \
        "нов сървър, качване на сайта, създаване и качване на всички инсталатори, домейни, бази, пароли на сървъра"
    item " 1" "Bootstrap нов сървър + deploy" \
        "Изпълнява се ЕДИН път при нов VPS/VM. Генерира SSH ключ на Windows," \
        "копира го на сървъра, инсталира пакети, накрая пита да направи deploy."
    item " 2" "ПЪЛНА ИНСТАЛАЦИЯ на нов сървър" \
        "Едно действие: ПЪЛЕН билд на ВСИЧКИ приложения (= т.7: магазинни + SendTo/Desk/Дом) → deploy (код+.env) →" \
        "npm install (пита) → бази → услуги (chat/eco3/portals + HLB/WNB) → токен монитори. Пита: билд? асети? Drop бази?" \
        "За нов сървър или пълно пресъздаване от 0."
    item " 3" "SSH връзка към сървър (директно)" \
        "Отваря интерактивна SSH сесия в терминала. След избор питам коя машина:" \
        "1) прод — root@take.offbitch.com:2222   2) VM — виртуалната машина от .deploy-targets (ключ id_ed25519)."
    item " 4" "Deploy проекта" \
        "Архивира кода, качва на сървъра, разархивира, активира на production място." \
        "Извиква се при всяка промяна. След избор пита за target: vm / prod / custom." \
        "Презаписва стария .env."
    item " 5" "Прехвърли само СОРС (бърз)" \
        "Качва само кода (без видеа/картинки, без npm/реконфигурация) и рестартира" \
        "node сървисите (chat/eco3/portals/hlb/wnb + kcy-diag). Пита кой сървър. Overlay — не трие работещото."
    item " 6" "Прехвърли само АСЕТИ (видеа/картинки/css)" \
        "Качва само public/assets към живия web root. Пита кой сървър." \
        "Без рестарт, без реконфигурация — nginx сервира статично."
    item " 7" "Създай инсталаторите на ВСИЧКИ приложения: .apk за телефон и .exe за Windows" \
        "Взима кода на всяко приложение и го превръща в готов файл за инсталиране: .apk за телефон, .exe за Windows." \
        "Телефонните прави поотделно за RuStore и Huawei и ги подписва с нашия ключ. Готовите отиват в папка apk/ и release/." \
        "Пита кои да направи: всички / само за магазините / само частните / само за Windows / само за телефон." \
        "Прави само приложенията с промяна (има и избор „всички наново“). НИЩО не качва — за сайта после пусни т.8."
    item " 8" "Качи ВСИЧКО на pupikes.app и настрой целия сайт" \
        "Всички нови и променени приложения (.apk и .exe) + каталога. Файловете ги създава 7, пусни първо нея." \
        "Качва и правните страници (Terms, Privacy), слага паролата за Toolkit и Manager, оправя адресите и сертификатите (SSL)" \
        "и накрая проверява всяко приложение на живо. Трае часове — пускай я за през нощта; ако спре, продължава оттам." \
        "Пускай я и когато сайтът не се отваря (грешка 403/404). От нов компютър пита ВЕДНЪЖ паролата на сървъра."
    item " 9" "Update sudoers на сървъра" \
        "Дава SSH команда за update на sudoers entry (limited sudo за deploy user)." \
        "Изпълни когато добавиш нов скрипт или промениш разрешенията."
    item "10" "Setup wizard (.env)" \
        "Дава SSH команда за интерактивна .env конфигурация на сървъра." \
        "Питат се всички environment стойности; записват се в production .env."
    item "11" "Setup / Reset database" \
        "Дава SSH команда за setup на DB на сървъра (SQLite или PostgreSQL)." \
        "С опция reset — ! изтрива ВСИЧКИ данни от production базата."
    item "12" "Setup domain / SSL" \
        "Дава SSH команда за конфигурация на nginx + Let's Encrypt SSL certificate." \
        "Изисква вече настроен DNS A-запис към сървъра."
    item "13" "Service status" \
        "Дава SSH команда за 'systemctl status kcy-chat kcy-eco3 kcy-token-guard nginx'." \
        "Показва дали services работят, последни logs, exit codes."
    item "14" "View live logs" \
        "Дава SSH команда за 'journalctl -u kcy-chat -u kcy-eco3 -f' (live следене)." \
        "Полезно когато правиш deploy и искаш да видиш как се стартират."
    item "15" "Пусни Tailscale на сървъра" \
        "Включва частната връзка до сървъра, през която минават качванията. После тръгва сама и след рестарт на сървъра." \
        "Пусни я, когато при качване пише „Tailscale недостъпен“. Ако поиска вход, показва връзка за потвърждаване."
    item "16" "Setup failover proxy (VPS)" \
        "На production VPS: превръща nginx в reverse proxy към VM." \
        "Ако VM падне → VPS автоматично пое. Изисква Tailscale на двете машини."
    item "17" "Тест робот — инсталирай (Playwright + Chromium)" \
        "npm install + сваля Chromium на сървъра, прави папка за репорти, рестартира kcy-diag." \
        "После пускаш робота от админ менюто на сайта: Робот (/shared/robot.html)." \
        "Chromium яде RAM — на малък сървър пускай по едно обхождане."
    item "18" "Disable SSH password auth" \
        "! ОПАСНО! Изключва парола за SSH login (само ключ). Препоръчвам само за" \
        "сървъри с recovery console (DigitalOcean). НЕ за локалната VM!"
    item "19" "Toggle kcy-admin sudo" \
        "! ОПАСНО! Добавя/премахва kcy-admin от sudo групата. Влияе на root достъп." \
        "Двойно потвърждение (yes → no) за защита от случайно натискане."
    echo ""
    group "20-23" "РЕЗЕРВНИ КОПИЯ" \
        "копие на папката, на базите, на потребителите и на .env"
    item "20" "Бекъп + (по избор) преместване на папката" \
        "Пита: 1) бекъп? (авто ОС: Windows→RAR / Linux→tar, без билд артефакти)  2) да преместя ли" \
        "работната папка на нова дата (пази паметта на Claude). И двете по избор — казваш само каквото искаш."
    item "21" "SQLite DB → SQL dump" \
        "Експортира portal.db и eco3.db като .sql файлове в \$HOME/kcy-db-backup/." \
        "SQL dump-овете могат да се възстановят с 'sqlite3 db.sqlite < dump.sql'."
    item "22" "Portal users → CSV" \
        "Експортира portal_users таблицата в CSV (id, username, email, created_at)." \
        "Файл: \$HOME/portal-users-DATE.csv. Готов за Excel/Google Sheets."
    item "23" "Backup .env file" \
        "Копира private/configs/.env на \$HOME с timestamp. Permissions 600." \
        "Препоръчвам преди да правиш промени в .env."
    echo ""
    group "24-30" "НАСТРОЙКИ НА ПРОЕКТА НА ТОЗИ КОМПЮТЪР" \
        "файлът с паролите .env, списъкът със сървъри, npm пакети, чистене, версии"
    item "24" "Show ENV-EXAMPLE" \
        "Прочита и показва docs/ENV-EXAMPLE.env (шаблон с всички възможни настройки)." \
        "Полезно когато искаш да видиш какви environment променливи са нужни."
    item "25" "Edit .deploy-targets" \
        "Отваря nano за конфигурация на deploy targets (prod, vm, custom server-и)." \
        "Ако файлът не съществува, копира от .deploy-targets.example."
    item "26" "Edit local .env" \
        "Отваря nano за private/configs/.env (твоят локален environment файл)." \
        "Ако файлът не съществува, копира от ENV-EXAMPLE.env template."
    item "27" "Promote ENV-EXAMPLE → .env" \
        "Копира docs/ENV-EXAMPLE.env в private/configs/.env." \
        "Полезно за първоначална настройка — после редактираш стойностите."
    item "28" "npm install (ЛОКАЛНО — твоята машина)" \
        "Инсталира node_modules на ТВОЯТА машина (npm install --legacy-peer-deps в root-а)." \
        "За локален dev/тест (опции 40-43). За СЪРВЪРА → отговори 'y' на въпроса за npm в опция 2." \
        "Нужно след clone, промяна на package.json, или липсващи модули локално."
    item "29" "Clean caches" \
        "Изтрива всички node_modules/, artifacts/, cache/ папки в проекта." \
        "! След това трябва пак npm install. Полезно при странни bug-ове."
    item "30" "Status & info" \
        "Показва: версия на проекта, Node + npm версии, OS, deploy targets," \
        "локални DB файлове с размер, дали node_modules е инсталиран."
    echo ""
    group "31-34" "БАЗИ ДАННИ НА ТОЗИ КОМПЮТЪР (за проби)" \
        "Portal, ECO-3 и Chat: създаване, преглед, обновяване"
    item "31" "Init Portal база данни" \
        "Създава portals.db с 4 таблици: users, payments, scores, jobs." \
        "Безопасно за повторно изпълнение (CREATE IF NOT EXISTS)."
    item "32" "Init ECO-3 база данни" \
        "Създава eco3.db за AI Studio. Schema-та е дефинирана в private/eco-3/database/." \
        "Auto-създава се и при стартиране на eco-3 сървъра."
    item "33" "Portal DB stats" \
        "Показва списък на таблиците и брой записи във всяка." \
        "Read-only — само за информация."
    item "34" "Chat DB migrations" \
        "Прилага pending migrations за chat базата (нови таблици/колони)." \
        "Безопасно — пропуска вече приложени миграции."
    echo ""
    group "35-39" "КРИПТО ДОГОВОРИ В BSC" \
        "компилиране и пускане на KCY, Multi-Sig и BRCH1; пускането харчи истински BNB"
    item "35" "Compile contracts" \
        "Компилира Solidity контрактите → ABI + bytecode в artifacts/." \
        "Избор: всички / само KCY token / само BRCH1 token."
    item "36" "Deploy KCY token (mainnet)" \
        "Деплойва KCY-meme-1 token на BSC Mainnet. ! Харчи реален BNB за gas." \
        "Изисква 'DEPLOY' confirm. Изпълни се само веднъж в живота на токена."
    item "37" "Deploy Multi-Sig (mainnet)" \
        "Деплойва Multi-Sig wallet contract на BSC Mainnet. ! Харчи реален BNB." \
        "Изисква 'DEPLOY' confirm. След това адресът се записва в production .env."
    item "38" "Deploy BRCH1 token" \
        "Деплойва BeRicH 1 (BRCH1) token. testnet = безплатно (фалшив BNB)." \
        "mainnet = реален BNB за gas. След избор пита коя мрежа."
    item "39" "Verify BRCH1 on BscScan" \
        "Качва source code на контракта в BscScan за публична проверка." \
        "Без verify, BscScan показва само bytecode. След избор пита коя мрежа."
    echo ""
    group "40-43" "ПРОБИ НА ТОЗИ КОМПЮТЪР" \
        "автоматични тестове; локално пускане на чата и ECO-3"
    item "40" "Run tests" \
        "Изпълнява jest unit тестове. След избор пита кой test suite:" \
        "all (всички) / token / multisig / chat / mobile / portals / portals smoke (bash)."
    item "41" "Start chat service" \
        "Стартира chat backend локално на порт 3000." \
        "След избор пита: prod (node, без auto-reload) или dev (nodemon)."
    item "42" "Start eco-3 service" \
        "Стартира ECO-3 AI Studio backend локално на порт 3001." \
        "След избор пита: prod (node) или dev (nodemon)."
    item "43" "Start all services" \
        "Стартира chat + eco-3 паралелно в един процес (background)." \
        "Удобно за интегрални тестове. Ctrl+C спира двете заедно."
    echo ""
    group "45-49" "ОБНОВИ ЕДИН САЙТ" \
        "House-Look-Book, WhereNoBiz, Portals, Chat или ECO-3: база, админи и рестарт само на него"
    item "45" "House-Look-Book — обнови" \
        "Обновява HLB базата и рестартира kcy-hlb." \
        "Самостоятелно — пипа САМО HLB. (.env идва с опция 2.)" \
        "Създава/обновява HLB админи и модератори според .env."
    item "46" "WhereNoBiz — обнови" \
        "Обновява WNB базата и рестартира kcy-wnb." \
        "Самостоятелно — пипа САМО WNB." \
        "Създава/обновява WNB админи и модератори според .env."
    item "47" "Portals — обнови" \
        "Рестартира kcy-portals — при старта прилага схемата." \
        "Самостоятелно — пипа САМО portals." \
        "Създава/обновява portals админи и модератори според .env."
    item "48" "Chat — обнови" \
        "Рестартира kcy-chat (таблица admin_users)." \
        "Самостоятелно — пипа САМО chat." \
        "Създава/обновява chat админи и модератори според .env."
    item "49" "ECO-3 — обнови" \
        "Създава/обновява eco3_admins от .env, после рестартира kcy-eco3." \
        "Самостоятелно — пипа САМО eco3." \
        "Създава/обновява ECO-3 админи и модератори според .env."
    echo ""
    group "50-53" "ПУСНИ САЙТ ЗА ПЪРВИ ПЪТ НА СЪРВЪРА" \
        "House-Look-Book, WhereNoBiz, Find Best Price"
    item "50" "Deploy House-Look-Book УСЛУГА (systemd+nginx) → сървър" \
        "Вдига kcy-hlb услугата (node :3010) + nginx /houselookbook/, /api/hlb/." \
        "Самостоятелно — не пипа chat/eco3/portals. nginx маршрутът идва с опция 2."
    item "51" "Deploy WhereNoBiz УСЛУГА (systemd+nginx) → сървър" \
        "Вдига kcy-wnb услугата (node :3011) + nginx /wherenobiz/, /api/wnb/." \
        "Самостоятелно — не пипа chat/eco3/portals. nginx маршрутът идва с опция 2."
    item "52" "Deploy Find Best Price БАЗА (PostgreSQL) → сървър" \
        "Създава база findbestprice + потребител (FBP_PG_USER от .env), схема + админи." \
        "Самостоятелно (findbestprice). Само PostgreSQL."
    item "53" "Deploy Find Best Price УСЛУГА (systemd+nginx) → сървър" \
        "Вдига kcy-fbp услугата (node :3012) + nginx /find-best-price/, /api/fbp/." \
        "Самостоятелно — не пипа другите. nginx маршрутът идва с опция 2."
    echo ""
    group "56-59" "ТЕЛЕФОННИ ПРИЛОЖЕНИЯ ЗА RUSTORE И HUAWEI" \
        "инсталиране на средата, създаване на файловете, тестове"
    item "56" "Инсталирай мобилна среда (Android) → ЛОКАЛНО" \
        "JDK 17 + Android SDK + емулатор (headless) на ТАЗИ машина. Иска UAC (админ)." \
        "Проверки на версии + дискове + избор диск/папка за SDK. (Android Studio IDE е по избор.)"
    item "57" "Билд/компилирай мобилните апове (rustore/huawei) + качване" \
        "В началото пита за качване след билда: всички / избрани апове / без; и къде (prod / VM / Tailscale)." \
        "После билд (1 апп → двата магазина или 'a' = всички; selflearning-friend + десктоп .exe), после качва избраното."
    item "58" "Тест RUStore апове — консистентност + тест-робот" \
        "Статични проверки + безглав браузър над всички /rustore апове." \
        "Дали се билдват, дали стартират/'играят' + console грешки + скрийншоти."
    item "59" "Тест Huawei апове — консистентност + тест-робот" \
        "Статични проверки + безглав браузър над всички /huawei апове." \
        "Дали се билдват, дали стартират/'играят' + console грешки + скрийншоти."
    echo ""
    group "60-64" "НАПЪЛНИ САЙТОВЕТЕ С НАЧАЛНИ ДАННИ" \
        "потребители и отговори в чата, цени, липсващи бизнеси, модели къщи"
    item "60" "Чат — попълни системни потребители" \
        "Създава N бот-потребители от различни държави (флаг is_system=1) в чата." \
        "Питам колко. НЕ са реални хора — само оживяват чата."
    item "61" "Чат — авто-отговори на системните" \
        "Системните отговарят на реални хора: поздрав / как си / работа / 20+ комплимента." \
        "Разпознава намерение, отговаря на езика на държавата (15 езика)."
    item "62" "Find Best Price — попълни базата (системно / Google)" \
        "1) системен пълнеж БЕЗ Google (всички категории+услуги+части+ZERO PRICE, идемпотентно)." \
        "2) Google скрапер (реални цени, таван 3 заявки/ден). И двата маркират is_system."
    item "63" "WhereNoBiz — попълни липсващи бизнеси" \
        "Системни постове за липсващ бизнес по държави; описание на езика на държавата." \
        "Маркира is_system; системният няма телефон (не се договаря). Google до 1/ден."
    item "64" "House-Look-Book — генерирай модели къщи" \
        "Създава системни модели странни къщи (форма/покрив/етажи/стаи/цвят) — рендерират се." \
        "Параметрични, без картинки (надеждно); маркира is_system."
    echo ""
    group "69-77" "ТОКЕНИ" \
        "наблюдение, създаване на нов токен, пазар, охрана, портфейл, Telegram канал"
    item "69" "Token Monitor — настрой услуга (избери токен)" \
        "Вдига kcy-tokmon-<токен> (индексатор + dashboard + аларми) + nginx /tokmon/<токен>/." \
        "Отделно за всеки: token / brch1 / multisig. Чете on-chain, БЕЗ ключове (read-only)." \
        "Нужен е ethers на сървъра (опция 2 пълна инсталация го слага). Бездейства, докато не впишеш адреса."
    item "70" "MetaMask в Edge — отвори трезора на бота (гледаш на живо)" \
        "Показва регистъра на трезорите (wallet/vaults.json), избираш номер/адрес → отделен Edge профил с MetaMask;" \
        "сийдът се внася сам (после само отключва), мрежа от config, токени, баланс. Личният ти Edge НЕ се пипа."
    item "71" "АВТОПИЛОТ — нов токен от каталога (ти само превеждаш BNB)" \
        "Пита кой токен (id от каталога) и колко BNB за ликвидност; ботът пита кой трезор, отваря MetaMask, показва" \
        "адреса за превод, чака баланса, деплой + Vault Guard + страница /crypto/<име>/, пазар (PancakeSwap), охрана."
    item "72" "Каталог / пуснати / статус / цена / статистика / съвет" \
        "Подменю само за четене: каталог, пуснати, статус, цена, статистика, съвет, баланс; 8 = запиши токен от админ страницата;" \
        "9-12 = блокирани адреси, задържани преводи, whitelist, всички правила на V2 токена."
    item "73" "Пазар: добави / махни ликвидност / продай / изгори / изтегли BNB / блокирай" \
        "Подменю с реални транзакции от трезора. На mainnet иска потвърждение „да“ (реални пари). 6-8 = блокиране и отваряне на търговията;" \
        "9-16 = whitelist, решения за задържани преводи, спиране/пускане, настройки на правилата; 17-21 = LP сейф, собственост, спасяване, наблюдение."
    item "74" "Охрана (monitor) — пусни в отделен прозорец / спри" \
        "Пазачът авто-отменя подозрителни задържани преводи от трезора. Пуска се в нов прозорец; спира се по PID."
    item "75" "Портфейл: баланс / ключ за MetaMask / нов трезор / смяна на мрежа" \
        "Частен ключ с предупреждение; нов трезор с ДВОЙНО потвърждение (старият → wallet-backup-<дата>/, регистърът го пази);" \
        "activeNetwork testnet ↔ mainnet в config.json (ясно предупреждение за реални пари)."
    item "76" "Telegram канал на токените — настрой / тест / публикувай" \
        "Само СОБСТВЕН канал: бот от @BotFather като администратор на канала; token-ът е в wallet/telegram.json (извън git)." \
        "Авто-постове: нов токен / ликвидност / изгаряне / теглене / седмична статистика / ръст на цената — макс. 1 на 30 мин."
    item "77" "Guard — автоматична защита на токена (block / freeze / pause)" \
        "Проверява токена на 15 мин и действа САМО защитно: блокира отблокиран робот, замразява подозрителен превод;" \
        "при неясно/голямо (спад на LP/цена, сменен собственик) СПИРА търговията и те чака. Никога необратимо. Дневник wallet/guard.log."
    echo ""
    group "80-85" "РОБОТЪТ SELFLEARNING, AI ВРЪЗКАТА НА ПРИЛОЖЕНИЯТА И MEDIKIT" \
        "сървър и тестове на робота, видеокарта за него, Relay за аповете, справки за лекарства"
    item "80" "Deploy Selflearning Friend relay (systemd+nginx) → сървър" \
        "Вдига kcy-selflearning услугата (node :3013) + nginx /api/selflearning/." \
        "Канал „Слушай\" (queue) + knowledge snapshot, namespace по token. БЕЗ контакти/крипто." \
        "Самостоятелно — не пипа другите. nginx маршрутът идва с опция 2."
    item "81" "Свържи Selflearning робот към сървър (проверки + линк)" \
        "Избираш сървър (prod / VM / чужд при продажба), проверявам го (ОС/RAM/диск/Node/" \
        "порт/nginx) ПРЕДИ деплой. Правило: 1 сървър = 1 робот. После вдига relay-а + дава URL+token." \
        "Има режим за достъп по Tailscale — за телефон към VM без публичен домейн, валиден ts.net сертификат. Различен робот → --reset."
    item "82" "Тест-бот Selflearning — ВСИЧКИ тестове (знание + способности + сървър)" \
        "ЛОКАЛНО, и двата теста: 1) test-bot.mjs — 100 знание-заявки (търсене/дърво/цитати);" \
        "2) test-bot-tasks.mjs — YouTube/превод на 15 езика/връзка-прекъсване + безопасни задачи на" \
        "сървъра (тест1 + mkdir/ls/rm в пясъчника). С token → live към relay-а; без token → DRY-RUN."
    item "83" "Deploy Pupikes Relay (API прокси за аповете, systemd+nginx) → сървър"         "Вдига kcy-relay (node :3014) + nginx /api/relay/. GET-прокси с allowlist (Yahoo/Binance/CoinGecko/"         "Google News/Open-Meteo…) — аповете минават през него, когато прекият достъп е блокиран (Huawei 3.1: Китай)."         "Самостоятелно, без БД/лични данни. Статус: sudo …/23-setup-relay-server.sh --status"
    item "84" "Видеокарта за робота — Ollama на ХОСТА → виртуалната машина (вариант 1)" \
        "ХОСТ: избираш коя видеокарта (CUDA_VISIBLE_DEVICES) + слушане навън (0.0.0.0) + защитна стена." \
        "ВИРТУАЛКА: relay-ят сочи към Ollama на хоста (ai.env), спира локалния CPU модел, рестарт+проба." \
        "За 1× 3090 (VirtualBox/VMware не подават картата на госта). Обратимо. Без преинсталация."
    item "85" "Deploy Medikit услуга (лекарства/заболявания: справки + учене) → сървър" \
        "Вдига kcy-medikit (node :3015) + nginx /api/medikit/. Обща база за Pupikes Medicines/Doctor: справки (openFDA," \
        "Wikidata, Wikipedia, кеширани) + учене от аповете (opt-in, анонимно: gtin/име/отпечатък). Лимити на диска" \
        "(2 GB по подразбиране) — показва размер/лимит и позволява смяна. Статус: sudo …/27-setup-medikit-server.sh --status"
    echo ""
    group "87-89" "MANAGER, SENDTO, DESK, ORGANIZER, AI" \
        "сървър за прехвърляне на файлове, сървър за отдалечен екран, създай и качи само една програма"
    item "87" "Сървърни настройки за приложението Pupikes-SendTo (прехвърляне на файлове)" \
        "Обновява на сървъра страницата /sendto/ и услугата, която свързва двете устройства по 6-цифрен код." \
        "Преди това прави и самата програма за компютър и телефон, но НЕ я качва за сваляне — това е т.88." \
        "Пускай я, когато има промяна в SendTo. На въпроса за сървър избери prod (живия сайт)."
    item "88" "Pupikes Manager, SendTo, Desk, Organizer, AI…: създай и качи САМО избраната програма" \
        "Пита коя програма и какво: да създаде инсталаторите, да ги качи на pupikes.app или и двете." \
        "Другите приложения и настройките на сайта не се пипат. За всичко наведнъж са 7 и 8."
    item "89" "Deploy НАШ TURN/STUN сървър (coturn) → сървър" \
        "Вдига coturn на същата машина — резерва за WebRTC, когато директната P2P връзка не стане заради" \
        "строг NAT/фаъруол. Обслужва и /sendto/, и /desk/. Безплатно (само трафик при реле). Ползва Let's Encrypt." \
        "ВСИЧКО готово: качва + прилага sudoers + вдига coturn (без парола, без опция 4)."
    echo ""
    group "90-92" "ПУБЛИКУВАНЕ В МАГАЗИНИТЕ" \
        "роботи, които попълват Huawei AppGallery и RuStore вместо теб"
    item "90" "HuaweiReleaseBot — попълни конзолата на Huawei" \
        "Вдига браузъра при нужда (влизаш РЪЧНО веднъж — парола+капча), пита кое приложение и" \
        "попълва ВИДИМО полетата от publish/, БЕЗ да натиска бутони. Режим ENTER: отваряш екран → ENTER → попълва."
    item "91" "AppPreparePublishingBot — подготви приложение за публикуване" \
        "Проверка на име + локализирани скрийншоти/описания (15 езика) + скеле на huawei.meta." \
        "Пълни publish/. Пита кое приложение (huawei/<ап>)."
    item "92" "RuStoreReleaseBot — попълни конзолата на RuStore" \
        "Като 90: избираш обхват ВЕДНЪЖ (Само Релийз/Всички/Избрани), после апп по апп — Пълно качване /" \
        "Корекция+Submit (bump+ребилд) / Развитие (рейтинг, мнения, инсталации, приходи). console.rustore.ru."
    echo ""
    group "94-95" "PUPIKES ДОМ" \
        "проба на този компютър; качване на сървъра и приложенията"
    item "94" "Pupikes Дом — ЛОКАЛЕН старт + тестове (на тази машина)" \
        "Център+собственици+майстори: сигнали спешен/проблем с мелодии + плащания по QR (невъзможно триене, заключване след проверка) + договори." \
        "Единен уеб на http://localhost:8080 (ролите се разпознават при вход). База: SQLite локално / Postgres (DATABASE_URL)." \
        "В точката: 1) старт на сървъра   2) ТЕСТОВЕ на логиката (verify)   3) генериране на мелодиите.   (Деплой на сървъра → точка 95.)"
    item "95" "Pupikes Дом — сървър + приложения (деплой и/или билд на APK/.exe)" \
        "ЕДНА точка за цялото приложение. Пита какво да направиш: 1) Всичко  2) само сървъра (уеб+услуга kcy-pupikes-dom :3018, nginx /dom/)  3) само апаве (APK за 4 роли + APK/.exe за Център)." \
        "Апаве зареждат страниците ОТ сървъра (server.url) — затова при ПЪРВО пускане избери опция 1 (Всичко). Изход на апаве: private/pupikes-dom/apps/release/." \
        "Сървърът иска достъп до машината; APK иска Android SDK. DEBUG APK за тест; push иска FCM ключ (отделно)."
    echo ""
    group "99-102" "ТОЗИ КОМПЮТЪР" \
        "пренос на нов компютър, изкуствен интелект без ограничения, заключване и отключване на паролите"
    item "99" "Пренос-бот — прехвърли средата на НОВ компютър + локален ИИ" \
        "croc установява връзката и бързо прехвърля сорса (+git, без node_modules/тайни); после целта сама преценя ресурсите." \
        "Инсталира оптимално: Node/git + Claude Code CLI + БЕЗПЛАТЕН локален ИИ (Ollama, модел по RAM/VRAM). Акаунтът НЕ се клонира — влизаш ти на място." \
        "Опции: 1) croc пренос  2) офлайн пакет (USB)  3) само план (probe)  4) самотест. private/migrate-bot/."
    item "100" "Изкуствен интелект без ограничения — инсталирай на ТОЗИ компютър" \
        "Сваля и инсталира Ollama + модел, който не отказва теми, избран според видеокартата и паметта. После работи без интернет и такси." \
        "Прекъсне ли интернетът, пусни пак — продължава от същото място. На работния плот остава икона „AI без ограничения\"." \
        "За друг компютър: програмата Pupikes-AI (влиза и в Pupikes-Manager) — избор между Claude Code и ИИ без ограничения."
    item "101" "Заключи паролите (.env и ключовете) — шифровано копие за git" \
        "Пита за паролата два пъти (не се вижда, докато пишеш) и заключва .env, ключовете за телефонните приложения и папката 2026-09-26-p." \
        "Накрая пита дали да качи заключеното копие в git. Пускай я след всяка нова или сменена парола. Същото като ZAKLUCHI-PAROLITE.cmd."
    item "102" "Отключи паролите, заключени с точка 101" \
        "Пита за паролата веднъж. Връща .env (ако е различен, показва какво се различава и първо пита; старият се пази) и keystores, ако липсва." \
        "Другото отива в нова папка до проекта (Pupikes-otkliucheno), нищо не се презаписва. За нов компютър или загубени пароли."
    echo ""
    group "103-107" "ПОЩА, ФАЙЛОВЕ, РАБОТА, ОБЯВИ, PINDUODUO" \
        "103 чете и праща поща · 104 подрежда файлове · 105 търси работа · 106 пуска обяви · 107 търси в Pinduoduo"
    item "103" "Имейл-бот (Gmail + abv.bg) — анализ на папка/търсене + изпращане с потвърждение" \
        "Борави с пощата ти през браузъра (ти влизаш веднъж). Анализ на папка/етикет или търсене: за всяко ИЗПРАТЕНО писмо → до кого, дата/час, имена+брой прикачени; обобщение по получател (отчет в private/email-bot/reports/)." \
        "НЕ трие писма. Изпраща САМО след преглед (до кого/заглавие/текст) и твоето потвърждение. (abv.bg — предстои.)"
    item "104" "Organizer-бот — подреждане на файлове + СРАВНЕНИЕ на преводи (compare)" \
        "Само ЧЕТЕ (нищо не мести при compare/cases). compare: за временна и за нова дир — колко различни документа, кои чуждоезични са ПРЕВЕДЕНИ и кои НЕ, после сравнение (еднакви/липсващи/разлика в преводите + статистика)." \
        "Също: extract (разархивира), exact (точни дубликати→местене), similar (подобни→местене), cases (преписки). Отчети в private/organizer-bot/."
    item "105" "Job-бот — работа: регистрация + качва CV, търсене, кандидатстване, проверка на поща" \
        "През твой браузър (влизаш веднъж). Попълва форми от profile.json + качва CV; НИЩО не подава без потвърждение (--submit), не отмята сам съгласия." \
        "Сайтове: alignerr / mercor / upwork и др. Търси по критерии (пази ги), кандидатства, чете Gmail за отговори (позитив/отказ). Отчети в private/job-bot/reports/."
    item "106" "Ads-бот — ОБЯВИ: регистрация + пускане на обяви (отделна самоличност/имейл от job-бота)" \
        "Намира сайтове по КРИТЕРИЙ (първо държава, после тип). Пуска обяви от adsdata/ads.json (заглавие/цена/категория/град+снимки); НИЩО без --submit." \
        "Отделни данни: adsdata/poster.json + ads.json (често измислени, БЕЗ CV/снимка). Браузър-профил на порт 9225. Отчети в private/ads-bot/reports/."
    item "107" "Pinduoduo-бот — търси в Pinduoduo (Китай) + ПРЕВЕЖДА резултатите на български" \
        "През твой браузър (влизаш веднъж, порт 9226). Критерий на търсене + изключващи думи/символи/цифри + ценови диапазон (над/под/между, в ¥)." \
        "Превод на намереното от китайски (MyMemory). НЕ пипа акаунта ти. Отчети в private/pinduoduo-bot/reports/."
    echo ""
    group "110-119" "КЛУБ" \
        "програмите -admin, -office и -home, връзката между компютрите, договори, уроци, пароли, тестове"
    item "110" "Инсталирай програмата -admin на ТОЗИ компютър" \
        "Пуска готовия инсталатор от private/pupikes-lock/release/. Показва коя версия слага и коя е инсталирана." \
        "Ако инсталаторът е по-стар от кода, казва първо да пуснеш 111. Само за твоя компютър — админската не се качва на сайта."
    item "111" "Създай инсталаторите (.exe) на клуба: -admin, -office и -home" \
        "От сегашния код; заедно с тях и Install-n-Learn и Manager, който ги носи в себе си. Прави само променените." \
        "-admin.exe остава на този компютър (инсталира се със 110); -office и -home се качват на сайта със 113."
    item "112" "Инсталирай изкуствения интелект на клуба (Ollama) на ТОЗИ компютър" \
        "Ollama + нецензуриран модел, отделна инстанция :11435."
    item "113" "Качи на сайта САМО програмите на клуба: -office, -home, Install-n-Learn и Manager" \
        "Качва ги на pupikes.app, за да се обновят другите компютри. Само Setup файлове, без portable. Файловете ги създава 111, пусни първо нея." \
        "Другите приложения и настройките на сайта не се пипат. Ако спре, пусни я пак — продължава оттам."
    item "114" "Обнови на сървъра връзката между -admin и компютрите на клуба" \
        "relay на клуба (услуга kcy-pupikes-lock-relay ws :7712 + nginx /lock/) + синхронизиране на Pupikes-Authenticator (ws :7714 + /authsync/)." \
        "Компютрите се свързват сами (wss://<домейн>/lock/)."
    item "115" "Обнови на сървъра Pupikes-Desk (гледане и управление на екран от разстояние)" \
        "Вдига kcy-desk (node :3017) + nginx /desk/ с WebSocket. Уеб-интерфейс + сигнализация по 9-цифрен ID;" \
        "екранът/файловете вървят P2P (не през сървъра). Телефон/браузър може да е КОНТРОЛЕР." \
        "ВСИЧКО готово: компилира клиента (.exe + APK → release/) + качва + вдига услугата (без парола)."
    item "116" "Виж или смени паролите за вход в -admin" \
        "Същото като PAROLI-KLUB.cmd. След смяна пусни 101, за да се обнови заключеното копие."
    item "117" "Преведи уроците от курсовете на други езици" \
        "Пита на кои езици (Enter = всички). Прекъсне ли, пусни пак — продължава. Същото като PREVEDI-UROCITE.cmd."
    item "118" "Създай 9-те договора (.odt и .pdf) с цените от ценоразписите" \
        "Взима цените от private/pupikes-lock/docs/12-dokumenta/NN-*.odt и ги вписва в договорите. Пускай я след смяна на цена. Затвори договорите в OpenOffice преди това."
    item "119" "Провери с автоматични тестове дали програмите на клуба работят" \
        "npm test в private/pupikes-lock — нищо не променя."
    echo ""
    echo -e "  ${GRAY}Свободни номера: 44, 54-55, 65-68, 78-79, 86, 93, 96-98, 108-109${NC}"
    echo ""
    echo -e "  ${BLUE} q)${NC}  Изход"
    echo ""
}

# ── Pupikes MetaMask Coin Creator (точки 70-76): бот за токени със собствен трезор + MetaMask в Edge ──
tok_run() { ( cd "$PROJECT_ROOT" && node private/pupikes-metamask-coin-creator/bot.js "$@" ); }
tok_net() { ( cd "$PROJECT_ROOT" && node -e "console.log(require('./private/pupikes-metamask-coin-creator/config.json').activeNetwork)" 2>/dev/null ); }
tok_is_mainnet() { [ "$(tok_net)" = "bscMainnet" ]; }
tok_show_net() {
    local n; n="$(tok_net)"
    if [ "$n" = "bscMainnet" ]; then echo -e "  Мрежа: ${RED}${BOLD}${n} — РЕАЛНИ ПАРИ${NC}"; else echo -e "  Мрежа: ${GREEN}${n:-?} (тестова — без реални пари)${NC}"; fi
    echo ""
}

run_choice() {
    CURRENT_OPT="$1"                                  # за print_run_summary (коя опция тече)
    PICK_SRV=""; PICK_USER=""; PICK_PORT=""           # нулиране → завършващият банер знае на КОЯ машина тече
                                                       # тази точка (pick_target пак ги сетва при ремоут точките)
    DB_DROP_INFO="не — този скрипт не трие база данни" # по подразбиране; блоковете с ресет го презаписват
    case "$1" in
        # ── DEPLOY ──
        1)
            # Динамичен списък от .deploy-targets + опция за нов target
            echo ""
            echo "  Каква машина да bootstrap-неш?"
            IDX=1
            declare -a BS_ARR=()
            declare -a BS_USER_ARR=()
            declare -a BS_SERVER_ARR=()
            declare -a BS_PORT_ARR=()
            if [ -f .deploy-targets ]; then
                . .deploy-targets
                for t in $(grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u); do
                    s_var="TARGET_${t}_SERVER"; u_var="TARGET_${t}_USER"; p_var="TARGET_${t}_PORT"
                    echo "    $IDX) $t — ${!u_var}@${!s_var}:${!p_var}"
                    BS_ARR[$IDX]="$t"
                    BS_SERVER_ARR[$IDX]="${!s_var}"
                    BS_USER_ARR[$IDX]="${!u_var}"
                    BS_PORT_ARR[$IDX]="${!p_var}"
                    IDX=$((IDX+1))
                done
            fi
            echo "    $IDX) custom — ще те пита server/user/port"
            CUSTOM_IDX=$IDX
            echo ""
            read -p "  Избери [1-${IDX}, default=1]: " PICK
            PICK="${PICK:-1}"
            if [ -z "$PICK" ]; then echo "Отказано"; press_enter
            elif [ "$PICK" = "$CUSTOM_IDX" ]; then
                read -p "  Server (IP или hostname): " S
                read -p "  Username: " U
                read -p "  SSH port: " P
                PICK_SRV="$S"; PICK_USER="$U"; PICK_PORT="$P"   # за завършващия банер (на коя машина)
                run_cmd ./deploy-scripts/01-bootstrap.sh "$S" "$U" "$P"
            elif [ -n "${BS_ARR[$PICK]}" ]; then
                PICK_SRV="${BS_SERVER_ARR[$PICK]}"; PICK_USER="${BS_USER_ARR[$PICK]}"; PICK_PORT="${BS_PORT_ARR[$PICK]}"
                run_cmd ./deploy-scripts/01-bootstrap.sh "${BS_SERVER_ARR[$PICK]}" "${BS_USER_ARR[$PICK]}" "${BS_PORT_ARR[$PICK]}"
            else
                echo "Невалиден избор"; press_enter
            fi
            ;;
        2)
            # Всички въпроси (обхват на билд + вариант + обхват на асети/качване) са ВЪТРЕ в
            # 02-full-install → покрити от неговото „Да използвам ли старите настройки? [Y/n]".
            run_cmd ./deploy-scripts/02-full-install.sh
            ;;
        3)
            echo ""
            echo -e "${BOLD}${CYAN}  SSH връзка — към коя машина?${NC}"
            echo ""
            echo -e "    1) ${GREEN}прод${NC} — root@take.offbitch.com:2222"
            VM_IP="$( . ./.deploy-targets 2>/dev/null; echo "$TARGET_vm_SERVER")"; VM_PORT="$( . ./.deploy-targets 2>/dev/null; echo "${TARGET_vm_PORT:-2222}")"
            echo -e "    2) ${GREEN}VM${NC}   — deploy@${VM_IP}:${VM_PORT}  (ключ id_ed25519)"
            echo ""
            read -p "  Избери [1-2]: " SSHPICK
            case "$SSHPICK" in
                1) PICK_SRV="take.offbitch.com"; PICK_USER="root"; PICK_PORT="2222"; run_cmd ssh -v -p 2222 root@take.offbitch.com ;;
                2) PICK_SRV="$VM_IP"; PICK_USER="deploy"; PICK_PORT="$VM_PORT"; run_cmd ssh -i ~/.ssh/id_ed25519 -p "$VM_PORT" "deploy@${VM_IP}" ;;
                *) echo "  Отказано"; press_enter ;;
            esac
            ;;

        4)
            # Динамичен списък от .deploy-targets за deploy
            echo ""
            echo -e "${BOLD}${CYAN}  ПЪЛЕН DEPLOY — на кой сървър?${NC}"
            echo "  (Качва целия проект, разархивира, пуска 05-server-install:"
            echo "   npm install + реконфигурация + рестарт. Ползвай при голяма промяна"
            echo "   или нов пакет. За само код → опция 5 (Прехвърли само СОРС), за само видеа → опция 6 (Прехвърли само АСЕТИ).)"
            echo ""
            IDX=1
            declare -a DT_ARR=()
            # Избор 1 (най-често): ДВЕТЕ едновременно — production по Tailscale (prodts) + виртуалната машина (vm).
            echo -e "    $IDX) ${GREEN}ДВЕТЕ едновременно${NC} — production по Tailscale (prodts) + виртуалната машина (vm)"
            echo "        качва на двете една след друга"
            DT_ARR[$IDX]="__both__"
            IDX=$((IDX+1))
            if [ -f .deploy-targets ]; then
                for t in $(grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u); do
                    s_var="TARGET_${t}_SERVER"; p_var="TARGET_${t}_PORT"; l_var="TARGET_${t}_LABEL"
                    case "$t" in
                        prod)   DESC="истинският production сървър (живият сайт, който виждат хората)";;
                        prodts) DESC="production по Tailscale (частен 100.x път)";;
                        vm)     DESC="локална тестова виртуална машина (за проба преди prod)";;
                        *)      DESC="${!l_var:-$t}";;
                    esac
                    echo -e "    $IDX) ${GREEN}$t${NC} — $DESC"
                    echo "        ${!s_var}:${!p_var}"
                    DT_ARR[$IDX]="$t"
                    IDX=$((IDX+1))
                done
            fi
            echo -e "    $IDX) ${GREEN}custom${NC} — ръчно въвеждаш server/user/port (друг сървър)"
            CUSTOM_IDX=$IDX
            echo ""
            read -p "  Избери [1-${IDX}, default=1]: " PICK
            PICK="${PICK:-1}"
            if [ -z "$PICK" ]; then echo "Отказано"; press_enter
            elif [ "${DT_ARR[$PICK]}" = "__both__" ]; then
                # ДВЕТЕ: production по Tailscale (или обикновен prod, ако Tailscale не е настроен) + VM
                BOTH="prod"; grep -q '^TARGET_prodts_SERVER=' .deploy-targets 2>/dev/null && BOTH="prodts"
                echo ""
                echo -e "${YELLOW}► Deploy към ДВЕТЕ: ${BOTH} + vm${NC}"
                _both_rc=0
                for _tgt in "$BOTH" vm; do
                    echo ""
                    echo -e "${BOLD}${CYAN}  ▶ ${_tgt}...${NC}"
                    DEPLOY_NO_PAUSE=1 ./deploy-scripts/04-deploy.sh "$_tgt" || _both_rc=1
                done
                [ "$_both_rc" = 0 ] && echo -e "\n${GREEN}✓ Двата деплоя завършиха${NC}" \
                                    || echo -e "\n${RED}✗ Един от двата деплоя върна грешка (виж по-горе)${NC}"
                press_enter
            elif [ "$PICK" = "$CUSTOM_IDX" ]; then
                run_cmd ./deploy-scripts/04-deploy.sh
            elif [ -n "${DT_ARR[$PICK]}" ]; then
                run_cmd ./deploy-scripts/04-deploy.sh "${DT_ARR[$PICK]}"
            else
                echo "Невалиден избор"; press_enter
            fi
            ;;

        # ── DEPLOY (леки трансфери) ──
        5)
            # Деплой на КОД — обхват: Само Релийз / Всички / Избрани. Ограничава пер-ап докове/икони.
            DEPLOY_SCOPE="$(release_scope "Деплой на код — кои приложения (пер-ап докове/икони)?")"
            [ "$DEPLOY_SCOPE" != "__ALL__" ] && export KCY_APPS_ONLY="$DEPLOY_SCOPE"
            run_cmd ./deploy-scripts/sync-source.sh
            unset KCY_APPS_ONLY
            ;;
        6)
            # Деплой на КАРТИНКИ/АСЕТИ — обхват. Ограничава пер-ап анимации (общите асети пак се качват).
            DEPLOY_SCOPE="$(release_scope "Деплой на картинки/асети — кои приложения (пер-ап анимации)?")"
            [ "$DEPLOY_SCOPE" != "__ALL__" ] && export KCY_APPS_ONLY="$DEPLOY_SCOPE"
            run_cmd ./deploy-scripts/sync-assets.sh
            unset KCY_APPS_ONLY
            ;;

        # ── НОВИ ПРИЛОЖЕНИЯ (бази + услуги) — точки 5/6 са свободни, услугите са на 50–53 ──
        hlb-baza)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY House-Look-Book база — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                echo ""
                read -p "  Reset? Enter = НЕ трий (само създай/обнови)  |  напиши 'да' = ТРИЙ всичко (DROP): " RM
                RST=""; case "$RM" in да|Да|ДА|reset|RESET|yes|YES|y|Y) RST=" --reset";; esac
                if [ -n "$RST" ]; then DB_DROP_INFO="ДА — DROP (базата е изтрита и пресъздадена)"; else DB_DROP_INFO="не (само създай/обнови схемата)"; fi
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh houselookbook${RST}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: създава база houselookbook + потребителя (HLB_PG_USER от .env) и зарежда схемата."
                echo ""
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — база houselookbook е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        wnb-baza)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY WhereNoBiz база — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                echo ""
                read -p "  Reset? Enter = НЕ трий (само създай/обнови)  |  напиши 'да' = ТРИЙ всичко (DROP): " RM
                RST=""; case "$RM" in да|Да|ДА|reset|RESET|yes|YES|y|Y) RST=" --reset";; esac
                if [ -n "$RST" ]; then DB_DROP_INFO="ДА — DROP (базата е изтрита и пресъздадена)"; else DB_DROP_INFO="не (само създай/обнови схемата)"; fi
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh${RST}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: създава база wherenobiz + потребителя (WNB_PG_USER от .env) и зарежда схемата."
                echo ""
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — база wherenobiz е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        50)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY House-Look-Book УСЛУГА (systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: вдига kcy-hlb (node :3010) + nginx /houselookbook/, /api/hlb/."
                echo "    (nginx маршрутът се активира напълно след опция 2 — пълен деплой.)"
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-hlb услугата е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        51)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY WhereNoBiz УСЛУГА (systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: вдига kcy-wnb (node :3011) + nginx /wherenobiz/, /api/wnb/."
                echo "    (nginx маршрутът се активира напълно след опция 2 — пълен деплой.)"
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-wnb услугата е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        52)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY Find Best Price база (PostgreSQL) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                read -p "  Reset? Enter = НЕ трий (само създай/обнови)  |  напиши 'да' = ТРИЙ всичко (DROP): " RM
                RST=""; case "$RM" in да|Да|ДА|reset|RESET|yes|YES|y|Y) RST=" --reset";; esac
                if [ -n "$RST" ]; then DB_DROP_INFO="ДА — DROP (базата е изтрита и пресъздадена)"; else DB_DROP_INFO="не (само създай/обнови схемата)"; fi
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh findbestprice${RST}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: създава база findbestprice + потребителя (FBP_PG_USER от .env), схемата и попълва админи/модератори."
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — база findbestprice е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        53)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY Find Best Price УСЛУГА (systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: вдига kcy-fbp (node :3012) + nginx /find-best-price/, /api/fbp/."
                echo "    (nginx маршрутът се активира напълно след опция 2 — пълен деплой.)"
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-fbp услугата е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        # ── ТОКЕНИ — Pupikes MetaMask Coin Creator (70-76) ──
        70)
            echo ""
            echo -e "${BOLD}${CYAN}  MetaMask в Edge — отвори трезора на бота${NC}"
            tok_show_net
            echo -e "  ${GRAY}Ботът показва регистъра на трезорите и пита кой да отвори (номер или адрес). Непознат адрес → няма сийд → отказ.${NC}"
            echo -e "  ${GRAY}Отделен Edge профил за всеки трезор (wallet/mm-edge-<кратък адрес>/). Прозорецът остава отворен; Ctrl+C го затваря.${NC}"
            echo ""
            ( cd "$PROJECT_ROOT" && node private/pupikes-metamask-coin-creator/watch.js )
            press_enter
            ;;
        71)
            echo ""
            echo -e "${BOLD}${CYAN}  АВТОПИЛОТ — нов токен от каталога (ти само превеждаш BNB)${NC}"
            tok_show_net
            tok_run menu
            read -p "  Кой токен (id от каталога, напр. nova): " TID
            if [ -z "$TID" ]; then
                echo "  Отказано — няма избран токен."
            else
                read -p "  Колко BNB за ликвидност? [число; Enter = ботът пита в терминала / --all = всичко над резерва]: " TBNB
                OKM="да"
                if tok_is_mainnet; then read -p "  ⚠ РЕАЛНА МРЕЖА (mainnet) — реални пари! Продължавам? [да/не]: " OKM; fi
                if [ "$OKM" = "да" ]; then
                    echo ""
                    echo -e "  ${GRAY}Ботът: пита кой трезор → отваря Edge+MetaMask → показва адреса за превод → чака баланса (10 s) →${NC}"
                    echo -e "  ${GRAY}деплой + Vault Guard + страница → пазар → статистика → остава на ОХРАНА (Ctrl+C спира). Дневник: wallet/autopilot.log${NC}"
                    echo ""
                    if [ "$TBNB" = "--all" ]; then tok_run autopilot "$TID" --all; else tok_run autopilot "$TID" $TBNB; fi
                else echo "  Отказано"; fi
            fi
            press_enter
            ;;
        72)
            echo ""
            echo -e "${BOLD}${CYAN}  Каталог / пуснати / статус / цена / статистика / съвет (само четене)${NC}"
            tok_show_net
            echo "    1) каталог (всички 10 токена)     2) пуснати в текущата мрежа     7) баланс на трезора"
            echo "    3) статус <id>   4) цена <id>   5) статистика <id> (× спрямо старта)   6) съвет <id>"
            echo "    8) запиши токен, пуснат от админ страницата /crypto/<символ>/admin/ (adopt <id> <адрес>, без транзакции)"
            echo "    9) блокирани адреси <id>   10) чакащи задържани преводи <id>   11) whitelist <id>   12) всички правила <id>"
            echo "   13) проверка на изходния код в BscScan (verify <id>)   14) ОДИТ <id>   15) одит на ВСИЧКИ"
            echo "   16) периодичен одит всеки ден (Scheduled Task PupikesTokensDailyAudit) / махни   17) състояние на Guard   21) сървърен Guard статус (ssh)"
            echo "   18) провери в BscScan <id>   19) подпис за собственост <id>   20) комплект за листване <id>"
            read -p "  Избери [1-21]: " TS
            case "$TS" in
                1) tok_run menu ;;
                2) tok_run list ;;
                7) tok_run balance ;;
                8) read -p "  id на токена от каталога (напр. nova): " TID; read -p "  адрес на договора (0x…): " TA; [ -n "$TID" ] && [ -n "$TA" ] && tok_run adopt "$TID" "$TA" ;;
                9) read -p "  id на токена (напр. nova): " TID; [ -n "$TID" ] && tok_run blocked "$TID" ;;
                10) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run pending "$TID" ;;
                11) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run whitelist "$TID" ;;
                12) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run rules "$TID" ;;
                13) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run verify "$TID" ;;
                14) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run audit "$TID" ;;
                15) tok_run audit all ;;
                17) tok_run guard status ;;
                21)
                    if pick_target; then
                        REMOTE="sudo /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh --status"
                        ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                        print_run_summary
                    fi ;;
                18) read -p "  id на токена: " TID
                    if [ -n "$TID" ]; then
                        echo "    1) само подготви файловете   2) през браузъра ДО бутона (не подава)   3) през браузъра + ПОДАЙ"
                        read -p "  Избери [1-3, Enter=1]: " VB
                        case "$VB" in 2) tok_run verifybsc "$TID" --browser ;; 3) tok_run verifybsc "$TID" --browser --submit ;; *) tok_run verifybsc "$TID" ;; esac
                    fi ;;
                19) read -p "  id на токена: " TID; read -p "  текст за подписа [Enter = стандартен]: " VMSG; [ -n "$TID" ] && tok_run ownsign "$TID" $VMSG ;;
                20) read -p "  id на токена: " TID; [ -n "$TID" ] && tok_run listing "$TID" ;;
                16)
                    if ! command -v schtasks.exe >/dev/null 2>&1; then
                        echo "  Няма schtasks.exe (не е Windows) — cron: 0 9 * * * cd <проекта> && node private/pupikes-metamask-coin-creator/bot.js audit all >> private/pupikes-metamask-coin-creator/wallet/audit.log 2>&1"
                    else
                        read -p "  1) регистрирай (всеки ден 09:00)   2) махни — избери [1-2]: " ASK
                        if [ "$ASK" = "1" ]; then
                            ADIR="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet"; mkdir -p "$ADIR"
                            ACMD="$ADIR/audit-daily.cmd"
                            NODEW="$(cygpath -w "$(command -v node)")"; case "$NODEW" in *.exe|*.EXE) ;; *) NODEW="$NODEW.exe" ;; esac
                            printf '@echo off\r\ncd /d "%s"\r\n"%s" private\\pupikes-metamask-coin-creator\\bot.js audit all >> private\\pupikes-metamask-coin-creator\\wallet\\audit.log 2>&1\r\n' \
                                "$(cygpath -w "$PROJECT_ROOT")" "$NODEW" > "$ACMD"
                            if schtasks.exe //create //tn PupikesTokensDailyAudit //sc daily //st 09:00 //tr "$(cygpath -w "$ACMD")" //f >/dev/null; then
                                echo -e "  ${GREEN}✓ Scheduled Task PupikesTokensDailyAudit — всеки ден 09:00 → audit all (дневник: wallet/audit.log)${NC}"
                            else echo -e "  ${RED}✗ schtasks не успя${NC}"; fi
                        elif [ "$ASK" = "2" ]; then
                            if schtasks.exe //delete //tn PupikesTokensDailyAudit //f >/dev/null 2>&1; then echo "  Scheduled Task PupikesTokensDailyAudit е махнат."; else echo "  Няма такава задача."; fi
                        else echo "  Отказано"; fi
                    fi ;;
                3|4|5|6)
                    read -p "  id на токена (напр. guard): " TID
                    case "$TS" in
                        3) tok_run status "$TID" ;;
                        4) tok_run price "$TID" ;;
                        5) tok_run stats "$TID" ;;
                        6) tok_run advise "$TID" ;;
                    esac ;;
                *) echo "  Отказано" ;;
            esac
            press_enter
            ;;
        73)
            echo ""
            echo -e "${BOLD}${CYAN}  Пазар: добави / махни ликвидност / продай / изгори / изтегли BNB / блокирай (реални транзакции от трезора)${NC}"
            tok_show_net
            echo "    1) добави ликвидност <id> [bnb] [токени] (1 транзакция, симулация, минимуми)   2) продай <id> <токени> → BNB в трезора"
            echo "    3) изгори <id> <токени> (дефлация)   4) изтегли <bnb> <адрес> (BNB към твой акаунт)"
            echo "    5) махни ликвидност <id> [% = 100] [порции = 1] (LP → токени + BNB в трезора)"
            echo "    6) блокирай адрес(и) <id> <адрес…> (MEV роботи; само V2 токените — двойката/рутерът/трезорът/пазачът/фондът са забранени)"
            echo "    7) отблокирай адрес(и) <id> <адрес…>"
            echo "    8) отвори търговията <id> [сек = 600] (ВЕДНЪЖ; V2 — ботът сам я отваря след ликвидността)"
            echo "    9) whitelist <id> add|remove <адрес…>   10) одобри задържан <id> <№>   11) замрази <id> <№>"
            echo "   12) освободи замразен <id> <№>   13) върни на подателя <id> <№>   14) СПРИ търговията   15) пусни търговията"
            echo "   16) настройки на правилата (прагове, 24 ч, снайпер, лимит, роли)   17) заключи LP <id> <дни>   18) отключи LP <id>"
            echo "   19) собственост (прехвърли/приеми)   20) спаси заседнали средства   21) наблюдение на dev портфейла вкл./изкл."
            read -p "  Избери [1-21]: " TS
            TCMD=""
            case "$TS" in
                1) read -p "  id на токена: " TID; read -p "  BNB [Enter = ботът сам по config]: " TB; read -p "  токени [Enter = ботът сам]: " TT; [ -n "$TID" ] && TCMD="liquidity $TID $TB $TT" ;;
                2) read -p "  id на токена: " TID; read -p "  колко токена да продам: " TT; [ -n "$TID" ] && [ -n "$TT" ] && TCMD="sell $TID $TT" ;;
                3) read -p "  id на токена: " TID; read -p "  колко токена да изгоря: " TT; [ -n "$TID" ] && [ -n "$TT" ] && TCMD="burn $TID $TT" ;;
                4) read -p "  колко BNB: " TB; read -p "  към адрес (0x…): " TA; [ -n "$TB" ] && [ -n "$TA" ] && TCMD="withdraw $TB $TA" ;;
                5) read -p "  id на токена: " TID; read -p "  колко % от ликвидността [Enter = 100]: " TP; read -p "  на колко порции [Enter = 1]: " TN; [ -n "$TID" ] && TCMD="unliquidity $TID ${TP:-100} ${TN:-1}" ;;
                6) read -p "  id на токена: " TID; read -p "  адрес(и) за блокиране (с интервал между тях): " TA; [ -n "$TID" ] && [ -n "$TA" ] && TCMD="block $TID $TA" ;;
                7) read -p "  id на токена: " TID; read -p "  адрес(и) за отблокиране (с интервал между тях): " TA; [ -n "$TID" ] && [ -n "$TA" ] && TCMD="unblock $TID $TA" ;;
                9) read -p "  id на токена: " TID; read -p "  add или remove: " TW; read -p "  адрес(и): " TA; if [ -n "$TID" ] && [ -n "$TA" ] && { [ "$TW" = "add" ] || [ "$TW" = "remove" ]; }; then TCMD="whitelist $TID $TW $TA"; fi ;;
                10|11|12|13) read -p "  id на токена: " TID; read -p "  № на задържания превод (списък: 72 → 10): " TN
                    case "$TS" in 10) TACT=approve ;; 11) TACT=freeze ;; 12) TACT=release ;; 13) TACT=refund ;; esac
                    [ -n "$TID" ] && [ -n "$TN" ] && TCMD="$TACT $TID $TN" ;;
                14) read -p "  id на токена: " TID; [ -n "$TID" ] && TCMD="pause $TID" ;;
                15) read -p "  id на токена: " TID; [ -n "$TID" ] && TCMD="unpause $TID" ;;
                16) read -p "  id на токена: " TID
                    if [ -n "$TID" ]; then
                        tok_run set "$TID"
                        read -p "  настройка (large/ratelimit/buycheck/sniper/launchcap/onetx/marketpair/operator/approver/twoapprovals/secondcontrols/devcap/recoverydelay): " TW
                        read -p "  стойност(и) (с интервал): " TA
                        [ -n "$TW" ] && TCMD="set $TID $TW $TA"
                    fi ;;
                17) read -p "  id на токена: " TID; read -p "  за колко дни: " TD; read -p "  процент от LP [Enter = 100]: " TPC; [ -n "$TID" ] && [ -n "$TD" ] && TCMD="locklp $TID $TD ${TPC:-100}" ;;
                18) read -p "  id на токена: " TID; read -p "  индекс на сейфа [Enter = всички узрели]: " TIX; [ -n "$TID" ] && TCMD="unlocklp $TID $TIX" ;;
                19) read -p "  id на токена: " TID; read -p "  transfer / accept / status: " TW; read -p "  адрес (при transfer): " TA; [ -n "$TID" ] && [ -n "$TW" ] && TCMD="owner $TW $TID $TA" ;;
                20) read -p "  id на токена: " TID; read -p "  bnb или адрес на заседнал токен: " TW; read -p "  получател (0x…): " TA; [ -n "$TID" ] && [ -n "$TW" ] && [ -n "$TA" ] && TCMD="rescue $TID $TW $TA" ;;
                21) read -p "  наблюдение на dev портфейла [on/off]: " TW; read -p "  авто-замразяване при съмнение [on/off/Enter=без промяна]: " TA
                    if [ -n "$TW" ]; then tok_run watch dev "$TW"; fi
                    if [ -n "$TA" ]; then tok_run guardauto "$TA"; fi ;;
                8) read -p "  id на токена: " TID; read -p "  след колко секунди [Enter = 600 от config]: " TSEC; [ -n "$TID" ] && TCMD="open $TID $TSEC" ;;
            esac
            if [ -n "$TCMD" ]; then
                if tok_is_mainnet; then
                    echo -e "  ${RED}⚠ РЕАЛНА МРЕЖА (mainnet) — реални пари: ${TCMD}${NC}"
                    read -p "  Потвърди с „да“: " OKM; [ "$OKM" = "да" ] || TCMD=""
                fi
            fi
            if [ -n "$TCMD" ]; then tok_run $TCMD; else echo "  Отказано"; fi
            press_enter
            ;;
        74)
            echo ""
            echo -e "${BOLD}${CYAN}  Охрана (monitor) — авто-отмяна на подозрителни преводи от трезора${NC}"
            tok_show_net
            TPIDF="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet/monitor.pid"
            if [ -f "$TPIDF" ]; then echo -e "  Състояние: ${GREEN}работи${NC} (PID $(cat "$TPIDF"))"; else echo -e "  Състояние: ${YELLOW}не е пусната${NC}"; fi
            echo "    1) пусни в ОТДЕЛЕН прозорец     2) спри     3) пусни тук (в този терминал, Ctrl+C спира)"
            read -p "  Избери [1-3]: " TS
            case "$TS" in
                1)
                    read -p "  id на токена [Enter = всички пуснати]: " TID
                    if command -v cmd.exe >/dev/null 2>&1; then
                        ( cd "$PROJECT_ROOT" && cmd.exe //c start "Pupikes monitor" cmd //k "node private/pupikes-metamask-coin-creator/bot.js monitor $TID" )
                        echo "  Охраната тръгна в отделен прозорец (Pupikes monitor). Спиране: точка 74 → 2."
                    else
                        echo "  Няма cmd.exe (не е Windows) — пускам тук, Ctrl+C спира."; tok_run monitor $TID
                    fi ;;
                2)
                    if [ -f "$TPIDF" ]; then
                        TP=$(cat "$TPIDF")
                        taskkill //PID "$TP" //F >/dev/null 2>&1 || kill "$TP" 2>/dev/null
                        rm -f "$TPIDF"; echo "  Охраната е спряна (PID $TP)."
                    else echo "  Няма пусната охрана (липсва wallet/monitor.pid)."; fi ;;
                3) read -p "  id на токена [Enter = всички пуснати]: " TID; tok_run monitor $TID ;;
                *) echo "  Отказано" ;;
            esac
            press_enter
            ;;
        75)
            echo ""
            echo -e "${BOLD}${CYAN}  Портфейл (трезор) на бота${NC}"
            tok_show_net
            echo "    1) баланс + адреси     2) частен ключ за MetaMask (Import Account)     3) регистър на трезорите"
            echo "    4) НОВ трезор (старият → wallet-backup-<дата>/)     5) смяна на мрежата testnet ↔ mainnet"
            read -p "  Избери [1-5]: " TS
            case "$TS" in
                1) tok_run balance ;;
                3) ( cd "$PROJECT_ROOT" && node private/pupikes-metamask-coin-creator/vault.js list ) ;;
                2)
                    echo -e "  ${RED}⚠ Частният ключ дава ПЪЛЕН контрол над трезора. Не го снимай, не го пращай, не го записвай в чат.${NC}"
                    echo -e "  ${GRAY}(По-безопасно: точка 70 — ботът внася сийда в отделен Edge профил без да показва ключ.)${NC}"
                    read -p "  Покажи ключа на екрана? [да/не]: " OKM
                    if [ "$OKM" = "да" ]; then ( cd "$PROJECT_ROOT" && node private/pupikes-metamask-coin-creator/vault.js exportkey ); else echo "  Отказано"; fi ;;
                4)
                    echo -e "  ${RED}⚠ Нов трезор = НОВ адрес (нова сийд фраза). Старият се ПРЕМЕСТВА в wallet-backup-<дата>/ (не се трие; остава в регистъра).${NC}"
                    read -p "  Първо потвърждение [да/не]: " OK1
                    OK2=""
                    [ "$OK1" = "да" ] && read -p "  ВТОРО потвърждение — напиши „нов трезор“: " OK2
                    if [ "$OK2" = "нов трезор" ]; then
                        TW="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet"
                        if [ -f "$TW/vault.json" ]; then
                            TB="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet-backup-$(date +%Y%m%d-%H%M%S)"
                            mkdir -p "$TB" && mv "$TW/vault.json" "$TW/SECRET-seed.txt" "$TW/keystore.json" "$TB/" 2>/dev/null
                            echo "  Старият трезор е преместен в $(basename "$TB")/"
                        fi
                        ( cd "$PROJECT_ROOT" && node private/pupikes-metamask-coin-creator/vault.js new )
                    else echo "  Отказано"; fi ;;
                5)
                    TCUR="$(tok_net)"; TNEW="bscMainnet"; [ "$TCUR" = "bscMainnet" ] && TNEW="bscTestnet"
                    OKM=""
                    if [ "$TNEW" = "bscMainnet" ]; then
                        echo -e "  ${RED}⚠ mainnet = РЕАЛНИ ПАРИ. Автопилот/ликвидност/продай/изтегли ще харчат истински BNB от трезора.${NC}"
                        read -p "  Превключвам ${TCUR} → ${TNEW}. Потвърди, като напишеш „mainnet“: " OKM; [ "$OKM" = "mainnet" ] && OKM="да"
                    else
                        read -p "  Превключвам ${TCUR} → ${TNEW} (тестова мрежа). [да/не]: " OKM
                    fi
                    if [ "$OKM" = "да" ]; then
                        ( cd "$PROJECT_ROOT" && TNEW="$TNEW" node -e "const fs=require('fs');const f='private/pupikes-metamask-coin-creator/config.json';const s=fs.readFileSync(f,'utf8').replace(/\"activeNetwork\":\s*\"[^\"]+\"/,'\"activeNetwork\": \"'+process.env.TNEW+'\"');fs.writeFileSync(f,s);console.log('  activeNetwork = '+process.env.TNEW)" )
                    else echo "  Отказано"; fi ;;
                *) echo "  Отказано" ;;
            esac
            press_enter
            ;;
        76)
            echo ""
            echo -e "${BOLD}${CYAN}  Telegram канал на токените — настрой / тест / публикувай${NC}"
            tok_show_net
            echo -e "  ${GRAY}Само СОБСТВЕН канал (без чужди групи, без спам). Първо: Telegram → @BotFather → /newbot → копирай token-а;${NC}"
            echo -e "  ${GRAY}създай канал → Administrators → Add admin → твоя бот → право „Post messages“. После тук: 1 (настрой) → 2 (тест).${NC}"
            echo -e "  ${GRAY}Авто-постове: нов токен / ликвидност / изгаряне / теглене / седмична статистика / ръст на цената (макс. 1 на 30 мин; нов токен — винаги).${NC}"
            echo ""
            tok_run tg status
            echo ""
            echo "    1) настрой (bot token + канал + език)   2) тестово съобщение   3) публикувай текст"
            echo "    4) седмична статистика СЕГА             5) седмична статистика → Scheduled Task (понеделник 10:00) / махни"
            echo "    6) автоматични постове вкл./изкл."
            read -p "  Избери [1-6]: " TS
            case "$TS" in
                1)
                    echo -e "  ${GRAY}Token-ът е като парола — пази се в private/pupikes-metamask-coin-creator/.env и wallet/telegram.json (извън git и извън деплой архива).${NC}"
                    read -r -s -p "  Bot token от @BotFather (не се показва; Enter = от .env): " TGT; echo ""
                    read -r -p "  Канал (@име, t.me/име или chat_id -100…): " TGC
                    read -r -p "  Език на съобщенията [bg / en / ru / bg,en …; Enter = bg]: " TGL
                    if [ -n "$TGC" ]; then if [ -n "$TGT" ]; then tok_run tg setup "$TGT" "$TGC" --lang "${TGL:-bg}"; else tok_run tg setup "$TGC" --lang "${TGL:-bg}"; fi; else echo "  Отказано — липсва канал."; fi
                    TGT="" ;;
                2) tok_run tg test ;;
                3)
                    read -r -p "  Текст на поста: " TGX
                    read -r -p "  id на токена за линкове (напр. harvest) [Enter = без]: " TID
                    if [ -n "$TGX" ]; then
                        echo -e "  ${GRAY}Ботът добавя линковете на токена (ако е избран) и предупреждението за риска; отказва „x5“, „гарантирано“ и подобни.${NC}"
                        read -p "  Публикувам в канала? [да/не]: " OKM
                        if [ "$OKM" = "да" ]; then tok_run tg post "$TGX" $TID; else echo "  Отказано"; fi
                    else echo "  Отказано — празен текст."; fi ;;
                4) read -p "  id на токена [Enter = всички пуснати]: " TID; tok_run tg weekly $TID ;;
                5)
                    if ! command -v schtasks.exe >/dev/null 2>&1; then
                        echo "  Няма schtasks.exe (не е Windows) — cron: 0 10 * * 1 cd <проекта> && node private/pupikes-metamask-coin-creator/bot.js tg weekly"
                    else
                        read -p "  1) регистрирай (всеки понеделник 10:00)   2) махни — избери [1-2]: " TSK
                        if [ "$TSK" = "1" ]; then
                            TGDIR="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet"; mkdir -p "$TGDIR"
                            TGCMD="$TGDIR/tg-weekly.cmd"
                            NODEW="$(cygpath -w "$(command -v node)")"; case "$NODEW" in *.exe|*.EXE) ;; *) NODEW="$NODEW.exe" ;; esac
                            printf '@echo off\r\ncd /d "%s"\r\n"%s" private\\pupikes-metamask-coin-creator\\bot.js tg weekly >> private\\pupikes-metamask-coin-creator\\wallet\\telegram.log 2>&1\r\n' \
                                "$(cygpath -w "$PROJECT_ROOT")" "$NODEW" > "$TGCMD"
                            if schtasks.exe //create //tn PupikesTokensTelegramWeekly //sc weekly //d MON //st 10:00 //tr "$(cygpath -w "$TGCMD")" //f >/dev/null; then
                                echo -e "  ${GREEN}✓ Scheduled Task PupikesTokensTelegramWeekly — всеки понеделник 10:00 → tg weekly (дневник: wallet/telegram.log)${NC}"
                            else echo -e "  ${RED}✗ schtasks не успя${NC}"; fi
                        elif [ "$TSK" = "2" ]; then
                            if schtasks.exe //delete //tn PupikesTokensTelegramWeekly //f >/dev/null 2>&1; then echo "  Scheduled Task PupikesTokensTelegramWeekly е махнат."; else echo "  Няма такава задача."; fi
                        else echo "  Отказано"; fi
                    fi ;;
                6) read -p "  Автоматични постове [on / off]: " TGA; if [ "$TGA" = "on" ] || [ "$TGA" = "off" ]; then tok_run tg auto "$TGA"; else echo "  Отказано"; fi ;;
                *) echo "  Отказано" ;;
            esac
            press_enter
            ;;
        77)
            echo ""
            echo -e "${BOLD}${CYAN}  Guard — автоматична защита (block/freeze/pause; никога необратимо)${NC}"
            tok_show_net
            GPIDF="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet/guard.pid"
            if [ -f "$GPIDF" ]; then echo -e "  Състояние: ${GREEN}работи${NC} (PID $(cat "$GPIDF"))"; else echo -e "  Състояние: ${YELLOW}не върви${NC}"; fi
            echo -e "  ${GRAY}Guard проверява токена на 15 мин и действа САМО защитно (блокира робот / замразява подозрителен превод;${NC}"
            echo -e "  ${GRAY}при неясно или голямо — СПИРА търговията и чака теб). Никога не прави transfer/sell/withdraw/unpause.${NC}"
            if tok_is_mainnet; then echo -e "  ${RED}⚠ РЕАЛНА МРЕЖА: Guard действа САМ (block/freeze/pause) без питане — това е целта му.${NC}"; fi
            echo "    1) старт за токен (отделен прозорец)   2) старт за ВСИЧКИ (отделен прозорец)   3) спри"
            echo "    4) старт тук (в този терминал, Ctrl+C спира)   5) състояние   6) Scheduled Task (15 мин) / махни"
            echo "  ── СЪРВЪР (денонощно) и ОПЕРАТОРСКИ ключ ──"
            echo "    7) сървърен Guard: състояние   8) сървърен Guard: рестарт   9) сървърен Guard: спри"
            echo "   10) оператор: създай ключ   11) оператор: покажи адреса   12) оператор: задай на токен (setOperator)"
            read -p "  Избери [1-12]: " GS
            case "$GS" in
                1|2)
                    if [ "$GS" = "2" ]; then GTID="all"; else
                        GNET=$(node -e 'try{process.stdout.write(require(process.argv[1]).activeNetwork||"bscMainnet")}catch(e){process.stdout.write("bscMainnet")}' "$PROJECT_ROOT/private/pupikes-metamask-coin-creator/config.json" 2>/dev/null)
                        echo -e "  ${GRAY}Пуснати токени в ${GNET} (id):${NC}"
                        ls "$PROJECT_ROOT/private/pupikes-metamask-coin-creator/deployments/" 2>/dev/null | grep -E "^${GNET}-" | grep -vE '\.(stats|audit)\.json$' | sed -E "s/^${GNET}-(.*)\.json$/    \1/" | sort -u
                        read -p "  id на токена: " GTID
                    fi
                    if [ -z "$GTID" ]; then echo "  Отказано — няма id."; else
                        OKM="да"; if tok_is_mainnet; then read -p "  Guard ще действа сам на mainnet. Пускам? [да/не]: " OKM; fi
                        if [ "$OKM" = "да" ]; then
                            if command -v cmd.exe >/dev/null 2>&1; then
                                ( cd "$PROJECT_ROOT" && cmd.exe //c start "Pupikes Guard" cmd //k "node private/pupikes-metamask-coin-creator/bot.js guard $GTID" )
                                echo "  Guard тръгна в отделен прозорец (Pupikes Guard). Спиране: точка 77 → 3. Дневник: wallet/guard.log"
                            else echo "  Няма cmd.exe — пускам тук, Ctrl+C спира."; tok_run guard "$GTID"; fi
                        else echo "  Отказано"; fi
                    fi ;;
                3)
                    if [ -f "$GPIDF" ]; then GP=$(cat "$GPIDF"); taskkill //PID "$GP" //F //T >/dev/null 2>&1 || kill "$GP" 2>/dev/null; rm -f "$GPIDF"; echo "  Guard е спрян (PID $GP)."; else echo "  Guard не върви (липсва wallet/guard.pid)."; fi ;;
                4) read -p "  id на токена [Enter = всички]: " GTID; tok_run guard "${GTID:-all}" ;;
                5) tok_run guard status ;;
                7|8|9)
                    case "$GS" in 7) GA="--status" ;; 8) GA="--restart" ;; 9) GA="--stop" ;; esac
                    if pick_target; then
                        REMOTE="sudo /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh $GA"
                        echo -e "  ${CYAN}${REMOTE}${NC}"
                        ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                        print_run_summary
                    fi ;;
                10) tok_run operator new ;;
                11) tok_run operator show ;;
                12) read -p "  id на токена: " TID; read -p "  адрес на оператора (0x…, Enter = моят operator ключ): " OPA
                    if [ -z "$OPA" ]; then OPA="$(tok_run operator show 2>/dev/null | grep -oE '0x[0-9a-fA-F]{40}' | head -1)"; fi
                    if [ -n "$TID" ] && [ -n "$OPA" ]; then
                        OKM="да"; if tok_is_mainnet; then read -p "  ⚠ РЕАЛНА МРЕЖА — задавам оператор $OPA на $TID. Продължавам? [да/не]: " OKM; fi
                        [ "$OKM" = "да" ] && tok_run set "$TID" operator "$OPA" || echo "  Отказано"
                    else echo "  Отказано — липсва id или адрес."; fi ;;
                6)
                    if ! command -v schtasks.exe >/dev/null 2>&1; then
                        echo "  Няма schtasks.exe (не е Windows) — cron: */15 * * * * cd <проекта> && node private/pupikes-metamask-coin-creator/bot.js guard once all >> private/pupikes-metamask-coin-creator/wallet/guard.log 2>&1"
                    else
                        read -p "  1) регистрирай (на всеки 15 мин, резерв)   2) махни — избери [1-2]: " GSK
                        if [ "$GSK" = "1" ]; then
                            GDIR="$PROJECT_ROOT/private/pupikes-metamask-coin-creator/wallet"; mkdir -p "$GDIR"
                            GCMD="$GDIR/guard-cycle.cmd"
                            NODEW="$(cygpath -w "$(command -v node)")"; case "$NODEW" in *.exe|*.EXE) ;; *) NODEW="$NODEW.exe" ;; esac
                            printf '@echo off\r\ncd /d "%s"\r\n"%s" private\\pupikes-metamask-coin-creator\\bot.js guard once all >> private\\pupikes-metamask-coin-creator\\wallet\\guard.log 2>&1\r\n' \
                                "$(cygpath -w "$PROJECT_ROOT")" "$NODEW" > "$GCMD"
                            if schtasks.exe //create //tn PupikesTokensGuard //sc minute //mo 15 //tr "$(cygpath -w "$GCMD")" //f >/dev/null; then
                                echo -e "  ${GREEN}✓ Scheduled Task PupikesTokensGuard — на всеки 15 мин → guard all (един цикъл; дневник wallet/guard.log)${NC}"
                            else echo -e "  ${RED}✗ schtasks не успя${NC}"; fi
                        elif [ "$GSK" = "2" ]; then
                            if schtasks.exe //delete //tn PupikesTokensGuard //f >/dev/null 2>&1; then echo "  Scheduled Task PupikesTokensGuard е махнат."; else echo "  Няма такава задача."; fi
                        else echo "  Отказано"; fi
                    fi ;;
                *) echo "  Отказано" ;;
            esac
            press_enter
            ;;
        103)
            echo ""
            echo -e "${BOLD}${CYAN}  Имейл-бот — анализ на поща + изпращане с потвърждение${NC}"
            echo ""
            echo -e "    1) Gmail"
            echo -e "    2) abv.bg"
            read -p "  Коя поща? [1-2]: " EPROV
            cd "$SCRIPT_DIR/.."
            if [ "$EPROV" = "2" ]; then
                echo -e "  ${GRAY}Отварям abv.bg (порт 9223). Влез веднъж.${NC}"
                ( node private/email-bot/email-bot-launch.cjs abv )
                read -p "  Влез в abv.bg в прозореца (само първия път). После ENTER: " _
                echo -e "    1) ТЪРСЕНЕ по критерий (изпратени → дата/час, имена+брой прикачени; + последно за исковата молба)"
                read -p "  Избери [1]: " AMODE
                case "$AMODE" in
                    *) read -p "  Заявка (дума/имейл, напр. Расташки): " AQ
                       node private/email-bot/email-bot.cjs --provider abv --search "$AQ" ;;
                esac
            else
                echo -e "  ${GRAY}Отварям Gmail (порт 9223). Влез веднъж.${NC}"
                ( node private/email-bot/email-bot-launch.cjs )
                read -p "  Влез в Gmail в прозореца (само първия път). После ENTER: " _
                echo -e "    1) Анализ на ПАПКА/етикет   2) ТЪРСЕНЕ по критерий   3) Папки   4) Изпрати (с потвърждение)"
                read -p "  Избери [1-4]: " EMODE
                case "$EMODE" in
                    1) read -p "  Име на папката/етикета (напр. proc-smart-rashel-mama): " ELBL
                       node private/email-bot/email-bot.cjs --provider gmail --label "$ELBL" ;;
                    2) read -p "  Заявка (Gmail синтаксис, напр. from:me has:attachment): " EQ
                       node private/email-bot/email-bot.cjs --provider gmail --search "$EQ" ;;
                    3) node private/email-bot/email-bot.cjs --provider gmail --folders ;;
                    4) read -p "  До (имейл): " ETO; read -p "  Заглавие: " ESUBJ; read -p "  Текст: " EBODY
                       echo -e "  ${YELLOW}ПРЕГЛЕД (нищо не се праща):${NC}"
                       node private/email-bot/email-bot.cjs --provider gmail --compose --to "$ETO" --subject "$ESUBJ" --body "$EBODY"
                       read -p "  Да ИЗПРАТЯ ли? напиши точно ДА: " ECONF
                       if [ "$ECONF" = "ДА" ]; then node private/email-bot/email-bot.cjs --provider gmail --compose --to "$ETO" --subject "$ESUBJ" --body "$EBODY" --yes
                       else echo "  Отказано — НЕ е изпратено."; fi ;;
                    *) echo "  Отказано" ;;
                esac
            fi
            press_enter
            ;;
        104)
            echo ""
            echo -e "${BOLD}${CYAN}  Organizer-бот — подреждане на файлове + сравнение на преводи${NC}"
            echo ""
            echo -e "    1) compare — преведени/непреведени документи + сравнение (временна vs нова дир)"
            echo -e "    2) extract — разархивира архиви във временна папка"
            echo -e "    3) exact   — точни дубликати → местене в обща папка"
            echo -e "    4) similar — подобни документи/снимки → местене"
            echo -e "    5) cases   — анализ на преписки/дела (не мести)"
            echo -e "    6) extract-de-bg — извлечи НЕМСКИ документи С български превод → нова папка"
            read -p "  Избери [1-6, Enter=1]: " OZ; OZ="${OZ:-1}"
            cd "$SCRIPT_DIR/.."
            mkdir -p private/organizer-bot/reports
            case "$OZ" in
                6) read -p "  ГЛАВНА дир (--from): " OFROM; read -p "  НОВА дир за извлечените (--to): " OTO
                   read -p "  Превод и без заверка на преводач? (Enter=само заверени, да=всички) : " OLO
                   OLF=""; case "$OLO" in да|Да|ДА|yes|y|Y) OLF="--loose";; esac
                   read -p "  Реално прехвърляне? (Enter=преглед/dry-run, да=прехвърли): " OAP
                   OEX="--dry-run"; case "$OAP" in да|Да|ДА|yes|y|Y) OEX="";; esac
                   OSTATS="private/organizer-bot/reports/extract-de-bg-$(date +%Y%m%d-%H%M%S).md"
                   node private/organizer-bot/organizer-bot.cjs extract-de-bg --from "$OFROM" --to "$OTO" $OLF $OEX --stats "$OSTATS" ;;
                2) read -p "  Архиви (напр. A.rar::папкаA,B.rar::папкаB): " OARC
                   node private/organizer-bot/organizer-bot.cjs extract --archives "$OARC" ;;
                3) read -p "  Папки с файлове (напр. A1,A2): " ODIRS; read -p "  Обща папка (--out): " OOUT
                   read -p "  Реално местене? (Enter=преглед/dry-run, да=местѝ): " OAP
                   OEX=""; case "$OAP" in да|Да|ДА|yes|y|Y) OEX="";; *) OEX="--dry-run";; esac
                   node private/organizer-bot/organizer-bot.cjs exact --dirs "$ODIRS" --out "$OOUT" $OEX ;;
                4) read -p "  Папка с файлове (напр. A1): " ODIRS; read -p "  Обща папка (--out): " OOUT
                   read -p "  Реално местене? (Enter=преглед/dry-run, да=местѝ): " OAP
                   OEX=""; case "$OAP" in да|Да|ДА|yes|y|Y) OEX="";; *) OEX="--dry-run";; esac
                   node private/organizer-bot/organizer-bot.cjs similar --dirs "$ODIRS" --out "$OOUT" $OEX ;;
                5) read -p "  Папки/дела (напр. A1,A2): " ODIRS
                   node private/organizer-bot/organizer-bot.cjs cases --dirs "$ODIRS" --stats "private/organizer-bot/reports/cases-$(date +%Y%m%d-%H%M%S).md" ;;
                *) read -p "  ВРЕМЕННА дир (разархивираната): " OTMP
                   read -p "  НОВА сравнителна дир: " ONEW
                   read -p "  Архиви за разархивиране ПЪРВО (празно=вече са разархивирани): " OARC
                   read -p "  Да чета ли и СКАНИРАНИ преводи (OCR, бавно)? (Enter=не, да=да): " OOCR
                   OF=""; case "$OOCR" in да|Да|ДА|yes|y|Y) OF="--ocr";; esac
                   OSTATS="private/organizer-bot/reports/compare-$(date +%Y%m%d-%H%M%S).md"
                   echo -e "  ${GRAY}Отчет: $OSTATS${NC}"
                   if [ -n "$OARC" ]; then
                       node private/organizer-bot/organizer-bot.cjs compare --temp "$OTMP" --new "$ONEW" --archives "$OARC" $OF --stats "$OSTATS"
                   else
                       node private/organizer-bot/organizer-bot.cjs compare --temp "$OTMP" --new "$ONEW" $OF --stats "$OSTATS"
                   fi ;;
            esac
            press_enter
            ;;
        105)
            echo ""
            echo -e "${BOLD}${CYAN}  Job-бот — работа (регистрация / търсене / кандидатстване / поща)${NC}"
            echo ""
            cd "$SCRIPT_DIR/.."
            echo -e "    1) Регистрация в сайт (+ качва CV)"
            echo -e "    2) Търсене на работа по критерии"
            echo -e "    3) Кандидатстване по обява"
            echo -e "    4) Поща — отговори по кандидатури"
            echo -e "    5) Покажи профила / запазените търсения"
            echo -e "    6) Намери ДРУГИ сайтове за регистрация"
            read -p "  Избери [1-6, Enter=1]: " JB; JB="${JB:-1}"
            case "$JB" in
                6) read -p "  И жив уеб-оглед през браузъра? (Enter=само каталог, да=и уеб): " JDW
                   case "$JDW" in да|Да|ДА|y|Y|yes|YES) node private/job-bot/job-bot.cjs discover --web ;;
                                  *) node private/job-bot/job-bot.cjs discover ;; esac ;;
                2) read -p "  Запазено търсене (име) или Enter за ново: " JNAME
                   if [ -n "$JNAME" ]; then node private/job-bot/job-bot.cjs search --name "$JNAME"
                   else
                       read -p "  Ключови думи: " JKW; read -p "  Локация (празно=няма): " JLOC
                       read -p "  Сайт URL (празно=jobs.bg): " JURL; read -p "  Запази като (име, празно=не): " JSV
                       declare -a A=(search --keywords "$JKW")
                       [ -n "$JLOC" ] && A+=(--location "$JLOC")
                       [ -n "$JURL" ] && A+=(--url "$JURL")
                       [ -n "$JSV" ]  && A+=(--save "$JSV")
                       node private/job-bot/job-bot.cjs "${A[@]}"
                   fi ;;
                3) read -p "  URL на обявата: " JAU
                   read -p "  Да ПОДАМ ли сега? (Enter=само попълвам за преглед, да=подай): " JAS
                   case "$JAS" in да|Да|ДА|y|Y|yes|YES) node private/job-bot/job-bot.cjs apply --url "$JAU" --submit ;;
                                  *) node private/job-bot/job-bot.cjs apply --url "$JAU" ;; esac ;;
                4) read -p "  За колко дни назад? [14]: " JD; JD="${JD:-14}"
                   node private/job-bot/job-bot.cjs inbox --days "$JD" ;;
                5) node private/job-bot/job-bot.cjs profile; echo; node private/job-bot/job-bot.cjs searches ;;
                *) read -p "  Сайт URL (напр. https://alignerr.com/ , https://work.mercor.com/ , https://www.upwork.com/): " JRU
                   echo -e "  ${GRAY}Отварям браузъра — влез/регистрирай се веднъж ръчно и го остави отворен…${NC}"
                   node private/job-bot/job-bot-launch.cjs "$JRU"
                   read -p "  Като си готов в браузъра, ENTER да попълня формата: " _
                   read -p "  Да ПОДАМ ли след попълване? (Enter=само преглед, да=подай): " JRS
                   case "$JRS" in да|Да|ДА|y|Y|yes|YES) node private/job-bot/job-bot.cjs register --url "$JRU" --submit ;;
                                  *) node private/job-bot/job-bot.cjs register --url "$JRU" ;; esac ;;
            esac
            press_enter
            ;;
        106)
            echo ""
            echo -e "${BOLD}${CYAN}  Ads-бот — ОБЯВИ (регистрация / пускане на обяви / сайтове по критерий)${NC}"
            echo ""
            cd "$SCRIPT_DIR/.."
            echo -e "    1) Регистрация в сайт за обяви"
            echo -e "    2) Пусни ОБЯВА (от adsdata/ads.json)"
            echo -e "    3) Намери сайтове по критерий (държава + тип)"
            echo -e "    4) Провери регистрираните сайтове (известяване)"
            echo -e "    5) Виж страница (ботът „вижда\")"
            read -p "  Избери [1-5, Enter=1]: " AB; AB="${AB:-1}"
            case "$AB" in
                2) read -p "  URL на страницата за обява (или на сайта): " APU
                   read -p "  Да ПУБЛИКУВАМ ли сега? (Enter=само попълвам за преглед, да=публикувай): " APS
                   case "$APS" in да|Да|ДА|y|Y|yes|YES) node private/ads-bot/ads-bot.cjs post --url "$APU" --submit ;;
                                  *) node private/ads-bot/ads-bot.cjs post --url "$APU" ;; esac ;;
                3) read -p "  Държава (празно=всички): " ACO; read -p "  Тип обява (празно=всички): " ATY
                   declare -a S=(sites)
                   [ -n "$ACO" ] && S+=(--country "$ACO")
                   [ -n "$ATY" ] && S+=(--type "$ATY")
                   node private/ads-bot/ads-bot.cjs "${S[@]}" ;;
                4) node private/ads-bot/ads-bot.cjs check ;;
                5) read -p "  URL: " ASU; node private/ads-bot/ads-bot.cjs see --url "$ASU" ;;
                *) read -p "  Сайт URL (напр. https://www.olx.bg/): " ARU
                   echo -e "  ${GRAY}Отварям браузъра — влез/регистрирай се веднъж ръчно и го остави отворен…${NC}"
                   node private/ads-bot/ads-bot-launch.cjs "$ARU"
                   read -p "  Като си готов в браузъра, ENTER да попълня формата: " _
                   read -p "  Да ПОДАМ ли след попълване? (Enter=само преглед, да=подай): " ARS
                   case "$ARS" in да|Да|ДА|y|Y|yes|YES) node private/ads-bot/ads-bot.cjs register --url "$ARU" --submit ;;
                                  *) node private/ads-bot/ads-bot.cjs register --url "$ARU" ;; esac ;;
            esac
            press_enter
            ;;
        107)
            echo ""
            echo -e "${BOLD}${CYAN}  Pinduoduo-бот — търсене в Китай + превод на български${NC}"
            echo ""
            cd "$SCRIPT_DIR/.."
            echo -e "    1) Ново търсене (критерий + филтри)"
            echo -e "    2) Пусни ЗАПАЗЕНО търсене"
            echo -e "    3) Покажи запазените търсения"
            echo -e "    4) Отвори резултат № от последния отчет"
            echo -e "    5) Отвори браузъра (влез в Pinduoduo веднъж ръчно)"
            echo -e "    6) Внеси бисквитки от Firefox (ако си логнат там, не в Chrome)"
            read -p "  Избери [1-6, Enter=1]: " PB; PB="${PB:-1}"
            case "$PB" in
                6) echo -e "  ${GRAY}Във Firefox: разширение „Cookie-Editor\" → отвори yangkeduo.com → Export (JSON) → запази файл.${NC}"
                   read -p "  Път до експортирания JSON файл: " PCK
                   [ -n "$PCK" ] && node private/pinduoduo-bot/pinduoduo-bot.cjs cookies --import "$PCK" ;;
                2) node private/pinduoduo-bot/pinduoduo-bot.cjs saved
                   read -p "  Име на запазеното търсене: " PNM
                   [ -n "$PNM" ] && node private/pinduoduo-bot/pinduoduo-bot.cjs search --name "$PNM" ;;
                3) node private/pinduoduo-bot/pinduoduo-bot.cjs saved ;;
                4) read -p "  Номер на резултата: " PRN
                   node private/pinduoduo-bot/pinduoduo-bot.cjs open --n "${PRN:-1}" ;;
                5) echo -e "  ${GRAY}Отварям браузъра — влез в yangkeduo.com веднъж и го остави отворен…${NC}"
                   node private/pinduoduo-bot/pinduoduo-bot-launch.cjs ;;
                *) read -p "  Критерий за търсене (напр. playstation 5 pro): " PKEY
                   read -p "  Преведи критерия на КИТАЙСКИ преди търсене? (Enter=не, да=да): " PZH
                   read -p "  Изключи думи/символи/цифри (разделени със запетая, празно=без): " PEXC
                   read -p "  Минимална цена ¥ (празно=без): " PMIN
                   read -p "  Максимална цена ¥ (празно=без): " PMAX
                   read -p "  Запази това търсене под име? (празно=не): " PSAVE
                   declare -a P=(search --key "$PKEY")
                   case "$PZH" in да|Да|ДА|y|Y|yes|YES) P+=(--zh) ;; esac
                   [ -n "$PEXC" ]  && P+=(--exclude "$PEXC")
                   [ -n "$PMIN" ]  && P+=(--min "$PMIN")
                   [ -n "$PMAX" ]  && P+=(--max "$PMAX")
                   [ -n "$PSAVE" ] && P+=(--save "$PSAVE")
                   node private/pinduoduo-bot/pinduoduo-bot.cjs "${P[@]}" ;;
            esac
            press_enter
            ;;
        94)
            echo ""
            echo -e "${BOLD}${CYAN}  Pupikes Дом — поддръжка на дома (ток/вода/компютри/медицина/лекарства)${NC}"
            echo ""
            cd "$SCRIPT_DIR/.."
            echo -e "    1) Старт на сървъра (уеб за ролите → http://localhost:8080)"
            echo -e "    2) ТЕСТОВЕ на логиката/бекенда (verify.cjs — бизнес правилата, API)"
            echo -e "    3) Генерирай мелодиите (спешен / проблем)"
            echo -e "    4) DEMO данни (готови собственик+майстор+модератор+имоти+сигнали)"
            echo -e "    5) УЕБ/приложения тест (5-те роля-входа + заключване на ролята + лончър)"
            read -p "  Избери [1-5, Enter=1]: " PD; PD="${PD:-1}"
            case "$PD" in
                2) node private/pupikes-dom/scripts/verify.cjs ;;
                5) node private/pupikes-dom/scripts/verify-web.cjs ;;
                3) node private/pupikes-dom/scripts/make-sounds.cjs ;;
                4) read -p "  Пресъздай отначало (трие старото demo)? [y/N]: " PDR
                   if [ "$PDR" = "y" ] || [ "$PDR" = "Y" ]; then node private/pupikes-dom/scripts/seed-demo.cjs --reset; else node private/pupikes-dom/scripts/seed-demo.cjs; fi ;;
                *) [ -f private/pupikes-dom/web/sounds/emergency.wav ] || node private/pupikes-dom/scripts/make-sounds.cjs
                   echo -e "  ${GRAY}Сървърът тръгва на http://localhost:8080 — отвори го в браузър. Спри с Ctrl+C.${NC}"
                   echo -e "  ${GRAY}Център (seed вход): center@pupikes.local / bgmasters${NC}"
                   node private/pupikes-dom/src/server.cjs ;;
            esac
            press_enter
            ;;
        95)
            echo ""
            echo -e "${BOLD}${CYAN}  Pupikes Дом — сървър + приложения (едно приложение, две части)${NC}"
            echo -e "  ${GRAY}Апаве зареждат страниците ОТ сървъра → при ПЪРВО пускане избери опция 1 (Всичко).${NC}"
            echo ""
            echo -e "    1) Всичко — деплой на сървъра + билд на приложенията  [при първо пускане]"
            echo -e "    2) Само сървъра (уеб + услуга kcy-pupikes-dom :3018, nginx /dom/)"
            echo -e "    3) Само приложенията (APK за 4 роли + APK/.exe за Център)"
            read -p "  Избери [1-3, Enter=1]: " PDALL; PDALL="${PDALL:-1}"
            PD_DO_SERVER=0; PD_DO_APPS=0
            case "$PDALL" in
                1) PD_DO_SERVER=1; PD_DO_APPS=1 ;;
                2) PD_DO_SERVER=1 ;;
                3) PD_DO_APPS=1 ;;
                *) echo "  Отказано"; press_enter; continue ;;
            esac
            cd "$SCRIPT_DIR/.."
            PD_DOMAIN="take.offbitch.com"

            # ─────── ЧАСТ 1: СЪРВЪР (деплой на уеб + услуга) ───────
            if [ "$PD_DO_SERVER" = 1 ]; then
                echo ""
                echo -e "${BOLD}${CYAN}  Деплой на Pupikes Дом — на коя машина?${NC}"
                echo ""
                if pick_target; then
                    PD_DOMAIN="$PICK_SRV"
                    # САМОДОСТАТЪЧНО: качва само private/pupikes-dom + 03/35 → sudoers → вдига услугата.
                    STG="/var/www/deploy"
                    TARN="kcy-pupikes-dom-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"
                    TAR="${HOME}/${TARN}"
                    echo ""
                    echo -e "  ${YELLOW}[1/3] Качвам файловете на Pupikes Дом + setup-скрипта в staging на ${PICK_SRV}...${NC}"
                    tar -czf "$TAR" --exclude='node_modules' --exclude='.git' --exclude='data' --exclude='uploads' \
                        deploy-scripts/server/03-kcy-admin-sudo.sh \
                        deploy-scripts/server/35-setup-pupikes-dom-service.sh \
                        private/pupikes-dom 2>/dev/null
                    ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "mkdir -p ${STG}" 2>/dev/null
                    if scp -o ConnectTimeout=90 -P "$PICK_PORT" -q "$TAR" "${PICK_USER}@${PICK_SRV}:${STG}/${TARN}"; then
                        rm -f "$TAR"
                        echo -e "  ${YELLOW}[2/3] Прилагам sudoers (03) + [3/3] вдигам kcy-pupikes-dom (:3018) + nginx /dom/...${NC}"
                        echo ""
                        ssh -t -o ConnectTimeout=180 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "
                            set -e
                            cd ${STG}
                            tar -xzf '${TARN}'
                            rm -f '${TARN}'
                            find deploy-scripts/server -name '35-*.sh' -o -name '03-*.sh' 2>/dev/null | xargs -r sed -i 's/\r\$//' 2>/dev/null || true
                            chmod +x deploy-scripts/server/03-kcy-admin-sudo.sh deploy-scripts/server/35-setup-pupikes-dom-service.sh 2>/dev/null || true
                            sudo ${STG}/deploy-scripts/server/03-kcy-admin-sudo.sh >/dev/null
                            echo '  ✓ sudoers обновен — 35 вече е разрешен без парола'
                            sudo ${STG}/deploy-scripts/server/35-setup-pupikes-dom-service.sh
                        "
                        RC=$?
                    else
                        rm -f "$TAR"
                        echo -e "  ${RED}✗ Качването (scp) не успя — проверка на връзката.${NC}"
                        RC=1
                    fi
                    print_run_summary
                    echo ""
                    if [ "$RC" -eq 0 ]; then
                        echo -e "  ${GREEN}✓ Сървърът е готов на ${PICK_SRV}. Тест: https://<домейн>/dom/${NC}"
                        echo -e "  ${GRAY}nginx маршрутът /dom/ се активира напълно след опция 2 (include kcy-apps/*.conf).${NC}"
                    else
                        echo -e "  ${RED}✗ Деплоят върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                    fi
                else echo "  Деплоят отказан"; fi
            fi

            # ─────── ЧАСТ 2: ПРИЛОЖЕНИЯ (APK/.exe, локално) ───────
            if [ "$PD_DO_APPS" = 1 ]; then
                echo ""
                if ! command -v npm >/dev/null 2>&1; then
                    echo -e "  ${YELLOW}! npm липсва — пропускам билда на приложенията.${NC}"
                elif [ ! -f "private/pupikes-dom/apps/build.cjs" ]; then
                    echo -e "  ${RED}✗ Няма private/pupikes-dom/apps/build.cjs${NC}"
                else
                    echo -e "${BOLD}${CYAN}  Билд на приложенията — кои?${NC}"
                    echo -e "    1) Всички — APK за 4 роли + APK и .exe за Център  [по подразбиране]"
                    echo -e "    2) Само .exe (Център, десктоп)"
                    echo -e "    3) Само APK-тата"
                    read -p "  Избери [1-3, Enter=1]: " PDB; PDB="${PDB:-1}"
                    read -p "  Домейн на сървъра за апаве [Enter = ${PD_DOMAIN}]: " PDDOM; PDDOM="${PDDOM:-$PD_DOMAIN}"
                    # Единна билд-логика (точка 7): BAC_SCOPE=dom + формат през BAC_PRIV_ONLY
                    case "$PDB" in 2) PDONLY="exe" ;; 3) PDONLY="apk" ;; *) PDONLY="" ;; esac
                    BAC_SCOPE="dom" BAC_PRIV_ONLY="$PDONLY" PUPIKES_DOM_DOMAIN="$PDDOM" bash "$SCRIPT_DIR/build-all-clients.sh"
                    echo -e "  ${GREEN}Приложенията са в: private/pupikes-dom/apps/release/${NC}"
                fi
            fi
            press_enter
            ;;
        80)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY Selflearning Friend relay (systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: вдига kcy-selflearning (node :3013) + nginx /api/selflearning/."
                echo "    (nginx маршрутът се активира напълно след опция 2 — пълен деплой.)"
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-selflearning услугата е настроена на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        81)
            echo ""
            echo -e "${BOLD}${CYAN}  СВЪРЖИ Selflearning робот към сървър — кой сървър?${NC}"
            echo -e "  ${GRAY}(prod / VM, или custom за чужд сървър при продажба/прехвърляне)${NC}"
            echo ""
            if pick_target; then
                MODE=$(ask_choice "Какво да направя на ${PICK_SRV}?" \
                    "Само проверки (без деплой)" \
                    "Проверки + вдигни relay-а (деплой)" \
                    "Проверки + деплой + достъп по Tailscale за телефона (за VM БЕЗ публичен домейн)" \
                    "Проверки + деплой + РЕСЕТ на робота (трие база+token — за нов/прехвърлен!)")
                RFLAGS=""
                case "$MODE" in
                    "Само проверки (без деплой)") RFLAGS="" ;;
                    "Проверки + вдигни relay-а (деплой)") RFLAGS="--deploy" ;;
                    "Проверки + деплой + достъп по Tailscale за телефона (за VM БЕЗ публичен домейн)") RFLAGS="--deploy --tailscale" ;;
                    "Проверки + деплой + РЕСЕТ на робота (трие база+token — за нов/прехвърлен!)") RFLAGS="--deploy --reset"; DB_DROP_INFO="ДА — selflearning база + token ИЗТРИТИ (ресет)" ;;
                    *) echo "  Отказано"; press_enter; continue ;;
                esac
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh ${RFLAGS}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Прави проверки на сървъра + правило „1 сървър = 1 робот\", после (по избор)"
                echo "    вдига relay-а и показва URL+token за роботчето."
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — виж данните за връзка по-горе (URL + token)${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка/NO-GO (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        82)
            echo ""
            echo -e "${BOLD}${CYAN}  ТЕСТ-БОТ Selflearning — ВСИЧКИ тестове (ЛОКАЛНО)${NC}"
            echo -e "  ${GRAY}1) 100 знание-заявки  ·  2) способности (YouTube/превод/връзка)  ·  3) безопасни задачи на сървъра.${NC}"
            echo ""
            SLF_DIR="$SCRIPT_DIR/../huawei/selflearning-friend"
            if [ ! -f "$SLF_DIR/tools/test-bot.mjs" ] || [ ! -f "$SLF_DIR/tools/test-bot-tasks.mjs" ]; then
                echo -e "  ${RED}✗ Не намирам тестовете в $SLF_DIR/tools/ — прекъсвам.${NC}"
                press_enter; continue
            fi
            read -p "  Колко знание-заявки? [Enter = 100, 0 = пропусни]: " SLF_N
            SLF_N="${SLF_N:-100}"
            read -p "  Token на робота за СЪРВЪРНИЯ тест (Enter = само DRY-RUN, без сървър): " SLF_TOK
            SLF_DOM="selflearning.bot.nu"; SLF_SBX="/var/lib/kcy-selflearning/data/exec-sandbox"
            if [ -n "$SLF_TOK" ]; then
                read -p "  Домейн [Enter = selflearning.bot.nu]: " _D; SLF_DOM="${_D:-selflearning.bot.nu}"
                read -p "  Пясъчник [Enter = ${SLF_SBX}]: " _S; SLF_SBX="${_S:-$SLF_SBX}"
            fi
            # ЛОГ: logs/<източник>/<скрипт>-<какво>-<дата_час>.log (виж logs/README.md).
            # Папката е извън git и извън деплоя. tee → и на екрана, и във файла.
            LOG_DIR="$SCRIPT_DIR/../logs/selflearning-testbot"
            mkdir -p "$LOG_DIR"
            LOGFILE="$LOG_DIR/test-bot-all-$(date +%Y-%m-%d_%H-%M-%S).log"
            echo -e "  ${GRAY}Лог: ${LOGFILE}${NC}"
            echo "=== ТЕСТ-БОТ Selflearning $(date) | домейн=${SLF_DOM} | live=$([ -n "$SLF_TOK" ] && echo да || echo не) ===" > "$LOGFILE"
            # 1) ЗНАНИЕ — 100 направления (без сървър).
            if [ "$SLF_N" != "0" ]; then
                echo ""; echo -e "  ${YELLOW}► node tools/test-bot.mjs ${SLF_N}${NC}"; echo ""
                ( cd "$SLF_DIR" && node tools/test-bot.mjs "$SLF_N" ) 2>&1 | tee -a "$LOGFILE"
            fi
            # 2+3) СПОСОБНОСТИ + СЪРВЪР — live при token, иначе DRY-RUN.
            echo ""
            if [ -n "$SLF_TOK" ]; then
                echo -e "  ${YELLOW}► node tools/test-bot-tasks.mjs --live ${SLF_DOM} <token> ${SLF_SBX}${NC}"
                echo -e "  ${GRAY}Изисква exec ВКЛЮЧЕН на сървъра (.env SELFLEARNING_EXEC_ENABLED=1 + деплой/рестарт на услугата).${NC}"; echo ""
                ( cd "$SLF_DIR" && node tools/test-bot-tasks.mjs --live "$SLF_DOM" "$SLF_TOK" "$SLF_SBX" ) 2>&1 | tee -a "$LOGFILE"
            else
                echo -e "  ${YELLOW}► node tools/test-bot-tasks.mjs   ${GRAY}(DRY-RUN — без докосване на сървър)${NC}"; echo ""
                ( cd "$SLF_DIR" && node tools/test-bot-tasks.mjs ) 2>&1 | tee -a "$LOGFILE"
            fi
            echo ""; echo -e "  ${GREEN}✓ Логът е записан: ${LOGFILE}${NC}"
            press_enter
            ;;
        83)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY Pupikes Relay (API прокси, systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh"
                echo ""
                echo -e "  ${YELLOW}Скриптът се изпълнява на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo "  → Резултат: вдига kcy-relay (node :3014) + nginx /api/relay/ (маршрутът е пълен след опция 2)."
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-relay е настроен на ${PICK_SRV}. Тест: https://<домейн>/api/relay/health${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        88)
            echo ""
            echo -e "${BOLD}${CYAN}  Коя програма?${NC}"
            P88=(manager sendto desk organizer ai authenticator chat tools accounting)
            N88=("Pupikes-Manager" "Pupikes-SendTo" "Pupikes-Desk" "Pupikes-Organizer" "Pupikes-AI" "Pupikes-Authenticator" "Pupikes-Chat" "Pupikes-Tools" "Pupikes-Accounting")
            for i in "${!P88[@]}"; do echo "    $((i+1))) ${N88[$i]}"; done
            echo "    10) ВСИЧКИТЕ 9 (създава наново само променените)"
            read -p "  Избери [1-10]: " W88
            if [[ "$W88" =~ ^([1-9]|10)$ ]]; then
                if [ "$W88" = 10 ]; then A88=all; U88=("${P88[@]}"); else A88="${P88[$((W88-1))]}"; U88=("$A88"); fi
                echo ""; echo "    1) Създай инсталаторите и ги качи на pupikes.app  [по подразбиране]"
                echo "    2) Само създай инсталаторите"; echo "    3) Само качи готовите"
                read -p "  Избери [1-3, Enter=1]: " D88
                OK88=1
                if [ "${D88:-1}" != 3 ]; then
                    case "$A88" in
                        # Manager е последен: носи останалите в себе си
                        all)         ( export KCY_ONLY_CHANGED=1; B="$SCRIPT_DIR/build-all-clients.sh"
                                       BAC_SCOPE=sendto bash "$B" && BAC_SCOPE=desk bash "$B" && BAC_SCOPE=apps BAC_APPS="organizer ai authenticator chat tools accounting" bash "$B" && BAC_SCOPE=apps BAC_APPS="manager manager-phone" bash "$B" ) ;;
                        sendto|desk) BAC_SCOPE="$A88" bash "$SCRIPT_DIR/build-all-clients.sh" ;;
                        manager)     BAC_SCOPE=apps BAC_APPS="manager manager-phone" bash "$SCRIPT_DIR/build-all-clients.sh" ;;
                        *)           BAC_SCOPE=apps BAC_APPS="$A88" bash "$SCRIPT_DIR/build-all-clients.sh" ;;
                    esac || OK88=0
                fi
                [ "$OK88" = 1 ] && [ "${D88:-1}" != 2 ] && bash "$SCRIPT_DIR/upload-group.sh" "${U88[@]}"
            else echo "  Отказано"; fi
            press_enter
            ;;
        87)
            echo ""
            echo -e "${BOLD}${CYAN}  Сървърни настройки за приложението Pupikes-SendTo — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                # ЕДНО ДЕЙСТВИЕ = ВСИЧКО ГОТОВО: първо компилирам клиента локално (APK → release/),
                # после качвам само файловете + вдигам сървъра.
                echo ""
                echo -e "  ${YELLOW}[1/4] Компилирам клиентското приложение локално → private/pupikes-sendto/release/ ...${NC}"
                build_pupikes_client sendto
                # САМОДОСТАТЪЧНО: качва САМО файловете на PupikesSendTo (private/pupikes-sendto, без
                # node_modules/билдове) + двата нужни скрипта (sudoers 03 + setup 28) → прилага sudoers
                # (03, без парола; разрешава 28) → вдига услугата (28). Нула пароли, нула ръчни команди.
                STG="/var/www/deploy"
                TARN="kcy-sendto-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"
                TAR="${HOME}/${TARN}"
                echo ""
                echo -e "  ${YELLOW}[2/4] Качвам само файловете на PupikesSendTo + setup-скрипта в staging на ${PICK_SRV}...${NC}"
                # release/ и android/ (готовите .exe/APK, ~440 MB) не трябват на сървъра — 28 взима само server/web
                tar -czf "$TAR" --exclude='node_modules' --exclude='.git' --exclude='dist' --exclude='dist-exe' \
                    --exclude='private/pupikes-sendto/release' --exclude='private/pupikes-sendto/android' \
                    deploy-scripts/server/03-kcy-admin-sudo.sh \
                    deploy-scripts/server/28-setup-sendto-server.sh \
                    private/pupikes-sendto 2>/dev/null
                ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "mkdir -p ${STG}" 2>/dev/null
                if scp -o ConnectTimeout=90 -P "$PICK_PORT" -q "$TAR" "${PICK_USER}@${PICK_SRV}:${STG}/${TARN}"; then
                    rm -f "$TAR"
                    echo -e "  ${YELLOW}[3/4] Прилагам sudoers (03) + [4/4] вдигам kcy-sendto (:3016) + nginx /sendto/...${NC}"
                    echo ""
                    ssh -t -o ConnectTimeout=180 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "
                        set -e
                        cd ${STG}
                        tar -xzf '${TARN}'
                        rm -f '${TARN}'
                        find deploy-scripts/server -name '28-*.sh' -o -name '03-*.sh' 2>/dev/null | xargs -r sed -i 's/\r\$//' 2>/dev/null || true
                        chmod +x deploy-scripts/server/03-kcy-admin-sudo.sh deploy-scripts/server/28-setup-sendto-server.sh 2>/dev/null || true
                        sudo ${STG}/deploy-scripts/server/03-kcy-admin-sudo.sh >/dev/null
                        echo '  ✓ sudoers обновен — 28 вече е разрешен без парола'
                        sudo ${STG}/deploy-scripts/server/28-setup-sendto-server.sh
                    "
                    RC=$?
                else
                    rm -f "$TAR"
                    echo -e "  ${RED}✗ Качването (scp) не успя — проверка на връзката.${NC}"
                    RC=1
                fi
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-sendto е настроен на ${PICK_SRV}. Тест: https://<домейн>/sendto/${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        115)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY Pupikes-Desk (отдалечена връзка, systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                # ЕДНО ДЕЙСТВИЕ = ВСИЧКО ГОТОВО: първо компилирам клиента локално (.exe + APK → release/),
                # после качвам само файловете + вдигам сървъра.
                echo ""
                echo -e "  ${YELLOW}[1/4] Компилирам клиентското приложение локално (.exe + APK) → private/pupikes-desk/release/ ...${NC}"
                build_pupikes_client desk
                # САМОДОСТАТЪЧНО: качва САМО файловете на Pupikes-Desk (private/pupikes-desk, без
                # node_modules/билдове/electron) + двата нужни скрипта (sudoers 03 + setup 29) → прилага
                # sudoers (03, без парола; разрешава 29) → вдига услугата (29). Нула пароли, нула ръчни команди.
                STG="/var/www/deploy"
                TARN="kcy-desk-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"
                TAR="${HOME}/${TARN}"
                echo ""
                echo -e "  ${YELLOW}[2/4] Качвам само файловете на Pupikes-Desk + setup-скрипта в staging на ${PICK_SRV}...${NC}"
                # release/ и android/ (готовите .exe/APK, ~850 MB) не трябват на сървъра — 29 взима само server/renderer
                tar -czf "$TAR" --exclude='node_modules' --exclude='.git' --exclude='dist' --exclude='dist-exe' \
                    --exclude='private/pupikes-desk/release' --exclude='private/pupikes-desk/android' \
                    deploy-scripts/server/03-kcy-admin-sudo.sh \
                    deploy-scripts/server/29-setup-desk-server.sh \
                    private/pupikes-desk 2>/dev/null
                ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "mkdir -p ${STG}" 2>/dev/null
                if scp -o ConnectTimeout=90 -P "$PICK_PORT" -q "$TAR" "${PICK_USER}@${PICK_SRV}:${STG}/${TARN}"; then
                    rm -f "$TAR"
                    echo -e "  ${YELLOW}[3/4] Прилагам sudoers (03) + [4/4] вдигам kcy-desk (:3017) + nginx /desk/...${NC}"
                    echo ""
                    ssh -t -o ConnectTimeout=180 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "
                        set -e
                        cd ${STG}
                        tar -xzf '${TARN}'
                        rm -f '${TARN}'
                        find deploy-scripts/server -name '29-*.sh' -o -name '03-*.sh' 2>/dev/null | xargs -r sed -i 's/\r\$//' 2>/dev/null || true
                        chmod +x deploy-scripts/server/03-kcy-admin-sudo.sh deploy-scripts/server/29-setup-desk-server.sh 2>/dev/null || true
                        sudo ${STG}/deploy-scripts/server/03-kcy-admin-sudo.sh >/dev/null
                        echo '  ✓ sudoers обновен — 29 вече е разрешен без парола'
                        sudo ${STG}/deploy-scripts/server/29-setup-desk-server.sh
                    "
                    RC=$?
                else
                    rm -f "$TAR"
                    echo -e "  ${RED}✗ Качването (scp) не успя — проверка на връзката.${NC}"
                    RC=1
                fi
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-desk е настроен на ${PICK_SRV}. Тест: https://<домейн>/desk/${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        89)
            echo ""
            echo -e "${BOLD}${CYAN}  DEPLOY НАШ TURN/STUN сървър (coturn) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                # САМОДОСТАТЪЧНО: качва само нужните 2 скрипта (sudoers 03 + setup 34) → прилага sudoers
                # (03, без парола; разрешава 34) → инсталира+вдига coturn (34). Нула пароли, нула ръчни команди.
                STG="/var/www/deploy"
                TARN="kcy-turn-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"
                TAR="${HOME}/${TARN}"
                echo ""
                echo -e "  ${YELLOW}[1/3] Качвам setup-скрипта за TURN в staging на ${PICK_SRV}...${NC}"
                tar -czf "$TAR" \
                    deploy-scripts/server/03-kcy-admin-sudo.sh \
                    deploy-scripts/server/34-setup-turn-server.sh 2>/dev/null
                ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "mkdir -p ${STG}" 2>/dev/null
                if scp -o ConnectTimeout=90 -P "$PICK_PORT" -q "$TAR" "${PICK_USER}@${PICK_SRV}:${STG}/${TARN}"; then
                    rm -f "$TAR"
                    echo -e "  ${YELLOW}[2/3] Прилагам sudoers (03) + [3/3] инсталирам+вдигам coturn (TURN :3478 / TLS :5349)...${NC}"
                    echo ""
                    ssh -t -o ConnectTimeout=300 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "
                        set -e
                        cd ${STG}
                        tar -xzf '${TARN}'
                        rm -f '${TARN}'
                        find deploy-scripts/server -name '34-*.sh' -o -name '03-*.sh' 2>/dev/null | xargs -r sed -i 's/\r\$//' 2>/dev/null || true
                        chmod +x deploy-scripts/server/03-kcy-admin-sudo.sh deploy-scripts/server/34-setup-turn-server.sh 2>/dev/null || true
                        sudo ${STG}/deploy-scripts/server/03-kcy-admin-sudo.sh >/dev/null
                        echo '  ✓ sudoers обновен — 34 вече е разрешен без парола'
                        sudo ${STG}/deploy-scripts/server/34-setup-turn-server.sh
                    "
                    RC=$?
                else
                    rm -f "$TAR"
                    echo -e "  ${RED}✗ Качването (scp) не успя — проверка на връзката.${NC}"
                    RC=1
                fi
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — наш TURN е вдигнат на ${PICK_SRV}. Сега пусни пак 87 и 115 за новия TURN адрес.${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        85)
            echo ""
            echo -e "${BOLD}${CYAN}  MEDIKIT услуга (лекарства/заболявания: справки + учене, systemd+nginx) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                MK_SH="/var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh"
                echo ""
                echo -e "  ${CYAN}1)${NC} Инсталирай/обнови услугата (kcy-medikit :3015 + nginx /api/medikit/)"
                echo -e "  ${CYAN}2)${NC} Статус — размер на склада / лимит / броячи"
                echo -e "  ${CYAN}3)${NC} Смени лимита на диска (напр. 3G, 500M) — data/ на сървъра"
                echo -e "  ${CYAN}4)${NC} Други лимити: записа/IP/ден · таван отпечатъци · prune on/off"
                echo ""
                read -p "  Избор [1-4, Enter=1]: " MK_CH; MK_CH="${MK_CH:-1}"
                case "$MK_CH" in
                    2) REMOTE="sudo $MK_SH --status" ;;
                    3) read -p "  Нов общ лимит за data/ (пример: 3G, 500M, 2147483648): " MK_LIM
                       [ -z "$MK_LIM" ] && { echo "  Отказано"; press_enter; continue; }
                       REMOTE="sudo $MK_SH --limit $MK_LIM" ;;
                    4) read -p "  Записа на IP за ден (Enter=без промяна): " MK_IPD
                       read -p "  Таван на научените отпечатъци (Enter=без промяна): " MK_IMG
                       read -p "  При пълен склад да реже най-слабо потвърденото? on/off (Enter=без промяна): " MK_PR
                       MK_ARGS=""; [ -n "$MK_IPD" ] && MK_ARGS="$MK_ARGS --per-ip-day $MK_IPD"; [ -n "$MK_IMG" ] && MK_ARGS="$MK_ARGS --max-images $MK_IMG"; [ -n "$MK_PR" ] && MK_ARGS="$MK_ARGS --prune $MK_PR"
                       [ -z "$MK_ARGS" ] && { echo "  Нищо за промяна"; press_enter; continue; }
                       REMOTE="sudo $MK_SH$MK_ARGS" ;;
                    *) REMOTE="sudo $MK_SH" ;;
                esac
                echo ""
                echo -e "  ${YELLOW}Скриптът се изпълнява на сървъра (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                [ "$MK_CH" = "1" ] && echo "  → Резултат: вдига kcy-medikit (node :3015) + nginx /api/medikit/ (маршрутът е пълен след опция 2). data/ и config.json се пазят."
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — kcy-medikit на ${PICK_SRV}. Тест: https://pupikes.app/api/medikit/health · stats: /api/medikit/stats${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        84)
            echo ""
            echo -e "${BOLD}${CYAN}  ВИДЕОКАРТА ЗА РОБОТА — Ollama на ХОСТА → виртуалната машина (вариант 1)${NC}"
            echo -e "  ${GRAY}Моделът върви на хоста (на 3090), relay-ят във виртуалката само сочи към него.${NC}"
            echo -e "  ${GRAY}(VirtualBox/VMware Workstation не подават картата на госта — затова така.)${NC}"
            echo ""
            # --- ЧАСТ 1: ХОСТ (Windows PowerShell) ---
            read -p "  Кой модел да ползва роботчето? [Enter = qwen3.5:9b]: " H_MODEL
            H_MODEL="${H_MODEL:-qwen3.5:9b}"
            read -p "  Коя видеокарта (индекс, напр. 0; Enter = ще те пита/всички): " H_GPU
            H_GPU="${H_GPU:-2147483647}"   # 2147483647 = sentinel „-Gpu -1\" (питай вътре)
            [ "$H_GPU" = "2147483647" ] && H_GPU="-1"
            PS1="$SCRIPT_DIR/host/84-host-gpu-ollama.ps1"
            if [ ! -f "$PS1" ]; then
                echo -e "  ${RED}✗ Липсва $PS1${NC}"; press_enter; continue
            fi
            echo ""
            echo -e "  ${YELLOW}► Настройвам ХОСТА (видеокарта + слушане навън + защитна стена)…${NC}"
            echo -e "  ${GRAY}(защитната стена може да поиска потвърждение UAC)${NC}"
            echo ""
            powershell.exe -ExecutionPolicy Bypass -File "$(cygpath -w "$PS1" 2>/dev/null || echo "$PS1")" -Model "$H_MODEL" -Gpu "$H_GPU"
            echo ""
            # --- ЧАСТ 2: ВИРТУАЛКА (SSH) ---
            read -p "  IP на хоста, видим от виртуалката [Enter = 192.168.0.133]: " H_IP
            H_IP="${H_IP:-192.168.0.133}"
            read -p "  Порт на Ollama [Enter = 11434]: " H_PORT
            H_PORT="${H_PORT:-11434}"
            echo ""
            echo -e "  ${BOLD}${CYAN}  Сега виртуалната машина — кой сървър?${NC}"
            echo -e "  ${GRAY}(избери VM — там е relay-ят, който ще сочи към хоста)${NC}"
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh ${H_IP} ${H_MODEL} ${H_PORT}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на виртуалката (проектът трябва да е качен — опция 2/4):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Насочва relay-а към Ollama на хоста, спира локалния CPU модел, рестарт + проба."
                echo ""
                # Изчакваме виртуалката да е будна — за да не гръмне с „Connection timed out",
                # ако е изключена. Настройването е автоматично: пусни я и менюто само продължава.
                vm_reachable() { ssh -o BatchMode=yes -o ConnectTimeout=6 -o StrictHostKeyChecking=accept-new \
                    -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" true >/dev/null 2>&1; }
                if ! vm_reachable; then
                    echo -e "  ${YELLOW}⏳ ${PICK_SRV} не отговаря — изглежда е изключена.${NC}"
                    WAITPICK=$(ask_choice "Какво да направя?" \
                        "Изчакай — ПУСНИ виртуалката сега, проверявам на всеки 5с (до ~3 мин)" \
                        "Откажи (хостът е настроен; пусни 84 пак след старт на VM)")
                    if [ "$WAITPICK" = "Изчакай — ПУСНИ виртуалката сега, проверявам на всеки 5с (до ~3 мин)" ]; then
                        echo "  Пусни виртуалката в VirtualBox сега… чакам да се появи."
                        _n=0
                        until vm_reachable; do
                            _n=$((_n+1))
                            if [ "$_n" -ge 18 ]; then echo -e "\n  ${RED}Не дойде до ~3 мин. Откажи и пробвай пак.${NC}"; break; fi
                            printf "\r    чакам… (%s/18)   " "$_n"; sleep 5
                        done
                        echo ""
                        if ! vm_reachable; then echo "  Отказано."; press_enter; continue; fi
                        echo -e "  ${GREEN}✓ Будна е — продължавам автоматично.${NC}"
                    else
                        echo "  Отказано (хостът е готов; пусни 84 пак след старт на VM)."; press_enter; continue
                    fi
                fi
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово — роботчето вече дъвче на видеокартата на хоста (${H_MODEL} @ ${H_IP}:${H_PORT})${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано (хостът е настроен; виртуалката — не)"; fi
            press_enter
            ;;

        # ── БОТОВЕ ЗА ПУБЛИКУВАНЕ ──
        90)
            echo ""
            echo -e "${BOLD}${CYAN}  HuaweiReleaseBot — попълни конзолата на Huawei${NC}"
            echo ""
            # 1) ЕДИН браузър, ЕДНО логване: ако вече има отворен браузър (порт 9222) — ПРЕИЗПОЛЗВА се
            #    (без ново отваряне/затваряне/логване). Пуска нов САМО ако няма никакъв. Така избягваме
            #    блокировки от много логвания.
            echo -e "  ${GRAY}Преизползвам вече отворения браузър (ако има). Нов се пуска само ако липсва.${NC}"
            echo ""
            ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/huawei-release-bot-launch.cjs" )
            echo ""
            read -p "  Отвори приложението в браузъра (или остави да е на списъка). После натисни ENTER: " _
            # 2) Избор на приложение (веднъж) — САМО приложенията за публикуване, взети от каталога с
            #    цените (рекламата след „лапата"). Каталогът вече изключва тези, които няма да пускаме,
            #    затова не пълнят списъка тук.
            echo ""
            echo -e "  ${GRAY}Показвам само приложенията за публикуване (от каталога с цените):${NC}"
            declare -a BAPPS=(); bi=1
            CATLIST=$(node -e 'const fs=require("fs");try{const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));for(const a of (j.apps||[]))console.log(a.id)}catch(e){}' "$SCRIPT_DIR/../app-shared/promo-catalog.json" 2>/dev/null)
            if [ -z "$CATLIST" ]; then
                echo -e "  ${YELLOW}Каталогът с цените липсва — показвам всички.${NC}"
                CATLIST=$(for d in "$SCRIPT_DIR/../huawei"/*/; do basename "$d"; done)
            fi
            for ba in $CATLIST; do
                [ -f "$SCRIPT_DIR/../huawei/$ba/publish/PUBLISHING-HUAWEI.md" ] || continue
                BAPPS[$bi]="$ba"; printf "    %2d) %s\n" "$bi" "$ba"; bi=$((bi+1))
            done
            echo ""
            read -p "  Кое приложение? [номер или име]: " BPICK
            BAPP="${BAPPS[$BPICK]}"; [ -z "$BAPP" ] && BAPP="$BPICK"
            if [ -z "$BAPP" ] || [ ! -d "$SCRIPT_DIR/../huawei/$BAPP" ]; then echo "  Няма такова приложение."; press_enter; continue; fi
            # 3) Режим: пълно качване ИЛИ корекция след модерация
            echo ""
            echo -e "  ${BOLD}Какво правим с ${BAPP}?${NC}"
            echo "    1) Качване ИЗЦЯЛО (ново/пълно приложение) — режим ENTER, попълва всички екрани"
            echo "    2) КОРЕКЦИЯ след модерация — избираш секции, bump версия + ребилд + Submit"
            read -p "  Избери [1-2, Enter=2]: " PMODE
            # Правни документи (важат и за двата режима)
            echo ""
            echo -e "  ${BOLD}${CYAN}═══ Проверка на правните документи (Huawei): ${BAPP} ═══${NC}"
            ( cd "$SCRIPT_DIR/.." && node deploy-scripts/check-legal-links.mjs --store huawei "$BAPP" ) || \
                echo -e "  ${RED}${BOLD}⚠ Документите на ${BAPP} имат проблем — НЕ подавай, докато не станат зелени!${NC}"
            if [ "$PMODE" = 1 ]; then
                echo ""
                echo -e "  ${YELLOW}► HuaweiReleaseBot: ${BAPP} (режим ENTER — попълва ВИДИМО, не натиска бутони)${NC}"
                ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/huawei-release-bot.cjs" "$BAPP" --loop )
                press_enter; continue
            fi
            # ── КОРЕКЦИЯ: кои секции да качим наново (APK ВИНАГИ) ──
            echo ""
            echo -e "  ${BOLD}Кои секции да коригираме и качим наново?${NC}  ${GRAY}(APK се качва ВИНАГИ)${NC}"
            echo "    1) Описания (Brief/Full/New features — всички езици)"
            echo "    2) Съдържание/рейтинг (content rating)"
            echo "    3) Държави (Country/Region)"
            echo "    4) Цена (App price)"
            read -p "  Секции — номерата през интервал [Enter=1 описания]: " SECS
            SECS="${SECS:-1}"
            SECLIST=""
            for s in $SECS; do case "$s" in
                1) SECLIST="$SECLIST description";; 2) SECLIST="$SECLIST content";;
                3) SECLIST="$SECLIST countries";; 4) SECLIST="$SECLIST price";; esac; done
            SECLIST="$(echo "$SECLIST" | sed 's/^ *//')"
            ( cd "$SCRIPT_DIR/.." && node -e 'const fs=require("fs");const app=process.argv[1];const secs=process.argv.slice(2);fs.writeFileSync("huawei/"+app+"/publish/moderation-fix-huawei.json",JSON.stringify({_note:"Секции за препубликуване (--fix, от точка 90). APK винаги.",sections:secs,contentRating:""},null,2)+"\n")' "$BAPP" $SECLIST )
            echo -e "  ${GREEN}✓ секции за корекция: ${SECLIST}${NC}"
            # bump версия +1 + ребилд (новото APK носи новата версия)
            echo -e "  ${YELLOW}► Bump версия +1…${NC}"
            ( cd "$SCRIPT_DIR/.." && node deploy-scripts/bump-app-version.mjs "$BAPP" )
            echo -e "  ${YELLOW}► Ребилд ${BAPP} (Huawei, release)…${NC}"
            ( cd "$SCRIPT_DIR/.." && KCY_APPS_ONLY="$BAPP" KCY_STORES=huawei KCY_BUILD_VARIANT=release KCY_KEEP_OTHERS=1 bash deploy-scripts/release-apks.sh "$BAPP" )
            # Submit автоматично?
            echo ""
            read -p "  Да Submit-не ли за модериране след попълване? [y/N]: " DOSUB
            SUBFLAG=""; case "${DOSUB,,}" in y|yes|да|д) SUBFLAG="--submit";; esac
            echo -e "  ${YELLOW}► Бот --fix ${SUBFLAG} — навигира до ${BAPP}, качва секциите + новото APK…${NC}"
            ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/huawei-release-bot.cjs" "$BAPP" --fix $SUBFLAG )
            press_enter
            ;;
        91)
            echo ""
            echo -e "${BOLD}${CYAN}  AppPreparePublishingBot — подготовка за публикуване${NC}"
            echo ""
            declare -a PAPPS=(); pi=1
            for d in "$SCRIPT_DIR/../huawei"/*/; do
                pa=$(basename "$d"); [ -f "$SCRIPT_DIR/../huawei/$pa/capacitor.config.json" ] || continue
                PAPPS[$pi]="$pa"; printf "    %2d) %s\n" "$pi" "$pa"; pi=$((pi+1))
            done
            echo ""
            read -p "  Кое приложение? [номер или име]: " PPICK
            PAPP="${PAPPS[$PPICK]}"; [ -z "$PAPP" ] && PAPP="$PPICK"
            if [ -z "$PAPP" ] || [ ! -d "$SCRIPT_DIR/../huawei/$PAPP" ]; then echo "  Няма такова приложение."; press_enter; continue; fi
            echo ""
            echo -e "  ${GRAY}Какво да подготвя? (изборът е сега; после върви без прекъсване до края)${NC}"
            echo "    1) Всичко (описания + скрийншоти + meta)"
            echo "    2) Само локализирани описания (15 езика)"
            echo "    3) Само локализирани скрийншоти (15 езика)"
            echo "    4) Само скеле на huawei.meta"
            read -p "  Избери [1-4, Enter=1]: " PACT; PACT="${PACT:-1}"
            case "$PACT" in 2) PCMD="listing";; 3) PCMD="screenshots";; 4) PCMD="meta";; *) PCMD="prep";; esac
            echo ""
            echo -e "  ${YELLOW}► AppPreparePublishingBot: ${PCMD} huawei/${PAPP}${NC}"
            echo ""
            ( cd "$SCRIPT_DIR/.." && node private/app-publisher-bot/app-publisher-bot.cjs "$PCMD" "huawei/$PAPP" )
            press_enter
            ;;
        92)
            echo ""
            echo -e "${BOLD}${CYAN}  RuStoreReleaseBot — попълни конзолата на RuStore${NC}"
            echo ""
            # 1) ЕДИН браузър, ЕДНО логване: преизползва отворения (порт 9222); нов само ако липсва.
            echo -e "  ${GRAY}Преизползвам вече отворения браузър (ако има). Нов се пуска само ако липсва.${NC}"
            echo ""
            ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/rustore-release-bot-launch.cjs" )
            echo ""
            read -p "  Влез в RuStore (сесията обикновено помни логина). После натисни ENTER: " _
            # 2) Обхват ВЕДНЪЖ — Само Релийз / Всички / Избрани (както точка 90 и билд/деплой).
            #    После работиш върху този набор, апп по апп: коригирай / коментирай / публикувай.
            R_SCOPE="$(release_scope "RuStore — с кои приложения да работя (избираш веднъж)?")"
            if [ "$R_SCOPE" = "__ALL__" ]; then
                R_LIST="$(for d in "$SCRIPT_DIR/../rustore"/*/; do [ -d "${d}publish" ] && basename "$d"; done | tr '\n' ' ')"
            else
                R_LIST="$R_SCOPE"
            fi
            # само реално съществуващи rustore апове
            R_LIST="$(for a in $R_LIST; do [ -d "$SCRIPT_DIR/../rustore/$a" ] && echo "$a"; done | tr '\n' ' ')"
            if [ -z "${R_LIST// /}" ]; then echo "  Няма приложения в обхвата."; press_enter; continue; fi
            # 3) Цикъл: избери приложение от набора и действие. Наборът остава избран.
            while true; do
                echo ""
                echo -e "  ${BOLD}Приложения в обхвата ($(echo "$R_LIST" | wc -w)):${NC}"
                declare -a RAPPS=(); ri=1
                for ra in $R_LIST; do RAPPS[$ri]="$ra"; printf "    %2d) %s\n" "$ri" "$ra"; ri=$((ri+1)); done
                echo ""
                read -p "  Кое приложение? [номер/име · r=Развитие за целия набор · q=изход]: " RPICK
                case "$RPICK" in
                    q|Q|"") break ;;
                    r|R)
                        F="$(echo "$R_LIST" | awk '{print $1}')"
                        echo -e "  ${BOLD}${CYAN}═══ Развитие (RuStore): $(echo "$R_LIST" | wc -w) бр. ═══${NC}"
                        ( cd "$SCRIPT_DIR/.." && KCY_INSIGHTS_APPS="$R_LIST" node "$SCRIPT_DIR/rustore-release-bot.cjs" "$F" --insights )
                        press_enter; continue ;;
                esac
                RAPP="${RAPPS[$RPICK]}"; [ -z "$RAPP" ] && RAPP="$RPICK"
                if [ ! -d "$SCRIPT_DIR/../rustore/$RAPP" ]; then echo "  Няма такова приложение."; continue; fi
                # Действие с това приложение
                echo ""
                echo -e "  ${BOLD}Какво правим с ${RAPP}?${NC}"
                echo "    1) Пълно качване (нова версия — попълва всички екрани, режим ENTER)"
                echo "    2) Корекция + Submit — bump версия + ребилд + подава (заменя висящата в модерация)"
                echo -e "    3) ${CYAN}Развитие${NC} (само това приложение) — рейтинг/мнения/инсталации/приходи"
                read -p "  Избери [1-3, Enter=1]: " RACT
                RACT="${RACT:-1}"
                if [ "$RACT" != 3 ]; then
                    echo ""
                    echo -e "  ${BOLD}${CYAN}═══ Проверка на правните документи (RuStore): ${RAPP} ═══${NC}"
                    ( cd "$SCRIPT_DIR/.." && node deploy-scripts/check-legal-links.mjs --store rustore "$RAPP" ) || \
                        echo -e "  ${RED}${BOLD}⚠ Документите на ${RAPP} имат проблем — внимавай преди подаване.${NC}"
                fi
                case "$RACT" in
                    1)
                        echo -e "  ${YELLOW}► RuStoreReleaseBot: ${RAPP} (режим ENTER — попълва ВИДИМО, ти натискаш бутоните)${NC}"
                        ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/rustore-release-bot.cjs" "$RAPP" --loop ) ;;
                    2)
                        echo -e "  ${YELLOW}► Bump версия +1…${NC}"
                        ( cd "$SCRIPT_DIR/.." && node deploy-scripts/bump-app-version.mjs "$RAPP" )
                        echo -e "  ${YELLOW}► Ребилд ${RAPP} (RuStore, release)…${NC}"
                        ( cd "$SCRIPT_DIR/.." && KCY_APPS_ONLY="$RAPP" KCY_STORES=rustore KCY_KEEP_OTHERS=1 bash deploy-scripts/release-apks.sh "$RAPP" )
                        echo ""
                        echo -e "  ${GRAY}Отвори в браузъра страницата с версиите на ${RAPP} (apps/<id>/versions), после ENTER.${NC}"
                        read -p "  ENTER когато си на нужната страница: " _
                        read -p "  Да Submit-не ли автоматично за модериране? [Y/n]: " DOSUB
                        SUBFLAG="--auto --submit"; case "${DOSUB,,}" in n|no|не|н) SUBFLAG="--auto" ;; esac
                        echo -e "  ${YELLOW}► RuStore бот ${SUBFLAG} (нова версия заменя висящата)…${NC}"
                        ( cd "$SCRIPT_DIR/.." && node "$SCRIPT_DIR/rustore-release-bot.cjs" "$RAPP" $SUBFLAG ) ;;
                    3)
                        echo -e "  ${BOLD}${CYAN}═══ Развитие (RuStore): ${RAPP} ═══${NC}"
                        ( cd "$SCRIPT_DIR/.." && KCY_INSIGHTS_APPS="$RAPP" node "$SCRIPT_DIR/rustore-release-bot.cjs" "$RAPP" --insights ) ;;
                esac
                press_enter
            done
            press_enter
            ;;
        45|46|47|48|49)
            case "$choice" in
              45) UAPP=hlb;     ULABEL="House-Look-Book" ;;
              46) UAPP=wnb;     ULABEL="WhereNoBiz" ;;
              47) UAPP=portals; ULABEL="Portals" ;;
              48) UAPP=chat;    ULABEL="Chat" ;;
              49) UAPP=eco3;    ULABEL="ECO-3" ;;
            esac
            echo ""
            echo -e "${BOLD}${CYAN}  ОБНОВИ ${ULABEL} (база + админи/модератори от .env + рестарт) — на кой сървър?${NC}"
            echo ""
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/30-update-app.sh ${UAPP}"
                echo ""
                echo -e "  ${YELLOW}Менюто ще се свърже и изпълни на сървъра (.env идва с опция 2):${NC}"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV}${NC}"
                echo -e "    ${CYAN}${REMOTE}${NC}"
                echo ""
                echo "  → Резултат: обновява САМО ${ULABEL} (база + неговите админи/модератори + рестарт)."
                echo ""
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                echo ""
                if [ "$RC" -eq 0 ]; then
                    echo -e "  ${GREEN}✓ Готово (exit 0) — ${ULABEL} обновено на ${PICK_SRV}${NC}"
                else
                    echo -e "  ${RED}✗ Скриптът върна грешка (exit ${RC}) — виж изхода по-горе${NC}"
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        69)
            echo ""
            echo -e "${BOLD}${CYAN}  Token Monitor — за кой токен?${NC}"
            echo "    1) token (KCY-meme-1)"
            echo "    2) brch1 (BeRicH 1)"
            echo "    3) multisig"
            echo "    4) ВСИЧКИ"
            read -p "  Избери [1-4, Enter = ВСИЧКИ]: " TSEL
            case "$TSEL" in
                1) TLIST="token" ;;
                2) TLIST="brch1" ;;
                3) TLIST="multisig" ;;
                ""|4) TLIST="token brch1 multisig" ;;
                *) TLIST="" ;;
            esac
            if [ -n "$TLIST" ] && pick_target; then
                for TKN in $TLIST; do
                    REMOTE="sudo /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh ${TKN}"
                    echo ""
                    echo -e "  ${BOLD}${CYAN}→ ${TKN}${NC}"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} ${REMOTE}${NC}"
                    ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                    RC=$?
                    print_run_summary
                    [ "$RC" -eq 0 ] && echo -e "  ${GREEN}✓ kcy-tokmon-${TKN} настроен${NC}" || echo -e "  ${RED}✗ ${TKN}: грешка (exit ${RC})${NC}"
                done
            elif [ -z "$TLIST" ]; then echo "  Невалиден избор — отказано"
            else echo "  Отказано"; fi
            press_enter
            ;;
        17)
            echo ""
            echo -e "${BOLD}${CYAN}  Тест робот — инсталиране (Playwright + Chromium)${NC}"
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/32-setup-robot.sh"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} ${REMOTE}${NC}"
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                [ "$RC" -eq 0 ] && echo -e "  ${GREEN}✓ Роботът е инсталиран — пусни го от 🤖 Робот в админ менюто${NC}" || echo -e "  ${RED}✗ грешка (exit ${RC})${NC}"
            else echo "  Отказано"; fi
            press_enter
            ;;
        60)
            echo ""
            echo -e "${BOLD}${CYAN}  FILL DATA · Чат — системни потребители${NC}"
            if pick_target; then
                read -p "  Колко потребителя да създам? [Enter = 20]: " NUSERS
                NUSERS="${NUSERS:-20}"
                if printf '%s' "$NUSERS" | grep -qE '^[0-9]+$'; then
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/chat && node scripts/fill-system-users.js ${NUSERS}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                    ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                    RC=$?
                    print_run_summary
                    menu_done "$RC"
                else echo "  Невалиден брой."; fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        61)
            echo ""
            echo -e "${BOLD}${CYAN}  FILL DATA · Чат — авто-отговори на системните${NC}"
            if pick_target; then
                read -p "  Макс. брой отговори този път? [Enter = 500]: " NREP
                NREP="${NREP:-500}"
                if printf '%s' "$NREP" | grep -qE '^[0-9]+$'; then
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/chat && node scripts/fill-system-replies.js ${NREP}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                    ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                    RC=$?
                    print_run_summary
                    menu_done "$RC"
                else echo "  Невалиден брой."; fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        62)
            echo ""
            echo -e "${BOLD}${CYAN}  FILL DATA · Find Best Price — пълнене на базата${NC}"
            echo -e "    ${GRAY}1) Системен пълнеж (БЕЗ Google) — готово демо: всички 12+10 категории,${NC}"
            echo -e "    ${GRAY}   много държави/валути, продукти+услуги+резервни части+ZERO PRICE. Идемпотентен.${NC}"
            echo -e "    ${GRAY}2) Google скрапер — реални цени от мрежата (иска Google ключ, таван 3 заявки/ден)${NC}"
            read -p "  Избери [1=системен / 2=скрапер, Enter=1]: " FBP_MODE
            FBP_MODE="${FBP_MODE:-1}"
            if pick_target; then
                if [ "$FBP_MODE" = "2" ]; then
                    read -p "  Макс Google заявки този път [Enter = всички останали за деня]: " NQ
                    NQ_ARG=""
                    if [ -n "$NQ" ]; then
                        if printf '%s' "$NQ" | grep -qE '^[0-9]+$'; then NQ_ARG=" $NQ"; else echo "  Невалиден брой."; press_enter; fi
                    fi
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/find-best-price && node scripts/fbp-scraper.js${NQ_ARG}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                else
                    read -p "  Брой записи на категория на държава [Enter = 2]: " NPER
                    NPER_ARG=""
                    if [ -n "$NPER" ]; then
                        if printf '%s' "$NPER" | grep -qE '^[0-9]+$'; then NPER_ARG=" $NPER"; else echo "  Невалиден брой."; press_enter; fi
                    fi
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/find-best-price && node scripts/fill-system-fbp.js${NPER_ARG}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                fi
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                menu_done "$RC"
            else echo "  Отказано"; fi
            press_enter
            ;;
        63)
            echo ""
            echo -e "${BOLD}${CYAN}  FILL DATA · WhereNoBiz — липсващи бизнеси${NC}"
            if pick_target; then
                read -p "  Колко поста да добавя? [Enter = 20]: " NWNB
                NWNB="${NWNB:-20}"
                if printf '%s' "$NWNB" | grep -qE '^[0-9]+$'; then
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/WhereNoBiz && node scripts/wnb-filler.js ${NWNB}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                    ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                    RC=$?
                    print_run_summary
                    menu_done "$RC"
                else echo "  Невалиден брой."; fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        64)
            echo ""
            echo -e "${BOLD}${CYAN}  FILL DATA · House-Look-Book — генерирай модели${NC}"
            if pick_target; then
                read -p "  Колко модела да генерирам? [Enter = 20]: " NHLB
                NHLB="${NHLB:-20}"
                if printf '%s' "$NHLB" | grep -qE '^[0-9]+$'; then
                    REMOTE="bash -lc 'cd /var/www/kcy-ecosystem/private/House-Look-Book && node scripts/hlb-filler.js ${NHLB}'"
                    echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} — точка ${CURRENT_OPT} (на машината по-горе)${NC}"
                    ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                    RC=$?
                    print_run_summary
                    menu_done "$RC"
                else echo "  Невалиден брой."; fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        31)
            if [ -f private/portals/database/init.js ]; then
                run_cmd bash -c "cd private/portals && node database/init.js"
            else echo "  private/portals/database/init.js не съществува"; press_enter
            fi
            ;;
        32)
            if [ -f private/eco-3/database/init.js ]; then
                run_cmd bash -c "cd private/eco-3 && node database/init.js"
            else echo "  private/eco-3/database/init.js не съществува"; press_enter
            fi
            ;;
        33)
            if [ -f private/portals/database/portals.db ]; then
                echo ""
                sqlite3 private/portals/database/portals.db ".tables"
                echo ""
                for t in portal_users portal_monthly_payments portal_game_scores portal_service_jobs; do
                    count=$(sqlite3 private/portals/database/portals.db "SELECT COUNT(*) FROM $t" 2>/dev/null || echo "—")
                    printf "  %-30s %s\n" "$t" "$count"
                done
            else echo "  Portal DB не съществува (първо пусни опция 31 — Init Portal база данни)"
            fi
            press_enter
            ;;
        34)
            if [ -f private/chat/scripts/migrate-database.sh ]; then
                run_cmd bash private/chat/scripts/migrate-database.sh
            else echo "  Migration script не съществува"; press_enter
            fi
            ;;

        # ── SMART CONTRACTS ──
        35)
            scope=$(ask_choice "Какво да compile-нем?" "all (KCY + BRCH1)" "KCY token" "BRCH1")
            case "$scope" in
                "all (KCY + BRCH1)") run_cmd npm run compile:all ;;
                "KCY token")         run_cmd npm run compile ;;
                "BRCH1")             run_cmd npm run compile:brch1 ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;
        36)
            read -p "  ${RED}⚠ KCY token MAINNET. Напиши 'DEPLOY': ${NC}" conf
            [ "$conf" = "DEPLOY" ] && run_cmd npm run deploy:token || { echo "  Отказано"; press_enter; }
            ;;
        37)
            read -p "  ${RED}⚠ Multi-Sig MAINNET. Напиши 'DEPLOY': ${NC}" conf
            [ "$conf" = "DEPLOY" ] && run_cmd npm run deploy:multisig || { echo "  Отказано"; press_enter; }
            ;;
        38)
            net=$(ask_choice "Network?" "testnet (BSC Testnet — безплатно)" "mainnet (BSC — платено)")
            case "$net" in
                "testnet (BSC Testnet — безплатно)")
                    run_cmd npm run deploy:brch1:testnet ;;
                "mainnet (BSC — платено)")
                    read -p "  ${RED}⚠ MAINNET. Напиши 'DEPLOY': ${NC}" conf
                    [ "$conf" = "DEPLOY" ] && run_cmd npm run deploy:brch1:mainnet || { echo "  Отказано"; press_enter; }
                    ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;
        39)
            net=$(ask_choice "Network?" "testnet" "mainnet")
            case "$net" in
                testnet) run_cmd npm run verify:brch1:testnet ;;
                mainnet) run_cmd npm run verify:brch1:mainnet ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;

        # ── TESTS ──
        40)
            scope=$(ask_choice "Test suite?" "all" "token" "multisig" "chat" "mobile" "portals (Node)" "portals smoke (bash)")
            case "$scope" in
                all)       run_cmd npm test ;;
                token)     run_cmd npm run test:token ;;
                multisig)  run_cmd npm run test:multisig ;;
                chat)      run_cmd npm run test:chat ;;
                mobile)    run_cmd npm run test:mobile ;;
                "portals (Node)")        run_cmd npm run test:portals ;;
                "portals smoke (bash)")  run_cmd npm run test:portals:smoke ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;

        # ── SERVICES ──
        41)
            mode=$(ask_choice "Mode?" "prod (node)" "dev (nodemon)")
            case "$mode" in
                "prod (node)")     run_cmd npm run start:chat ;;
                "dev (nodemon)")   run_cmd npm run start:chat:dev ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;
        42)
            mode=$(ask_choice "Mode?" "prod (node)" "dev (nodemon)")
            case "$mode" in
                "prod (node)")     run_cmd npm run start:eco3 ;;
                "dev (nodemon)")   run_cmd npm run start:eco3:dev ;;
                *) echo "Отказано"; press_enter ;;
            esac
            ;;
        43) run_cmd npm run start:all ;;

        # ── EXPORT ──
        20)
            # БЕКЪП НА КОДА — избор ОС (автоусет по shell-а): Linux → tar.gz в $HOME; Windows → 2 RAR
            # (проект + видеа) в G:\wrk чрез make-backup.ps1 (изисква WinRAR). И в двата случая БЕЗ билд
            # артефактите (регенерират се от кода и подуваха архива): зависимости, Gradle/Android изход,
            # уеб/десктоп билдове, готови APK/EXE, вграденото dist в APK-а, кешове, логове.
            # АВТОМАТИЧНО: разпознава ОС по обвивката (Git Bash/MINGW/MSYS/Cygwin → Windows RAR;
            # иначе Linux tar.gz) и пуска верния бекъп БЕЗ да пита. Ако все пак искаш да наложиш ръчно:
            # KCY_BACKUP_OS=windows|linux пред командата.
            bos="linux"
            case "$(uname -s 2>/dev/null)" in *MINGW*|*MSYS*|*CYGWIN*) bos="windows" ;; esac
            [ -n "${KCY_BACKUP_OS:-}" ] && bos="$KCY_BACKUP_OS"
            # 1) ПИТА за бекъпа (по подразбиране ДА). Ако „не" → пропуска бекъпа и минава направо към
            #    въпроса за преместване на папката.
            echo ""
            read -p "  Да направя ли БЕКЪП на кода (ОС: $bos)? [Y/n]: " dobk
            if printf '%s' "$dobk" | grep -qiE '^[nн]'; then
                echo "  ↷ Пропускам бекъпа."
            elif [ "$bos" = "windows" ]; then
                # Windows: 2 RAR архива чрез make-backup.ps1 (вика се и от Git Bash — powershell.exe).
                # От Git Bash $PROJECT_ROOT е Unix-път (/g/wrk/…) → powershell -File иска Windows-път
                # (G:\wrk\…) → конвертираме с cygpath (налично в Git Bash; на Linux този клон не се стига).
                PS1FILE="$PROJECT_ROOT/make-backup.ps1"
                if command -v cygpath >/dev/null 2>&1; then PS1FILE="$(cygpath -w "$PS1FILE")"; fi
                echo -e "${YELLOW}► powershell -ExecutionPolicy Bypass -File make-backup.ps1${NC}"; echo ""
                if command -v powershell >/dev/null 2>&1; then powershell -ExecutionPolicy Bypass -File "$PS1FILE";
                elif command -v powershell.exe >/dev/null 2>&1; then powershell.exe -ExecutionPolicy Bypass -File "$PS1FILE";
                else echo "  ✗ powershell не е намерен — пусни ръчно: powershell -ExecutionPolicy Bypass -File make-backup.ps1"; fi
            else
                # Linux/Git Bash: tar.gz без билд артефактите.
                NAME="kcy-backup-$(date +%Y%m%d-%H%M%S).tar.gz"
                echo -e "${YELLOW}► tar -czf \$HOME/${NAME} (без билд артефакти)${NC}"; echo ""
                tar -czf "$HOME/${NAME}" \
                    --exclude='.git' \
                    --exclude='node_modules' \
                    --exclude='.huawei-profile' \
                    --exclude='.rustore-profile' \
                    --exclude='.huawei-profile2' \
                    --exclude='build' \
                    --exclude='.gradle' \
                    --exclude='.cxx' \
                    --exclude='captures' \
                    --exclude='dist' \
                    --exclude='dist-exe' \
                    --exclude='dist-electron' \
                    --exclude='dist-ssr' \
                    --exclude='.vite' \
                    --exclude='apk' \
                    --exclude='*/main/assets/public' \
                    --exclude='artifacts' \
                    --exclude='cache' \
                    --exclude='.cache' \
                    --exclude='*.log' \
                    --exclude='*.apk' \
                    --exclude='*.aab' \
                    --exclude='*.keystore' \
                    -C "$PROJECT_ROOT/.." "$(basename "$PROJECT_ROOT")"
                echo "  ✓ $HOME/${NAME}"
                echo "  (без билд артефакти: android build, dist, dist-exe, apk — регенерират се от кода)"
            fi
            # ── ПО ИЗБОР: преименуване на работната папка на днешна дата СЛЕД бекъпа (пази паметта на
            #    Claude + връща junction-ите). Стартира се ДЕТАЧНАТО с изчакване — довършва се СЛЕД като
            #    затвориш това меню + Claude Code + бот-браузъра. По подразбиране НЕ. Само Windows. ──
            if [ "$bos" = "windows" ] && [ -f "$PROJECT_ROOT/rename-workdir.ps1" ]; then
                echo ""
                read -p "  Да преименувам ли работната папка на днешна дата (пази паметта)? [y/N]: " doren
                if printf '%s' "$doren" | grep -qiE '^[yд]'; then
                    NEWNAME="$(date +%Y-%m-%d)-toks"
                    PARENT_UNIX="$(dirname "$PROJECT_ROOT")"
                    # Скриптът се копира ИЗВЪН папката (иначе PowerShell държи файла и сам я заключва).
                    cp "$PROJECT_ROOT/rename-workdir.ps1" "$PARENT_UNIX/rename-workdir.ps1" 2>/dev/null
                    RENPS_WIN="$(cygpath -w "$PARENT_UNIX/rename-workdir.ps1" 2>/dev/null || echo "$PARENT_UNIX/rename-workdir.ps1")"
                    SRC_WIN="$(cygpath -w "$PROJECT_ROOT" 2>/dev/null || echo "$PROJECT_ROOT")"
                    VBS_UNIX="$PARENT_UNIX/pupikes-rename.vbs"
                    VBS_WIN="$(cygpath -w "$VBS_UNIX" 2>/dev/null || echo "$VBS_UNIX")"
                    # Детачнат ИЗОЛИРАН процес (VBS -> скрит powershell): убива държателите на папката (claude/
                    # conhost/bash по работна директория) ВКЛ. самия Claude, после преименува. Изолиран е ->
                    # оцелява убиването на Claude. Затова НЕ натискаш нищо друго — след ~10-20 сек Claude се
                    # затваря сам и папката е преименувана; после отваряш Claude в новата папка.
                    printf '%s\r\n' \
                      'Set sh = CreateObject("WScript.Shell")' \
                      "cmd = \"powershell -NoProfile -ExecutionPolicy Bypass -File \"\"$RENPS_WIN\"\" -SourceDir \"\"$SRC_WIN\"\" -WaitForUnlock -NewName $NEWNAME -SelfDeleteTask PupikesRenameWorkdir\"" \
                      'sh.Run cmd, 0, False' > "$VBS_UNIX"
                    echo ""
                    echo "  Стартирам преименуването (детачнат процес; сам затваря Claude и преименува)."
                    echo "  СЛЕД ~10-20 сек Claude ще се ЗАТВОРИ САМ и папката ще стане:  $NEWNAME"
                    echo "  После отвори Claude в новата папка (паметта е запазена)."
                    powershell -NoProfile -Command "schtasks /delete /tn PupikesRenameWorkdir /f *> \$null; \$t=(Get-Date).AddMinutes(3).ToString('HH:mm'); schtasks /create /tn PupikesRenameWorkdir /sc once /st \$t /tr ('wscript ' + '$VBS_WIN') /f | Out-Null; schtasks /run /tn PupikesRenameWorkdir | Out-Null" 2>/dev/null \
                      || echo "  (не успях да насроча — виж лога G:\\wrk\\pupikes-rename.log)"
                fi
            fi
            press_enter
            ;;
        21)
            mkdir -p "$HOME/kcy-db-backup"
            for db in private/portals/database/portals.db private/eco-3/database/eco3.db; do
                if [ -f "$db" ]; then
                    OUT="$HOME/kcy-db-backup/$(basename ${db%.db})-$(date +%Y%m%d-%H%M%S).sql"
                    sqlite3 "$db" ".dump" > "$OUT"
                    echo "  ✓ $OUT"
                fi
            done
            press_enter
            ;;
        22)
            if [ -f private/portals/database/portals.db ]; then
                OUT="$HOME/portal-users-$(date +%Y%m%d).csv"
                sqlite3 -header -csv private/portals/database/portals.db \
                    "SELECT id, username, email, created_at FROM portal_users;" > "$OUT"
                echo "  ✓ $OUT"
            else echo "  Portal DB не съществува"
            fi
            press_enter
            ;;
        23)
            if [ -f private/configs/.env ]; then
                OUT="$HOME/kcy-env-backup-$(date +%Y%m%d-%H%M%S).env"
                cp private/configs/.env "$OUT"
                chmod 600 "$OUT"
                echo "  ✓ $OUT"
            else echo "  private/configs/.env не съществува"
            fi
            press_enter
            ;;

        # ── CONFIG / MAINTENANCE ──
        24)
            if [ -f docs/ENV-EXAMPLE.env ]; then echo ""; cat docs/ENV-EXAMPLE.env
            else echo "  docs/ENV-EXAMPLE.env не съществува"
            fi
            press_enter
            ;;
        25)
            if [ ! -f .deploy-targets ]; then
                cp deploy-scripts/.deploy-targets.example .deploy-targets
                echo "  Създадох .deploy-targets от template"
            fi
            ${EDITOR:-nano} .deploy-targets
            ;;
        26)
            mkdir -p private/configs
            if [ ! -f private/configs/.env ] && [ -f docs/ENV-EXAMPLE.env ]; then
                cp docs/ENV-EXAMPLE.env private/configs/.env
                echo "  Създадох .env от template"
            fi
            ${EDITOR:-nano} private/configs/.env
            ;;
        27)
            if [ -f docs/ENV-EXAMPLE.env ]; then
                mkdir -p private/configs
                cp docs/ENV-EXAMPLE.env private/configs/.env
                echo "  ✓ private/configs/.env създаден"
            else echo "  Template не съществува"
            fi
            press_enter
            ;;
        28) run_cmd npm install --legacy-peer-deps ;;
        29)
            read -p "  ${RED}Изтриване на node_modules, artifacts, cache. Сигурен? [y/N]: ${NC}" conf
            if [ "$conf" = "y" ] || [ "$conf" = "Y" ]; then
                rm -rf node_modules artifacts cache 2>/dev/null
                find . -type d -name "node_modules" -prune -exec rm -rf {} + 2>/dev/null
                find . -type d -name "artifacts" -prune -exec rm -rf {} + 2>/dev/null
                find . -type d -name "cache" -prune -exec rm -rf {} + 2>/dev/null
                echo "  ✓ Изтрито"
            else echo "  Отказано"
            fi
            press_enter
            ;;

        # ── REMOTE ──
        9)
            run_cmd ./deploy-scripts/update-sudoers.sh
            ;;
        10)
            echo ""
            echo "  Изпълни на сървъра:"
            echo -e "  ${CYAN}ssh deploy@SERVER${NC}"
            echo -e "  ${CYAN}sudo /var/www/deploy/deploy-scripts/server/06-setup-wizard.sh${NC}"
            press_enter
            ;;
        11)
            action=$(ask_choice "Какво?" "setup" "reset (⚠ изтрива данните)")
            case "$action" in
                setup)
                    echo ""
                    echo "  Изпълни на сървъра:"
                    echo -e "  ${CYAN}ssh deploy@SERVER${NC}"
                    echo -e "  ${CYAN}sudo /var/www/deploy/deploy-scripts/server/07-setup-database.sh${NC}"
                    ;;
                "reset (⚠ изтрива данните)")
                    read -p "  ${RED}⚠ Напиши 'RESET': ${NC}" conf
                    if [ "$conf" = "RESET" ]; then
                        echo ""
                        echo "  Изпълни на сървъра:"
                        echo -e "  ${CYAN}ssh deploy@SERVER${NC}"
                        echo -e "  ${CYAN}sudo /var/www/deploy/deploy-scripts/server/07-setup-database.sh --reset${NC}"
                    else echo "  Отказано"
                    fi
                    ;;
                *) echo "Отказано" ;;
            esac
            press_enter
            ;;
        12)
            echo ""
            echo -e "${BOLD}${CYAN}  Домейн / SSL — nginx + Let's Encrypt (чете private/configs/domains.conf)${NC}"
            if pick_target; then
                REMOTE="sudo /var/www/deploy/deploy-scripts/server/08-setup-domain.sh"
                echo -e "    ${CYAN}ssh -p ${PICK_PORT} ${PICK_USER}@${PICK_SRV} ${REMOTE}${NC}"
                ssh -t -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "$REMOTE"
                RC=$?
                print_run_summary
                [ "$RC" -eq 0 ] && echo -e "  ${GREEN}✓ Домейните/SSL са настроени${NC}" || echo -e "  ${RED}✗ грешка (exit ${RC})${NC}"
                # ── ПРОВЕРКИ НАКРАЯ (както 2/4/5/57): правни документи + сървиси на всички приложения ──
                if command -v node >/dev/null 2>&1; then
                    if [ -f "$SCRIPT_DIR/check-legal-links.mjs" ]; then
                        echo ""; echo -e "${CYAN}  ═══ Правни документи — живи ли са ═══${NC}"
                        ( cd "$SCRIPT_DIR/.." && node deploy-scripts/check-legal-links.mjs ) || echo -e "  ${RED}⚠ правни документи с проблем — виж горе${NC}"
                    fi
                    if [ -f "$SCRIPT_DIR/check-all-app-services.mjs" ]; then
                        echo ""; echo -e "${CYAN}  ═══ Сървиси на приложенията — живи ли са ═══${NC}"
                        ( cd "$SCRIPT_DIR/.." && node deploy-scripts/check-all-app-services.mjs ) || echo -e "  ${RED}⚠ очакван сървис е ДОЛУ — виж горе${NC}"
                    fi
                fi
            else echo "  Отказано"; fi
            press_enter
            ;;
        13)
            echo ""
            echo "  Изпълни на сървъра:"
            echo -e "  ${CYAN}ssh deploy@SERVER 'sudo systemctl status kcy-chat kcy-eco3 kcy-token-guard nginx --no-pager'${NC}"
            press_enter
            ;;
        14)
            echo ""
            echo "  Изпълни на сървъра (Ctrl+C за изход):"
            echo -e "  ${CYAN}ssh deploy@SERVER 'sudo journalctl -u kcy-chat -u kcy-eco3 -u kcy-token-guard -f'${NC}"
            press_enter
            ;;

        # ── FAILOVER ──
        15)
            run_cmd bash "$SCRIPT_DIR/tailscale-on.sh"
            ;;
        16)
            echo ""
            echo -e "${BOLD}${CYAN}  Failover — настройка (VM=primary при включена, VPS=SSL front+backup)${NC}"
            echo -e "  ${YELLOW}⚠ Пипа nginx на ДВЕТЕ машини. Качвам ТЕКУЩИЯ (поправен) скрипт и го пускам.${NC}"
            echo ""
            LSH="$SCRIPT_DIR/server/12-setup-failover.sh"           # локалният (актуален) скрипт
            RPATH="/var/www/deploy/deploy-scripts/server/12-setup-failover.sh"   # whitelist-нат път на сървъра
            VM_LAN="$( . ./.deploy-targets 2>/dev/null; echo "$TARGET_vm_SERVER")"; VM_TS="$VM_LAN"
            if [ ! -f "$LSH" ]; then echo -e "  ${RED}Липсва $LSH${NC}"; press_enter
            else
              read -p "  Да настроя failover СЕГА (VM-prep + VPS)? [y/N]: " conf
              if [ "$conf" = "y" ] || [ "$conf" = "Y" ]; then
                echo ""
                echo -e "  ${CYAN}→ 1/2 VM (${VM_LAN}): качвам скрипта + vm-prep…${NC}"
                if scp -q -i ~/.ssh/id_ed25519 -P 2222 "$LSH" "deploy@${VM_LAN}:${RPATH}" \
                   && ssh -t -i ~/.ssh/id_ed25519 -p 2222 "deploy@${VM_LAN}" "sudo ${RPATH} --vm-prep"; then
                    echo -e "  ${GREEN}✓ VM готов${NC}"
                    echo ""
                    echo -e "  ${CYAN}→ 2/2 живия (${MAIN_DOMAIN}): качвам скрипта + failover…${NC}"
                    if scp -q -P 2222 "$LSH" "deploy@${MAIN_DOMAIN}:${RPATH}" \
                       && ssh -t -p 2222 "deploy@${MAIN_DOMAIN}" "sudo ${RPATH} ${VM_TS}"; then
                        echo -e "  ${GREEN}✓ Failover активен.${NC} Проверка:"
                        echo -e "    ${CYAN}curl -sI https://${MAIN_DOMAIN} | grep -i served-by${NC}   (VM = VM-ката · PROD = живият)"
                    else echo -e "  ${RED}✗ Стъпка 2 (VPS) се провали — виж изхода горе${NC}"; fi
                else echo -e "  ${RED}✗ Стъпка 1 (VM-prep) се провали — VM-ката достъпна ли е на ${VM_LAN}?${NC}"; fi
              else echo "  Отказано. (Връщане: на живия → sudo ${RPATH} --revert)"; fi
              press_enter
            fi
            ;;

        # ── ЛОКАЛНА СРЕДА (мобилна, на тази машина) ──
        56)
            bash "$SCRIPT_DIR/install-mobile-env.sh"
            press_enter
            ;;
        8)
            run_cmd bash "$SCRIPT_DIR/restore-pupikes-app.sh"
            ;;
        113)
            run_cmd bash "$SCRIPT_DIR/upload-group.sh" club
            ;;
        57)
            # ── 1) Java/Android: проверка и (по желание) инсталация тук. 2) Бърз избор: само променените апове. ──
            . "$SCRIPT_DIR/lib/android-env.sh"
            echo ""
            B57="manual"; rs_offer 57
            if ! ensure_android_env; then B57="stop"
            elif [ "$RS_RESUME" = 1 ]; then B57="$M57"
            else
                PEND_RU="$(node "$SCRIPT_DIR/pending-rebuild.mjs" rustore 2>/dev/null)"
                PEND_HW="$(node "$SCRIPT_DIR/pending-rebuild.mjs" huawei 2>/dev/null)"
                if [ -n "$PEND_RU$PEND_HW" ]; then
                    echo ""
                    echo "  Какво да билдна?"
                    echo "    1) Променените след последния билд (подписани, за магазина)"
                    [ -n "$PEND_RU" ] && echo -e "         ${GRAY}RuStore ($(echo $PEND_RU | wc -w)): ${PEND_RU}${NC}"
                    [ -n "$PEND_HW" ] && echo -e "         ${GRAY}Huawei ($(echo $PEND_HW | wc -w)): ${PEND_HW}${NC}"
                    echo "    2) Сам ще избера приложения, вариант и магазин"
                    read -p "  Избери [1-2, Enter=1]: " _b
                    [ "$_b" = "2" ] || B57="pending"
                fi
            fi
            case "$B57" in
            stop) press_enter ;;
            pending)
                [ "$RS_RESUME" = 1 ] || read -p "  Да ги кача ли след това и в pupikes.app? [Y/n]: " _u
                M57="pending"
                rs_begin 57 "променените — RuStore $(echo $PEND_RU | wc -w), Huawei $(echo $PEND_HW | wc -w) · качване: $(case "$_u" in n|N|н|Н) echo не ;; *) echo да ;; esac)" M57 _u PEND_RU PEND_HW
                for _st in rustore huawei; do
                    [ "$_st" = rustore ] && _want="$PEND_RU" || _want="$PEND_HW"
                    [ -n "$_want" ] || continue
                    _new=0
                    if rs_done "build:$_st" "$_st" app-shared/auto-update; then echo -e "  ${GREEN}✓ ${_st}: вече е билднат при предишното пускане${NC}"
                    else
                        _new=1; rs_at "билд за ${_st}"
                        KCY_NO_LEGAL_SYNC=1 KCY_NO_PAUSE=1 KCY_APPS_ONLY="$_want" KCY_STORES="$_st" KCY_BUILD_VARIANT=release bash "$SCRIPT_DIR/release-apks.sh" \
                            && rs_mark "build:$_st" || rs_fail "build:$_st"
                    fi
                    # Билднати = тези, които вече не са в списъка на чакащите.
                    _left=" $(node "$SCRIPT_DIR/pending-rebuild.mjs" "$_st" 2>/dev/null || echo "$_want") "; _ok=""; _bad=""
                    for _n in $_want; do case "$_left" in *" $_n "*) _bad="$_bad $_n" ;; *) _ok="$_ok $_n" ;; esac; done
                    echo ""
                    [ -n "$_ok" ]  && echo -e "  ${GREEN}✓ ${_st}: билднати $(echo $_ok | wc -w) → apk/${_st}/release/${NC}"
                    [ -n "$_bad" ] && echo -e "  ${RED}✗ ${_st}: не се билднаха:${_bad}${NC}"
                    case "$_u" in n|N|н|Н) continue ;; esac
                    [ -n "$_ok" ] || continue
                    if [ "$_new" = 0 ] && rs_done "upload:$_st"; then echo -e "  ${GREEN}✓ ${_st}: вече е качен при предишното пускане${NC}"; continue; fi
                    rs_at "качване за ${_st}"
                    KCY_NO_PAUSE=1 KCY_APPS_ONLY="${_ok# }" KCY_STORES="$_st" bash "$SCRIPT_DIR/sync-apps.sh" prodts \
                        && rs_mark "upload:$_st" || rs_fail "upload:$_st"
                done
                rs_end
                press_enter ;;
            *)
            # ── Въпроси В НАЧАЛОТО: (1) дали/кои да кача след билда, (2) къде. После билд, после качване. ──
            if [ "$RS_RESUME" != 1 ]; then
            echo ""
            echo "  Да кача ли аповете на сървъра?"
            echo "    1) Да — ВСИЧКИ апове (цялата папка apk/)"
            echo "    2) Да — само приложенията за Релийз (видимите на pupikes.app)"
            echo "    3) Да — само ИЗБРАНИ апове (ще въведа имената)"
            echo "    4) Не качвай"
            read -p "  Избери [1-4, Enter=4]: " UPMODE
            UP_DO=0; UP_APPS=""
            case "$UPMODE" in
                1) UP_DO=1 ;;
                2) UP_DO=1; UP_APPS="$(node "$SCRIPT_DIR/release-apps.mjs" 2>/dev/null | tr '\n' ' ')"
                   [ -z "${UP_APPS// /}" ] && { echo "  Не намерих релийз списъка — качвам ВСИЧКИ."; UP_APPS=""; } ;;
                3) UP_DO=1
                   read -p "  Имена на апове (интервал между тях, напр. fps-hunter market-pulse): " UP_APPS
                   [ -z "$UP_APPS" ] && { echo "  Няма избрани — няма да качвам."; UP_DO=0; } ;;
                *) UP_DO=0 ;;
            esac
            UP_TARGETS=""
            if [ "$UP_DO" = 1 ]; then
                echo ""
                echo "  Къде да ги кача?  (production ВИНАГИ през Tailscale — стабилно, без публичния fail2ban;"
                echo "   пада на публичния път само ако Tailscale е спрян)"
                echo "    1) само production (Tailscale) — препоръчано"
                echo "    2) production (Tailscale) + виртуалната машина"
                echo "    3) само виртуалната машина"
                read -p "  Избери [1-3, Enter=1]: " UPT
                case "$UPT" in
                    2) UP_TARGETS="prodts vm" ;;
                    3) UP_TARGETS="vm" ;;
                    *) UP_TARGETS="prodts" ;;
                esac
            fi
            # Билд — обхват (кои приложения) + вариант (дебъг/релийз/двете)
            BUILD_SCOPE="$(release_scope "Какво да билдвам?")"
            echo ""
            echo "  Кой вариант да билдна?"
            echo "    1) Само Дебъг (бързо — за тест на телефон)"
            echo "    2) Само Релийз (подписан, за магазина) — ПО-БЪРЗО (без дебъг)"
            echo "    3) Дебъг + Релийз (и двете)"
            read -p "  Избери [1-3, Enter=1]: " VARMODE
            echo ""
            echo "  За кои магазини да се билдва?"
            echo "    1) Само Huawei  [по подразбиране]"
            echo "    2) Само RuStore"
            echo "    3) Двата (Huawei + RuStore)"
            read -p "  Избери [1-3, Enter=1 Huawei]: " STOREMODE
            case "$STOREMODE" in
                2) export KCY_STORES="rustore" ;;
                3) export KCY_STORES="rustore huawei" ;;
                *) export KCY_STORES="huawei" ;;
            esac
            fi   # ← край на въпросите (при продължаване отговорите идват от предишното пускане)
            export KCY_STORES; M57="manual"
            rs_begin 57 "$([ "$BUILD_SCOPE" = "__ALL__" ] && echo "всички приложения" || echo "$(echo $BUILD_SCOPE | wc -w) приложения") · ${KCY_STORES} · $(case "$VARMODE" in 2) echo релийз ;; 3) echo "дебъг + релийз" ;; *) echo дебъг ;; esac) · качване: ${UP_TARGETS:-не}" M57 UP_DO UP_APPS UP_TARGETS BUILD_SCOPE VARMODE KCY_STORES
            rs_at "билд за ${KCY_STORES}"
            UP_STORES="$KCY_STORES"   # пази избора за качването (KCY_STORES се unset-ва след билда)
            [ "$BUILD_SCOPE" != "__ALL__" ] && export KCY_APPS_ONLY="$BUILD_SCOPE"
            case "$VARMODE" in
                2) export KCY_BUILD_VARIANT=release; bash "$SCRIPT_DIR/release-apks.sh" && rs_mark build || rs_fail build ;;
                3) export KCY_BUILD_VARIANT=both;    bash "$SCRIPT_DIR/release-apks.sh" && rs_mark build || rs_fail build ;;
                *) if [ "$BUILD_SCOPE" = "__ALL__" ]; then bash "$SCRIPT_DIR/build-mobile-apps.sh" all
                   else bash "$SCRIPT_DIR/build-mobile-apps.sh"; fi ;;
            esac
            unset KCY_APPS_ONLY KCY_BUILD_VARIANT KCY_STORES
            # Покритие: пълният списък апове спрямо построените release APK-та (кои ЛИПСВАТ).
            echo ""
            node "$SCRIPT_DIR/apk-coverage.mjs" --summary 2>/dev/null || true
            # Качване според отговорите от началото
            if [ "$UP_DO" = 1 ]; then
                echo ""
                echo -e "  ${CYAN}→ Качване на сървъра (${UP_TARGETS}${UP_APPS:+ · само: $UP_APPS})...${NC}"
                rs_at "качване: ${UP_TARGETS}"
                KCY_NO_PAUSE=1 KCY_APPS_ONLY="$UP_APPS" KCY_STORES="${UP_STORES:-rustore huawei}" bash "$SCRIPT_DIR/sync-apps.sh" $UP_TARGETS \
                    && rs_mark upload || rs_fail upload
            fi
            rs_end
            press_enter ;;
            esac
            ;;
        7)
            # ── Компилирай ВСИЧКИ приложения локално (чрез споделения build-all-clients.sh). БЕЗ деплой. ──
            echo ""
            rs_offer 7
            if [ "$RS_RESUME" != 1 ]; then
            echo -e "${BOLD}${CYAN}  Създай инсталаторите (.apk и .exe; нищо не се качва) — на кои приложения?${NC}"
            echo -e "    1) Всичко — магазинни APK + SendTo + Desk + Дом (.exe + APK) + програмите на Manager  [по подразбиране]"
            echo -e "    2) Само магазинните апове (rustore/huawei)"
            echo -e "    3) Само частните (SendTo · Desk · Дом · трите на клуба · Manager · Install-n-Learn · Organizer · Authenticator · Chat · AI · Tools)"
            echo -e "    4) Само .exe-тата — всички програми за компютър (Manager и деветте, които инсталира + Tools + Дом-Център)"
            echo -e "    5) Само APK-тата (магазинни + частни + Manager за телефон)"
            read -p "  Избери [1-5, Enter=1]: " CMODE
            case "${CMODE:-1}" in
                2) BAC="store" ;;
                3) BAC="private" ;;
                4) BAC="exe" ;;
                5) BAC="apk" ;;
                *) BAC="all" ;;
            esac
            # Вариант за магазинните (само ако ще ги билдваме)
            CVAR="debug"
            if [ "$BAC" = "all" ] || [ "$BAC" = "store" ] || [ "$BAC" = "apk" ]; then
                echo ""
                echo -e "${BOLD}${CYAN}  Магазинни апове — кой вариант?${NC}"
                echo -e "    1) Само Дебъг (бързо, за тест)  [по подразбиране]"
                echo -e "    2) Само Релийз (подписан, за магазина)"
                echo -e "    3) Дебъг + Релийз"
                read -p "  Избери [1-3, Enter=1]: " SVAR
                case "$SVAR" in 2) CVAR="release" ;; 3) CVAR="both" ;; *) CVAR="debug" ;; esac
            fi
            # Домейн за Дом (само ако частните влизат)
            PDDOM="${PUPIKES_DOM_DOMAIN:-take.offbitch.com}"
            if [ "$BAC" != "store" ]; then
                read -p "  Домейн на Pupikes Дом сървъра (server.url) [Enter=$PDDOM]: " PDIN
                [ -n "$PDIN" ] && PDDOM="$PDIN"
            fi
            KCY_REBUILD=0
            echo ""
            echo -e "${BOLD}${CYAN}  На кои да създам инсталатор?${NC}"
            echo -e "    1) Само тези с промяна — другите остават както са  [по подразбиране]"
            echo -e "    2) Всички наново"
            read -p "  Избери [1-2, Enter=1]: " RBLD
            [ "$RBLD" = 2 ] && KCY_REBUILD=1
            fi
            rs_begin 7 "обхват: ${BAC} · вариант: ${CVAR}$([ "${KCY_REBUILD:-0}" = 1 ] && echo ' · всички наново')" BAC CVAR PDDOM KCY_REBUILD
            KCY_REBUILD="${KCY_REBUILD:-0}" BAC_SCOPE="$BAC" KCY_BUILD_VARIANT="$CVAR" PUPIKES_DOM_DOMAIN="$PDDOM" bash "$SCRIPT_DIR/build-all-clients.sh"
            rs_end
            echo -e "  ${GRAY}Качване/деплой: магазин=т.57 · SendTo=т.87 · Desk=т.115 · Дом=т.95 · пълна инсталация=т.2.${NC}"
            press_enter
            ;;
        99)
            # ── Пренос-бот: прехвърли средата на нов компютър + локален ИИ (private/migrate-bot) ──
            MB="$PROJECT_ROOT/private/migrate-bot"
            if ! command -v node >/dev/null 2>&1; then echo -e "  ${RED}Липсва Node — нужен е за пренос-бота.${NC}"; press_enter
            else
                echo ""
                echo -e "${BOLD}${CYAN}  Пренос-бот — какво да направя?${NC}"
                echo -e "    1) croc пренос към нов компютър (печата runbook; с реално изпращане)"
                echo -e "    2) Офлайн пакет (USB) — без мрежа"
                echo -e "    3) Само план (probe на ТАЗИ машина — проба)"
                echo -e "    4) Самотест (десетки цикли, без реален пренос)"
                read -p "  Избери [1-4, Enter=3]: " MBO; MBO="${MBO:-3}"
                echo ""
                case "$MBO" in
                    1)
                        echo -e "  ${GRAY}По избор: донеси probe.json от целта за по-точен план (иначе целта дорешава сама).${NC}"
                        read -p "  Път до probe.json от целта [Enter = без]: " MBP
                        read -p "  Да пренеса ли и тайните (.env/ключове)? само ако целта е ТВОЯ [y/N]: " MBS
                        ARGS="--go"; [ -n "$MBP" ] && [ -f "$MBP" ] && ARGS="$ARGS --target-probe \"$MBP\""
                        [[ "$MBS" =~ ^[Yy] ]] && ARGS="$ARGS --with-secrets"
                        read -p "  РЕАЛНО изпращане през croc? (иначе dry-run) [y/N]: " MBG
                        [[ "$MBG" =~ ^[Yy] ]] || ARGS="${ARGS/--go/}"
                        ( cd "$MB" && eval node migrate.mjs $ARGS )
                        ;;
                    2) read -p "  Папка за пакета [Enter = текущата]: " MBD; ( cd "$MB" && node migrate.mjs --bundle ${MBD:+--out "$MBD"} ) ;;
                    3) ( cd "$MB" && bash probe.sh | node plan.mjs ) ;;
                    4) ( cd "$MB" && node selftest.mjs --cycles 25 ) ;;
                    *) echo "  Отказано" ;;
                esac
                press_enter
            fi
            ;;
        58)
            bash "$SCRIPT_DIR/test-mobile-apps.sh" rustore
            echo ""
            bash "$SCRIPT_DIR/test-mobile-play.sh" rustore
            press_enter
            ;;
        59)
            bash "$SCRIPT_DIR/test-mobile-apps.sh" huawei
            echo ""
            bash "$SCRIPT_DIR/test-mobile-play.sh" huawei
            press_enter
            ;;

        # ── DANGEROUS ──
        18)
            echo ""
            echo -e "  ${RED}⚠ Тази операция изключва парола за SSH login.${NC}"
            echo -e "  ${RED}   Препоръчвам САМО за сървъри с recovery console (DigitalOcean).${NC}"
            echo ""
            echo "  Изпълни на сървъра:"
            echo -e "  ${CYAN}ssh deploy@SERVER${NC}"
            echo -e "  ${CYAN}sudo /var/www/deploy/deploy-scripts/server/10-disable-ssh-password.sh${NC}"
            echo ""
            echo "  Скриптът има double-confirm защита (yes → no)."
            press_enter
            ;;
        19)
            echo ""
            echo -e "  ${RED}⚠ Тази операция променя sudo правата на kcy-admin.${NC}"
            echo -e "  ${RED}   Влияе на root достъпа към сървъра.${NC}"
            echo ""
            echo "  Изпълни на сървъра:"
            echo -e "  ${CYAN}ssh deploy@SERVER${NC}"
            echo -e "  ${CYAN}sudo /var/www/deploy/deploy-scripts/server/13-kcy-admin-sudo-toggle.sh${NC}"
            echo ""
            echo "  Скриптът има double-confirm защита (yes → no)."
            press_enter
            ;;

        # ── INFO ──
        30)
            clear
            echo -e "${BOLD}${CYAN}── Status & Info ──${NC}"
            echo ""
            VERFILE=$(ls *.version 2>/dev/null | head -1); [ -n "$VERFILE" ] && echo -e "  ${BOLD}Version:${NC}     $(cat "$VERFILE")"
            command -v node >/dev/null && echo -e "  ${BOLD}Node.js:${NC}     $(node -v)"
            command -v npm  >/dev/null && echo -e "  ${BOLD}NPM:${NC}         $(npm -v)"
            echo -e "  ${BOLD}OS:${NC}          $(uname -s) $(uname -r)"
            echo ""
            echo -e "  ${BOLD}Deploy targets:${NC}"
            if [ -f .deploy-targets ]; then
                grep -E "^TARGET_.*_SERVER" .deploy-targets | sed 's/^/    /'
            else
                echo "    (defaults — prod=${MAIN_DOMAIN}:2222, vm=192.168.1.27:2222)"
            fi
            echo ""
            echo -e "  ${BOLD}Local databases:${NC}"
            for db in "Portal:private/portals/database/portals.db" \
                      "ECO-3:private/eco-3/database/eco3.db" \
                      "Chat:private/chat/database/chat.db"; do
                name="${db%%:*}"; path="${db#*:}"
                if [ -f "$path" ]; then
                    size=$(du -h "$path" | cut -f1)
                    echo -e "    ${name}: ${GREEN}✓${NC} $path ($size)"
                else
                    echo -e "    ${name}: ${YELLOW}—${NC} (не съществува)"
                fi
            done
            echo ""
            echo -e "  ${BOLD}node_modules:${NC}"
            if [ -d node_modules ]; then
                echo -e "    ${GREEN}✓${NC} ($(du -sh node_modules | cut -f1))"
            else
                echo -e "    ${YELLOW}—${NC} пусни опция 28 (npm install ЛОКАЛНО)"
            fi
            press_enter
            ;;

        # ── КЛУБ — администриране (110-120) ──
        110)
            echo ""; cd "$PROJECT_ROOT"
            CLX="Pupikes-Club-Manager-admin-Setup.exe"; CLV="$(sed -n 's/^  "version": "\(.*\)".*/\1/p' private/pupikes-lock/package.json | tr -d '\r')"
            clv_file() { ( cd private/pupikes-lock/release && powershell.exe -NoProfile -Command "(Get-Item '.\\$CLX').VersionInfo.ProductVersion" ) | tr -d '\r '; }
            clv_now()  { powershell.exe -NoProfile -Command "(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -EA SilentlyContinue | Where-Object { \$_.DisplayName -like 'Pupikes-Club-Manager-admin*' } | Select-Object -First 1).DisplayVersion" | tr -d '\r '; }
            if [ ! -f "private/pupikes-lock/release/$CLX" ]; then echo -e "  ${RED}✗ Няма готов инсталатор. Пусни първо 111.${NC}"; false
            else
                CLF="$(clv_file)"; CLI="$(clv_now)"; CLOK=y
                echo -e "  Инсталатор: ${BOLD}${CLF:-?}${NC}   ·   инсталирана сега: ${BOLD}${CLI:-няма}${NC}"
                if [ "${CLF%.0}" != "$CLV" ] && [ "$CLF" != "$CLV" ]; then
                    echo -e "  ${YELLOW}! Кодът е ${CLV}, а инсталаторът е ${CLF:-?}. По-добре пусни първо 111.${NC}"
                    read -r -p "  Да инсталирам ли все пак този? (y = да): " CLOK
                fi
                case "$CLOK" in
                    y|Y|д|Д|да|Да)
                        echo "  Отварям инсталатора… Ако -admin работи, той ще я затвори."
                        ( cd private/pupikes-lock/release && powershell.exe -NoProfile -Command "try { \$p = Start-Process -FilePath '.\\$CLX' -PassThru -EA Stop; \$null = \$p.Handle; \$p.WaitForExit(); exit \$p.ExitCode } catch { Write-Host \$_.Exception.Message; exit 1 }" ); CLRC=$?; CLI="$(clv_now)"
                        if [ "$CLRC" -eq 0 ] && [ "$CLI" = "$CLF" ]; then echo -e "  ${GREEN}✓ Инсталирана е ${CLI}.${NC}"
                        else echo -e "  ${RED}✗ Не е инсталирана ${CLF} (сега: ${CLI:-няма}, код ${CLRC}).${NC}"; false; fi ;;
                    *) echo "  Отказано." ;;
                esac
            fi
            ;;

        111)
            cd "$PROJECT_ROOT"
            BAC_SCOPE=apps BAC_APPS="club install-n-learn manager" bash "$SCRIPT_DIR/build-all-clients.sh"
            echo -e "  ${GRAY}-admin се инсталира със 110; -office, -home, Install-n-Learn и Manager се качват на сайта със 113.${NC}"
            ;;

        114)
            cd "$PROJECT_ROOT"
            echo ""; echo -e "${BOLD}${CYAN}  DEPLOY relay (сървърна част) — на кой сървър?${NC}"; echo ""
            if pick_target; then
                STG="/var/www/deploy"; TARN="kcy-lock-relay-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"; TAR="${HOME}/${TARN}"
                echo -e "  ${YELLOW}[1/3] Качвам private/pupikes-lock + private/pupikes-authsync + скриптовете в staging...${NC}"
                tar -czf "$TAR" --exclude='node_modules' --exclude='.git' --exclude='release' --exclude='private/pupikes-authsync/data' \
                    deploy-scripts/server/03-kcy-admin-sudo.sh \
                    deploy-scripts/server/36-setup-pupikes-lock-relay.sh \
                    deploy-scripts/server/37-setup-pupikes-authsync.sh \
                    private/pupikes-lock private/pupikes-authsync 2>/dev/null
                ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "mkdir -p ${STG}" 2>/dev/null
                if scp -o ConnectTimeout=90 -P "$PICK_PORT" -q "$TAR" "${PICK_USER}@${PICK_SRV}:${STG}/${TARN}"; then
                    rm -f "$TAR"
                    # Паролата на оператора: само нейният ред от общия private/configs/.env (през stdin) → 36 я вписва в .env на сървъра.
                    if grep -q '^PUPIKES_LOCK_OPERATOR_PASSWORD=.' private/configs/.env 2>/dev/null; then
                        grep '^PUPIKES_LOCK_OPERATOR_PASSWORD=.' private/configs/.env | tail -1 | tr -d '\r' \
                            | ssh -o ConnectTimeout=90 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "umask 077; cat > ${STG}/.lock-operator" \
                            && echo -e "  ${GREEN}✓ паролата на оператора: от private/configs/.env${NC}" \
                            || echo -e "  ${RED}✗ паролата на оператора не се предаде — пусни точката пак${NC}"
                    else echo -e "  ${YELLOW}! няма PUPIKES_LOCK_OPERATOR_PASSWORD в private/configs/.env — остава тази от .env на сървъра${NC}"; fi
                    echo -e "  ${YELLOW}[2/3] sudoers (03) + [3/3] вдигам relay-а (36) и синхронизирането (37)...${NC}"; echo ""
                    ssh -t -o ConnectTimeout=180 -p "$PICK_PORT" "${PICK_USER}@${PICK_SRV}" "
                        set -e
                        cd ${STG}
                        tar -xzf '${TARN}'; rm -f '${TARN}'
                        find deploy-scripts/server -name '36-*.sh' -o -name '37-*.sh' -o -name '03-*.sh' 2>/dev/null | xargs -r sed -i 's/\r\$//' 2>/dev/null || true
                        chmod +x deploy-scripts/server/03-kcy-admin-sudo.sh deploy-scripts/server/36-setup-pupikes-lock-relay.sh deploy-scripts/server/37-setup-pupikes-authsync.sh 2>/dev/null || true
                        sudo ${STG}/deploy-scripts/server/03-kcy-admin-sudo.sh >/dev/null
                        sudo ${STG}/deploy-scripts/server/36-setup-pupikes-lock-relay.sh
                        sudo ${STG}/deploy-scripts/server/37-setup-pupikes-authsync.sh
                    "
                    RC=$?
                else rm -f "$TAR"; echo -e "  ${RED}✗ Качването (scp) не успя${NC}"; RC=1; fi
                print_run_summary
                echo ""
                if [ "${RC:-1}" -eq 0 ]; then echo -e "  ${GREEN}✓ готово на ${PICK_SRV} — клубът: wss://<домейн>/lock/ · синхронизиране: wss://pupikes.app/authsync/${NC}"; else echo -e "  ${RED}✗ грешка (exit ${RC})${NC}"; fi
            else echo "  Отказано"; fi
            ;;

        116)
            ( cd "$PROJECT_ROOT" && KCY_NO_PAUSE=1 cmd.exe //c '.\PAROLI-KLUB.cmd' )
            ;;

        117)
            echo ""; read -r -p "  Езици, напр. ru ky en [Enter = всички]: " TRL
            case "$TRL" in
                *[!A-Za-z\ -]*) echo -e "  ${RED}✗ Пиши само кодове на езици с интервал.${NC}"; false ;;
                *) ( cd "$PROJECT_ROOT" && KCY_NO_PAUSE=1 cmd.exe //c ".\\PREVEDI-UROCITE.cmd $TRL" ) ;;
            esac
            ;;

        118)
            ( cd "$PROJECT_ROOT" && bash private/pupikes-lock/docs/contracts/make-contracts.sh )
            ;;

        119)
            cd "$PROJECT_ROOT"
            ( cd private/pupikes-lock; [ -d node_modules ] || npm install >/dev/null 2>&1; npm test )
            ;;

        112)
            cd "$PROJECT_ROOT"
            # Провизиране на сървърния ИИ (операторската машина с видеокарта). Скриптът е в git.
            echo ""; read -p "  Папка за нецензурираните модели [Enter = E:\\uncensored]: " AIDIR
            echo -e "  ${YELLOW}Настройвам сървърния ИИ (Ollama + нецензуриран модел)...${NC}"
            ( cd private/pupikes-lock/server-ai && cmd.exe //c ".\\setup.cmd ${AIDIR}" )
            ;;

        100)
            # ── ИИ без ограничения на този компютър (същото ядро като програмата Pupikes-AI) ──
            echo ""
            if command -v node >/dev/null 2>&1; then node "$PROJECT_ROOT/desktop/pupikes-apps/ai/cli.cjs"
            else echo -e "  ${RED}✗ Липсва Node.${NC}"; false; fi
            ;;

        101)
            # ── Заключване на паролите: същият файл като за двоен клик; после по желание само заключеното копие в git ──
            echo ""
            if ! ( cd "$PROJECT_ROOT" && KCY_NO_PAUSE=1 cmd.exe //c '.\ZAKLUCHI-PAROLITE.cmd' ); then
                echo -e "  ${RED}✗ Паролите не са заключени. Старото копие в git не е пипано.${NC}"; false
            else
                echo ""
                read -r -p "  Да кача ли заключеното копие в git? (y = да): " VOK
                case "$VOK" in
                    y|Y|yes|д|Д|да|Да|ДА)
                        (
                            cd "$PROJECT_ROOT" || exit 1
                            VP=(private/configs/env.vault private/configs/vaults)
                            [ "$(git branch --show-current)" = "main" ] || { echo "  ✗ Проектът не е в клон main — не качвам."; exit 1; }
                            git add -A -- "${VP[@]}" || exit 1
                            if git diff --cached --quiet -- "${VP[@]}"; then echo "  Няма ново за записване."
                            else git commit -q -m "Encrypted password copy refreshed" -- "${VP[@]}" || exit 1; fi
                            git push origin main
                        ) && echo -e "  ${GREEN}✓ Заключеното копие е в git.${NC}" \
                          || { echo -e "  ${RED}✗ Не се качи в git. Заключеното копие е готово на този компютър.${NC}"; false; } ;;
                    *) echo "  Не е качено. Заключеното копие е само на този компютър." ;;
                esac
            fi
            ;;

        102)
            # ── Отключване на всичко от точка 101 ──
            echo ""
            if command -v node >/dev/null 2>&1; then node "$PROJECT_ROOT/deploy-scripts/folder-vault.mjs" unlock-all
            else echo -e "  ${RED}✗ Липсва Node.${NC}"; false; fi
            ;;

        q|Q) trap - EXIT; echo "Чао!"; exit 0 ;;
        *) echo "Невалиден избор."; sleep 1 ;;
    esac
}

# Ясен лилав банер — маркира откъде започва да се изпълнява избраният скрипт.
print_start_banner() {
    local opt="$1"
    local PURPLE=$'\033[1;35m'
    local RULE="════════════════════════════════════════════════════════════════════════════════"
    echo ""
    echo -e "${PURPLE}${RULE}${NC}"
    echo -e "${PURPLE}${BOLD}  ►  СТАРТИРА ТОЧКА ${opt} — $(menu_title "$opt")${NC}"
    echo -e "${PURPLE}${RULE}${NC}"
    echo ""
    # Изнасяме точката и заглавието ѝ към ДЕТСКИТЕ скриптове (02/04/sync…): техните
    # завършващи надписи (lib/banner.sh) изписват ТОЧКАТА от менюто и сървъра,
    # НИКОГА името на скрипта-файл или услуга.
    export KCY_MENU_OPT="${opt// /}"
    export KCY_MENU_TITLE="$(menu_title "$opt")"
}

# Завършващ банер за ВСЯКА точка от менюто (вика се централно след run_choice). Казва коя
# ТОЧКА (номер + какво прави) приключи и на КОЯ МАШИНА — никога име на скрипт-файл. Машината е
# избраният сървър (ако точката е ремоут) или „тази машина (локално)" (билд/локални точки).
print_end_banner() {
    local opt="$1"
    local TEAL=$'\033[1;36m'
    local RULE="════════════════════════════════════════════════════════════════════════════════"
    local where
    if [ -n "$PICK_SRV" ]; then where="${PICK_SRV}  (${PICK_USER}@${PICK_SRV}:${PICK_PORT})"; else where="тази машина (локалните точки) — за деплой целевият сървър е на реда ► по-горе"; fi
    echo ""
    echo -e "${TEAL}${RULE}${NC}"
    echo -e "${TEAL}${BOLD}  ■  ПРИКЛЮЧИ ТОЧКА ${opt} — $(menu_title "$opt")${NC}"
    echo -e "${TEAL}     Машина: ${BOLD}${where}${NC}"
    echo -e "${TEAL}     Завършено: ${BOLD}$(date '+%d.%m.%Y %H:%M:%S')${NC}"
    echo -e "${TEAL}${RULE}${NC}"
    echo ""
}

# === MAIN LOOP ===
while true; do
    show_menu
    read -p "Избери [1-119, q · напиши /дума за търсене]: " choice
    # Търсачка в менюто: „/дума" филтрира опциите (по номер/заглавие/описание).
    case "$choice" in
        /*) search_menu "${choice#/}"; press_enter; continue ;;
    esac
    # банер само за реалните опции (не за изход/празен ред)
    case "$choice" in
        ''|q|Q|quit|exit|изход) : ;;
        *) print_start_banner "$choice" ;;
    esac
    # slog_run обгръща run_choice: логва цялото изпълнение + сумира грешките + лилав банер.
    # (ако логърът липсва — пада към директния run_choice). Логва ВСЯКО пускане, вкл. „q" (изход).
    if type slog_run >/dev/null 2>&1; then slog_run "$choice"; else run_choice "$choice"; fi
    # завършващ банер за ВСЯКА реална точка: коя точка + на коя машина (никога име на скрипт)
    # + ЕДНА пауза СЛЕД банерите (точките вече не паузират сами) — за да се види лилавото обобщение.
    case "$choice" in
        ''|q|Q|quit|exit|изход) : ;;
        *) print_end_banner "$choice"; press_enter ;;
    esac
done
