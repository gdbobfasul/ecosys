#!/bin/bash
# Version: 1.0204
##############################################################################
# KCY Ecosystem - Deploy Script (Client-side)
#
# Архивира проекта → качва 1 файл → разархивира на сървъра.
# Логва всичко в deploy.log.
#
# Usage: ./deploy-scripts/04-deploy.sh [server] [user] [port]
#
# Файлът живее в deploy-scripts/04-deploy.sh — автоматично cd-ва към root-а
# на проекта, така че работи както от root, така и от deploy-scripts/.
##############################################################################

# НЕ ползваме set -e — искаме прозорецът да остане отворен при грешка
# Всяка команда проверяваме ръчно

# Прозорецът ВИНАГИ остава отворен
trap '[ "${DEPLOY_NO_PAUSE:-0}" = "1" ] || { echo ""; echo "Натисни Enter за затваряне..."; read DUMMY; }' EXIT

# Cd към root-а на проекта (parent на deploy-scripts/)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

# Пълен списък на ВСИЧКИ приложения за админ-страницата (admin-status.html детектва всички,
# не само каталога на pupikes.app). Регенерира се при всеки деплой → public/shared/all-apps.json.
command -v node >/dev/null 2>&1 && [ -f deploy-scripts/gen-all-apps.mjs ] && node deploy-scripts/gen-all-apps.mjs >/dev/null 2>&1 || true

# Подготви задължителните документи (ГЕНЕРИРАЙ + СЪБЕРИ в public/privacy) — ЕДНО място, викано от
# 2/4/5/57. Пътуват в деплоя, а 05 (root) ги слага в /var/www/html/privacy (виж prepare-legal-docs.sh).
[ -f deploy-scripts/prepare-legal-docs.sh ] && bash deploy-scripts/prepare-legal-docs.sh || true

# ═══ ДОМЕЙНИ ОТ ЕДИННАТА КОНФИГУРАЦИЯ (нищо хардкоднато) ═══
[ -f "private/configs/domains.conf" ] && . "private/configs/domains.conf"

# ═══ DEPLOY TARGETS ═══
# Дефинирай таргетите тук. Може и от .deploy-targets файл (override).
# Формат: TARGET_<name>_(SERVER|USER|PORT)
TARGET_prod_SERVER="${MAIN_DOMAIN}"
TARGET_prod_USER="deploy"
TARGET_prod_PORT="2222"
TARGET_prod_LABEL="Production (VPS)"

TARGET_vm_SERVER="192.168.0.108"      # IP на твоята VM
TARGET_vm_USER="deploy"
TARGET_vm_PORT="22"
TARGET_vm_LABEL="Local VM"

# Зареди custom targets ако има .deploy-targets файл (overrides defaults)
if [ -f ".deploy-targets" ]; then
    source ".deploy-targets"
fi

# Първи аргумент може да бъде име на target от .deploy-targets.
# Преди беше hardcoded prod|vm. Сега приема всяко име което съществува във файла.
TARGET_NAME=""
if [ -n "$1" ]; then
    if [ -f .deploy-targets ] && grep -q "^TARGET_${1}_SERVER=" .deploy-targets; then
        TARGET_NAME="$1"
    elif [ "$1" = "prod" ] || [ "$1" = "vm" ]; then
        # Backward compat — приемаме prod/vm дори без .deploy-targets
        TARGET_NAME="$1"
    fi
fi

# ═══ FREEZE флаг — пропуска auto-detection и не пипа .deploy-targets ═══
DEPLOY_FREEZE_TARGETS=0

# Helper — извлича всички target имена от .deploy-targets
list_targets() {
    [ -f .deploy-targets ] || return
    grep -oE "^TARGET_[a-zA-Z0-9_]+_SERVER" .deploy-targets | sed -E 's/^TARGET_(.+)_SERVER$/\1/' | sort -u
}

# Ако няма таргет нито от аргумент, нито от env — попитай (interactive)
if [ -z "$TARGET_NAME" ] && [ -z "$1" ] && [ -t 0 ] && [ "${DEPLOY_NO_PAUSE:-0}" != "1" ]; then
    TARGETS_FILE_DEPLOY=".deploy-targets"

    if [ -f "$TARGETS_FILE_DEPLOY" ]; then
        AVAILABLE=$(list_targets)
        echo ""
        echo "  Намерих .deploy-targets:"
        for t in $AVAILABLE; do
            s_var="TARGET_${t}_SERVER"; u_var="TARGET_${t}_USER"; p_var="TARGET_${t}_PORT"
            echo "    • $t → ${!u_var}@${!s_var}:${!p_var}"
        done
        echo ""
        read -p "  Ще променяме ли .deploy-targets? [y/N]: " CHANGE_TARGETS
        CHANGE_TARGETS="${CHANGE_TARGETS:-n}"
        if [ "$CHANGE_TARGETS" != "y" ] && [ "$CHANGE_TARGETS" != "Y" ]; then
            DEPLOY_FREEZE_TARGETS=1
            echo "  ${GREEN}✓${NC} Ползвам .deploy-targets без промени (auto-detection изключен)"
        fi
    fi

    # Изброй динамично всички targets от файла
    echo ""
    echo "  Избери deploy target:"
    IDX=1
    declare -a TARGET_ARR=()
    for t in $(list_targets); do
        s_var="TARGET_${t}_SERVER"; p_var="TARGET_${t}_PORT"; l_var="TARGET_${t}_LABEL"
        echo "    $IDX) $t — ${!l_var:-$t} (${!s_var}:${!p_var})"
        TARGET_ARR[$IDX]="$t"
        IDX=$((IDX+1))
    done
    echo "    $IDX) custom — ръчно server/user/port"
    CUSTOM_IDX=$IDX
    echo ""
    read -p "  [1-${IDX}, default=1]: " CHOICE
    CHOICE="${CHOICE:-1}"
    if [ "$CHOICE" = "$CUSTOM_IDX" ]; then
        TARGET_NAME=""  # custom — ще пита по-долу
    elif [ -n "${TARGET_ARR[$CHOICE]}" ]; then
        TARGET_NAME="${TARGET_ARR[$CHOICE]}"
    else
        # Невалиден избор — fallback на първия target
        TARGET_NAME="${TARGET_ARR[1]:-prod}"
    fi
fi

# Зареди стойностите от избрания target
if [ -n "$TARGET_NAME" ]; then
    server_var="TARGET_${TARGET_NAME}_SERVER"
    user_var="TARGET_${TARGET_NAME}_USER"
    port_var="TARGET_${TARGET_NAME}_PORT"
    label_var="TARGET_${TARGET_NAME}_LABEL"
    SERVER="${!server_var}"
    USER="${!user_var}"
    PORT="${!port_var}"
    TARGET_LABEL="${!label_var}"
else
    SERVER="${1:-${MAIN_DOMAIN}}"
    USER="${2:-deploy}"
    PORT="${3:-2222}"
    TARGET_LABEL="custom"
fi
# лилав завършващ надпис при успех (чист български: prod→основния сървър, prodts→основния сървър (Tailscale), vm→виртуалната машина, друго→етикета/„сървъра")
source "$(dirname "$0")/lib/banner.sh" 2>/dev/null && arm_done_banner "$TARGET_NAME" "$SERVER" "$TARGET_LABEL"

STAGING="/var/www/deploy"
LOG_FILE="${HOME}/kcy-deploy.log"

RED=$'\033[0;31m'; GREEN=$'\033[0;32m'
YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'

# Прекъсваемо изчакване между мрежови опити (Ctrl+D = спри, Enter = веднага). Fallback: обикновен sleep.
. "$SCRIPT_DIR/lib/net-retry.sh" 2>/dev/null || true
command -v net_wait >/dev/null 2>&1 || net_wait() { sleep "${1:-15}"; return 0; }
command -v net_probe_tcp >/dev/null 2>&1 || net_probe_tcp() {
    local host="$1" port="$2" to="${3:-4}" pid i=0
    [ -n "$host" ] && [ -n "$port" ] || return 2
    ( exec 3<>"/dev/tcp/${host}/${port}" ) 2>/dev/null & pid=$!
    while kill -0 "$pid" 2>/dev/null; do sleep 1; i=$((i+1));
        [ "$i" -ge "$to" ] && { kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; return 1; }; done
    wait "$pid"
}

# ═══ LOGGING ═══
# Записва всичко във файл. На екрана се показва нормално.
: > "$LOG_FILE"  # изчисти стар лог
log() {
    echo -e "$@"
    # Запиши без ANSI цветове във файла
    echo -e "$@" | sed 's/\x1b\[[0-9;]*m//g' >> "$LOG_FILE"
}

log ""
log "═══════════════════════════════════════════════════════"
log "  Deploy started: $(date '+%Y-%m-%d %H:%M:%S')"
log "═══════════════════════════════════════════════════════"

if [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
    cat << 'EOF'
KCY Ecosystem - Deploy v1.0093

Usage:
  ./deploy-scripts/04-deploy.sh                              # пита кой target (prod/vm)
  ./deploy-scripts/04-deploy.sh prod                         # бързо към production VPS
  ./deploy-scripts/04-deploy.sh vm                           # бързо към локалната VM
  ./deploy-scripts/04-deploy.sh <server> <user> <port>       # custom

Targets (промени в началото на 04-deploy.sh, или в .deploy-targets):
  prod = $MAIN_DOMAIN : 2222 (deploy)        # от private/configs/domains.conf
  vm   = $TARGET_vm_SERVER : 22 (deploy)     # от .deploy-targets

Архивира проекта → качва 1 файл → разархивира на сървъра →
автоматично извиква 05-server-install.sh.
Логва в ~/kcy-deploy.log.

По default НЕ показва съдържанието на docs/ENV-EXAMPLE.env.
За да го изпише и да попита дали да го копира на сървъра:
  DEPLOY_SHOW_ENV=1 ./deploy-scripts/04-deploy.sh

За изключване на финалното питане "Пусни инсталацията?" (CI):
  DEPLOY_NO_PAUSE=1 ./deploy-scripts/04-deploy.sh

Преди първо ползване:
  1. Генерирай SSH ключ (Git Bash):
     ssh-keygen -t ed25519

  2. Копирай ключа на сървъра:
     ssh-copy-id -p 2222 -i ~/.ssh/id_ed25519.pub deploy@$MAIN_DOMAIN

  3. Пусни опция 4 (Deploy проекта)
EOF
    exit 0
fi

die() {
    log ""
    log "${RED}╔══════════════════════════════════════════════════╗${NC}"
    log "${RED}║  ГРЕШКА: $1${NC}"
    log "${RED}╚══════════════════════════════════════════════════╝${NC}"
    log ""
    log "${YELLOW}Логът е в: ${LOG_FILE}${NC}"
    log ""
    exit 1
}

# Пауза между стъпки — натисни Enter за следваща, или 'q' за изключване на паузите.
# Може да бъде изключена с DEPLOY_NO_PAUSE=1 (за CI/автоматизирани runs).
# Питане дали да покаже дълъг блок текст. Натискаш 'q' да го пропуснеш,
# всякакъв друг клавиш за да го изпишеш.
# Връща 0 (show) ако трябва да изпише, 1 (skip) ако да пропусне.
ask_show_block() {
    local prompt="${1:-Натисни клавиш да покажеш блока, q за пропускане...}"
    [ "${DEPLOY_NO_PAUSE:-0}" = "1" ] && return 0  # show by default in no-pause mode
    [ ! -t 0 ] && return 0  # няма TTY → show
    echo ""
    echo -en "  ${CYAN}${prompt}${NC} "
    local REPLY
    read -n 1 -r REPLY </dev/tty 2>/dev/null || return 0
    echo ""
    if [ "$REPLY" = "q" ] || [ "$REPLY" = "Q" ]; then
        log "  ${YELLOW}(блокът пропуснат)${NC}"
        return 1
    fi
    return 0
}

log "${CYAN}╔═══════════════════════════════════════════╗${NC}"
log "${CYAN}║     KCY Ecosystem - Deploy v1.0093        ║${NC}"
log "${CYAN}╚═══════════════════════════════════════════╝${NC}"
log ""
log "  Target:  ${GREEN}${TARGET_LABEL}${NC}"
log "  Server:  ${GREEN}${SERVER}${NC}"
log "  User:    ${GREEN}${USER}${NC}"
log "  Port:    ${GREEN}${PORT}${NC}"
log "  Staging: ${GREEN}${STAGING}${NC}"
log "  Log:     ${GREEN}${LOG_FILE}${NC}"
log ""

# ═══ PORT AUTO-DETECT ═══
# Опитва конфигурирания порт. Ако не работи — пробва познати fallback-ове
# (22, 2222) и автоматично update-ва .deploy-targets с правилния.
detect_ssh_port() {
    local server="$1"
    local user="$2"
    local configured_port="$3"

    # Тествай конфигурирания порт първо чрез прост TCP test (bypass-ва SSH auth).
    # timeout 8 (не 3): на бавен/мигащ международен път handshake-ът може да трае >3s.
    if timeout 8 bash -c "exec 3<>/dev/tcp/${server}/${configured_port}" 2>/dev/null; then
        echo "$configured_port"
        return 0
    fi

    # Пробвай fallback портове
    local candidates=(22 2222)
    # Добави и портове от .deploy-targets (различни от конфигурирания)
    if [ -f .deploy-targets ]; then
        while IFS= read -r p; do
            candidates+=("$p")
        done < <(grep -E "^TARGET_.*_PORT=" .deploy-targets | sed -E 's/.*"([0-9]+)".*/\1/' | sort -u)
    fi

    # De-duplicate и пропусни конфигурирания (вече пробван)
    local tried="$configured_port"
    for p in "${candidates[@]}"; do
        [[ " $tried " == *" $p "* ]] && continue
        tried="$tried $p"

        if timeout 8 bash -c "exec 3<>/dev/tcp/${server}/${p}" 2>/dev/null; then
            echo "$p"
            return 0
        fi
    done

    return 1
}

# Намери работещ порт
if [ "$DEPLOY_FREEZE_TARGETS" = "1" ]; then
    log "  ${YELLOW}↷${NC} Auto-detect на порт пропуснат (freeze targets). Ползвам ${PORT}"
else
    log "  ${YELLOW}Auto-detect на SSH порт...${NC}"
    DETECTED_PORT=$(detect_ssh_port "$SERVER" "$USER" "$PORT")

    if [ -z "$DETECTED_PORT" ]; then
        # ВАЖНО: TCP-пробата (/dev/tcp) е НЕНАДЕЖДНА в Git Bash на Windows и на бавни/мигащи
        # пътища. ДОСЕГА тук имаше `die` → затова опция 2 НИКОГА не тръгваше (а 3 и 5 — винаги,
        # защото те не спират на тази проба). НЕ спираме деплоя: падаме обратно на конфигурирания
        # порт и оставяме истинският ssh (ConnectTimeout=90 по-долу) да е арбитърът — точно както
        # прави опция 5. Ако порт-чекът е лъжлив, ssh ще мине; ако наистина е долу, ssh ще даде
        # ясна грешка след това.
        log "  ${YELLOW}⚠ TCP-проба не потвърди порт (Git Bash/бавен път). НЕ спирам — продължавам директно с порт ${PORT} през ssh.${NC}"
        DETECTED_PORT="$PORT"
    fi

    if [ "$DETECTED_PORT" != "$PORT" ]; then
        log "  ${YELLOW}⚠ Конфигуриран порт ${PORT} НЕ работи. Намерих че порт ${DETECTED_PORT} работи.${NC}"
        PORT="$DETECTED_PORT"

        # Auto-update .deploy-targets ако target името е известно
        if [ -n "$TARGET_NAME" ] && [ -f .deploy-targets ]; then
            BACKUP=".deploy-targets.bak-$(date +%s)"
            cp .deploy-targets "$BACKUP"
            sed -i "s|^TARGET_${TARGET_NAME}_PORT=.*|TARGET_${TARGET_NAME}_PORT=\"${PORT}\"|" .deploy-targets
            log "  ${GREEN}✓${NC} .deploy-targets обновен (TARGET_${TARGET_NAME}_PORT=${PORT}). Backup: ${BACKUP}"
        elif [ -n "$TARGET_NAME" ] && [ ! -f .deploy-targets ]; then
            # Няма .deploy-targets — създай го
            cat > .deploy-targets << EOF
# Auto-generated by 04-deploy.sh port detection on $(date)
TARGET_${TARGET_NAME}_SERVER="${SERVER}"
TARGET_${TARGET_NAME}_USER="${USER}"
TARGET_${TARGET_NAME}_PORT="${PORT}"
TARGET_${TARGET_NAME}_LABEL="Auto-detected"
EOF
            log "  ${GREEN}✓${NC} Създаден .deploy-targets с порт ${PORT}"
        fi
    else
        log "  ${GREEN}✓${NC} Конфигуриран порт ${PORT} работи"
    fi
fi
log ""

# ═══ SSH CONFIG ═══
# SSH keepalive — пази връзката жива при дълги операции (apt install, rsync, и т.н.)
# ConnectTimeout=90 — на задръстен международен път (Tata) TCP handshake-ът може да трае
# >15s. Опция 3 (чист ssh, БЕЗ ConnectTimeout) затова влиза, а опция 2 с 15s падаше всеки път.
# 90s го прави също толкова търпелив като опция 3 — без да виси безкрайно при реален отказ.
SSH_KEEPALIVE="-o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o TCPKeepAlive=yes -o ConnectTimeout=90"

# Windows (Git Bash/MSYS) doesn't support Unix sockets for ControlMaster
if [ -n "$MSYSTEM" ] || [ -n "$WINDIR" ]; then
    SSH_OPTS="$SSH_KEEPALIVE -p ${PORT}"
    SCP_OPTS="$SSH_KEEPALIVE -P ${PORT}"
    log "  ${YELLOW}[debug] Windows detected — SSH без ControlMaster${NC}"
else
    SOCK_DIR=$(mktemp -d 2>/dev/null || echo "/tmp")
    SSH_SOCK="${SOCK_DIR}/kcy-deploy-$$"
    SSH_OPTS="$SSH_KEEPALIVE -o ControlMaster=auto -o ControlPath=${SSH_SOCK} -o ControlPersist=120 -p ${PORT}"
    SCP_OPTS="$SSH_KEEPALIVE -o ControlMaster=auto -o ControlPath=${SSH_SOCK} -o ControlPersist=120 -P ${PORT}"
    log "  ${YELLOW}[debug] Linux/Mac — SSH с ControlMaster${NC}"
    trap "ssh -O exit -o ControlPath=\"${SSH_SOCK}\" \"${USER}@${SERVER}\" 2>/dev/null; rm -f \"${SSH_SOCK}\" 2>/dev/null; rmdir \"${SOCK_DIR}\" 2>/dev/null; [ \"\${DEPLOY_NO_PAUSE:-0}\" = \"1\" ] || { echo ''; echo 'Натисни Enter за затваряне...'; read DUMMY; }" EXIT
fi

# ═══ CHECK TOOLS ═══
log ""
log "${YELLOW}[debug] Checking tools...${NC}"
for tool in ssh scp tar; do
    if command -v $tool &>/dev/null; then
        log "  ${GREEN}✓ $tool${NC} — $(command -v $tool)"
    else
        die "$tool не е намерен! Инсталирай го."
    fi
done

USE_RSYNC=false
if command -v rsync &>/dev/null; then
    USE_RSYNC=true
    log "  ${GREEN}✓ rsync${NC} — $(command -v rsync)"
else
    log "  ${YELLOW}! rsync липсва — ще ползваме scp${NC}"
fi

# ═══ .deployignore ═══
[ ! -f ".deployignore" ] && cat > .deployignore << 'IGN'
node_modules/
.env
.env.*
!.env.example
*.log
coverage/
dist/
build/
.cache/
tmp/
*.swp
.DS_Store
*.pem
*.key
*.zip
*.tar
*.gz
*.rar
04-deploy.sh
private/token/cache/
private/multisig/cache/
private/token/artifacts/
private/multisig/artifacts/
IGN

# ═══ SSH KEY CHECK ═══
log ""
log "${YELLOW}[debug] Проверка на SSH ключ...${NC}"

# Търси ключ на стандартните места
SSH_KEY=""
for key in "$HOME/.ssh/id_ed25519" "$HOME/.ssh/id_rsa" "$HOME/.ssh/id_ecdsa"; do
    if [ -f "$key" ]; then
        SSH_KEY="$key"
        break
    fi
done

if [ -n "$SSH_KEY" ]; then
    log "  ${GREEN}✓ SSH ключ: ${SSH_KEY}${NC}"
    if [ -f "${SSH_KEY}.pub" ]; then
        log "  ${GREEN}✓ Публичен: ${SSH_KEY}.pub${NC}"
    fi
    # ВАЖНО (анти-fail2ban): пинваме САМО този ключ. Иначе ssh-agent предлага всички
    # ключове подред, сървърът ги брои като "too many authentication failures" и
    # fail2ban банва IP-то (особено при многото връзки на деплоя). IdentitiesOnly спира това.
    SSH_OPTS="$SSH_OPTS -o IdentitiesOnly=yes -i $SSH_KEY"
    SCP_OPTS="$SCP_OPTS -o IdentitiesOnly=yes -i $SSH_KEY"
else
    log ""
    log "  ${RED}╔══════════════════════════════════════════════════════════════╗${NC}"
    log "  ${RED}║  SSH КЛЮЧ НЕ Е НАМЕРЕН!                                    ║${NC}"
    log "  ${RED}╠══════════════════════════════════════════════════════════════╣${NC}"
    log "  ${RED}║${NC}                                                              ${RED}║${NC}"
    log "  ${RED}║${NC}  Без SSH ключ deploy няма да работи.                         ${RED}║${NC}"
    log "  ${RED}║${NC}                                                              ${RED}║${NC}"
    log "  ${RED}║${NC}  ${CYAN}Стъпка 1: Генерирай ключ${NC}                                   ${RED}║${NC}"
    log "  ${RED}║${NC}  Отвори PowerShell и пусни:                                  ${RED}║${NC}"
    log "  ${RED}║${NC}  ${GREEN}ssh-keygen -t ed25519${NC}                                       ${RED}║${NC}"
    log "  ${RED}║${NC}  Натисни Enter 3 пъти за defaults.                            ${RED}║${NC}"
    log "  ${RED}║${NC}                                                              ${RED}║${NC}"
    log "  ${RED}║${NC}  ${CYAN}Стъпка 2: Копирай ключа на сървъра${NC}                          ${RED}║${NC}"
    log "  ${RED}║${NC}  От PowerShell:                                              ${RED}║${NC}"
    log "  ${RED}║${NC}  ${GREEN}type \$env:USERPROFILE\\.ssh\\id_ed25519.pub | ssh -p ${PORT}${NC}  ${RED}║${NC}"
    log "  ${RED}║${NC}  ${GREEN}${USER}@${SERVER} \"mkdir -p ~/.ssh &&${NC}              ${RED}║${NC}"
    log "  ${RED}║${NC}  ${GREEN}cat >> ~/.ssh/authorized_keys &&${NC}                            ${RED}║${NC}"
    log "  ${RED}║${NC}  ${GREEN}chmod 600 ~/.ssh/authorized_keys\"${NC}                           ${RED}║${NC}"
    log "  ${RED}║${NC}                                                              ${RED}║${NC}"
    log "  ${RED}║${NC}  ${CYAN}Стъпка 3: Пусни опция 4 (Deploy проекта) отново${NC}                ${RED}║${NC}"
    log "  ${RED}║${NC}                                                              ${RED}║${NC}"
    log "  ${RED}╚══════════════════════════════════════════════════════════════╝${NC}"
    log ""
    die "SSH ключ не е намерен в ~/.ssh/"
fi

# ═══ ИНТЕЛИГЕНТЕН FALLBACK ═══
# Ако избраната цел не отговаря (напр. Tailscale IP, паднал от дни), но ДРУГА позната
# цел отговаря на порта си (напр. публичният ѝ адрес) → предложи превключване вместо
# вечно висене. На терминал: едно питане. Без терминал: НЕ сменя мълчаливо целта,
# освен ако KCY_NET_AUTOFAILOVER=1.
_ALT_DECLINED=0
_all_target_names() { { list_targets; echo prod; echo vm; } 2>/dev/null | awk 'NF' | sort -u; }
# Печата "name|user|server|port" на първата ЖИВА цел, различна от текущата; 1 ако няма.
_find_live_alt() {
    local t sv uv pv s u p
    for t in $(_all_target_names); do
        sv="TARGET_${t}_SERVER"; uv="TARGET_${t}_USER"; pv="TARGET_${t}_PORT"
        s="${!sv}"; u="${!uv}"; p="${!pv}"
        [ -n "$s" ] && [ -n "$p" ] || continue
        [ "$s" = "$SERVER" ] && [ "$p" = "$PORT" ] && continue   # това е текущата цел
        if net_probe_tcp "$s" "$p" 4; then echo "${t}|${u:-deploy}|${s}|${p}"; return 0; fi
    done
    return 1
}
# Предложи/превключи към жива алтернатива. 0 = превключено (SERVER/USER/PORT/SSH_OPTS сменени).
_maybe_failover() {
    [ "$_ALT_DECLINED" = 1 ] && return 1
    local alt a_name a_user a_srv a_port _sw l_var
    alt="$(_find_live_alt)" || return 1
    IFS='|' read -r a_name a_user a_srv a_port <<<"$alt"
    log ""
    log "  ${YELLOW}⚠ ${SERVER}:${PORT} не отговаря, но ‘${a_name}’ (${a_srv}:${a_port}) е ДОСТЪПЕН.${NC}"
    if [ -t 0 ] && [ "${DEPLOY_NO_PAUSE:-0}" != "1" ]; then
        read -p "  Да превключа ли деплоя към ‘${a_name}’ (${a_srv}:${a_port})? [Y/n]: " _sw
        case "${_sw:-y}" in n|N) _ALT_DECLINED=1; log "  Оставам на ${SERVER}:${PORT}."; return 1;; esac
    elif [ "${KCY_NET_AUTOFAILOVER:-0}" != 1 ]; then
        _ALT_DECLINED=1; return 1   # без терминал и без разрешение — не сменяме мълчаливо
    fi
    SSH_OPTS="${SSH_OPTS/-p ${PORT}/-p ${a_port}}"
    SERVER="$a_srv"; USER="$a_user"; PORT="$a_port"; TARGET_NAME="$a_name"
    l_var="TARGET_${a_name}_LABEL"; TARGET_LABEL="${!l_var:-$a_name}"
    source "$(dirname "$0")/lib/banner.sh" 2>/dev/null && arm_done_banner "$TARGET_NAME" "$SERVER" "$TARGET_LABEL"
    log "  ${GREEN}✓ Превключих към ‘${a_name}’ → ${USER}@${SERVER}:${PORT}${NC}"
    return 0
}

# ═══ STEP 0: CONNECT ═══
log ""
log "${GREEN}[0/5] Connecting to ${SERVER}...${NC}"
log "  ${YELLOW}[debug] ssh ${SSH_OPTS} ${USER}@${SERVER}${NC}"

# По искане на потребителя: НЕ се предаваме след краен брой опити. Опитваме ДОКАТО
# се свържем или докато НЕ прекъснеш РЪЧНО (Ctrl+C). Интервалът расте 10с→60с (таван 60с).
# За CI/автоматизация: KCY_NET_MAX_ATTEMPTS=N връща старото поведение (краен брой опити).
_NET_MAX="${KCY_NET_MAX_ATTEMPTS:-0}"
log "  ${CYAN}(опитвам докато се свържа — Ctrl+C или Ctrl+D за прекъсване, Enter за нов опит веднага)${NC}"
ATTEMPT=0
SSH_OK=1
while :; do
    ATTEMPT=$((ATTEMPT+1))
    ssh -n ${SSH_OPTS} "${USER}@${SERVER}" 'echo "  ✓ Connected as $(whoami) on $(hostname)"'
    SSH_OK=$?
    [ $SSH_OK -eq 0 ] && break
    if [ "$_NET_MAX" -gt 0 ] && [ "$ATTEMPT" -ge "$_NET_MAX" ]; then break; fi
    WAIT=$(( ATTEMPT * 10 )); [ "$WAIT" -gt 60 ] && WAIT=60
    log "  ${YELLOW}Опит ${ATTEMPT} неуспешен — нов опит след ${WAIT}с… (Ctrl+C/Ctrl+D за спиране)${NC}"
    # На всеки 5 опита напомни какво да се провери — БЕЗ да спираме:
    if [ $(( ATTEMPT % 5 )) -eq 0 ]; then
        log "  ${CYAN}  Още не се свързвам с ${USER}@${SERVER}:${PORT}. Провери: ключ на сървъра? мрежа (ping ${SERVER})? порт ${PORT}? потребител ${USER}?${NC}"
    fi
    # Жива алтернатива? Сканирай на 2-рия опит, после на всеки 6-ти (докато не откажеш).
    if [ "$_ALT_DECLINED" != 1 ] && { [ "$ATTEMPT" -eq 2 ] || [ $(( ATTEMPT % 6 )) -eq 0 ]; }; then
        if _maybe_failover; then continue; fi   # нова цел → опитай ВЕДНАГА
    fi
    net_wait "$WAIT"; [ $? -eq 2 ] && { log "  ${YELLOW}Прекъснато (Ctrl+D) — спирам опитите за свързване.${NC}"; break; }
done

if [ $SSH_OK -ne 0 ]; then
    die "Не мога да се свържа с ${USER}@${SERVER}:${PORT} след ${ATTEMPT} опита

  Провери:
    1. SSH ключ копиран ли е на сървъра? От PowerShell:
       type \$env:USERPROFILE\\.ssh\\id_ed25519.pub | ssh -p ${PORT}
       ${USER}@${SERVER} \"mkdir -p ~/.ssh &&
       cat >> ~/.ssh/authorized_keys &&
       chmod 600 ~/.ssh/authorized_keys\"
    2. Мрежа: ping ${SERVER}
    3. Порт: правилен ли е ${PORT}?
    4. Потребител: ${USER} съществува ли на сървъра?"
fi

# ═══ STEP 0: ПРАВНА ДОКУМЕНТАЦИЯ (Huawei/RuStore) → сървър ═══
# Архивът по-долу ИЗКЛЮЧВА папките huawei/ и rustore/ (огромни), а правните документи на
# приложенията живеят точно там (huawei/<ап>/publish/*-privacy.html и т.н.). Затова тук, ПРЕДИ
# архива, ги качваме право в /var/www/html/privacy/<ап>/ от локалната машина (където папките ги
# има) — за да работят правните линкове ВЪТРЕ в приложенията (изискване на Huawei 7.1/7.2 и
# RuStore). Автоматично, без питане. Не проваля деплоя при липса на връзка (сам се проверява).
if [ -f "deploy-scripts/sync-legal-pages.sh" ]; then
    log ""
    log "${GREEN}[0/5] Качване на задължителната документация (Поверителност/Условия/…)...${NC}"
    bash deploy-scripts/sync-legal-pages.sh 2>&1 | while IFS= read -r ln; do log "$ln"; done || true
fi

# ═══ STEP 1: CREATE LOCAL ARCHIVE ═══
log ""
log "${GREEN}[1/5] Архивиране на проекта...${NC}"
ARCHIVE_NAME="${HOME}/kcy-deploy-$(date +%Y%m%d-%H%M%S).tar.gz"

# KCY_WITH_ASSETS=1 (от пълната инсталация) → НЕ изключвай public/assets, качи ги с кода.
ASSET_EXCLUDE="--exclude=public/assets"
if [ "${KCY_WITH_ASSETS:-0}" = "1" ]; then
    ASSET_EXCLUDE=""
    log "  ${YELLOW}[debug] Изключени: node_modules, .git, кеш, логове — АСЕТИ ВКЛЮЧЕНИ (.env ВКЛЮЧЕН)${NC}"
else
    log "  ${YELLOW}[debug] Изключени: node_modules, .git, public/assets (→ опция 6), кеш, логове (.env ВКЛЮЧЕН)${NC}"
fi
log "  ${YELLOW}[debug] Създаване на ${ARCHIVE_NAME}...${NC}"

START_TIME=$SECONDS

# ЗАБЕЛЕЖКА: .env файловете СЕ включват — те са нужни на сървъра (конфигурация).
# Архивът пътува криптирано по SSH до твоя сървър, не отива публично.
# ЗАБЕЛЕЖКА: папката apk/ вече НЕ се изключва цялата — каталожната страница на pupikes.app
# живее в нея (index.html + catalog.json + лого, малки) и трябва да стигне сървъра. Тежките
# инсталационни файлове пак се изключват (*.apk/*.aab/*.exe по-долу), затова пътува само
# каталогът, не гигабайтите.
# Ограничаване до „само Релийз"/избрани приложения (по желание от менюто): изключваме ПЕР-АП
# съдържанието (правни докове/икони/пер-ап анимации) на приложенията ИЗВЪН списъка. Празно → пълен деплой.
_APPEXC=""
if [ -n "${KCY_APPS_ONLY:-}" ]; then
    _APPEXC="$(mktemp 2>/dev/null || echo "$HOME/.kcy-appexc.$$")"
    bash deploy-scripts/lib/app-excludes.sh > "$_APPEXC" 2>/dev/null || true
    log "  ${CYAN}Деплой ограничен до приложения: ${KCY_APPS_ONLY}${NC}"
fi
tar -czf "$ARCHIVE_NAME" \
    ${_APPEXC:+--exclude-from=$_APPEXC} \
    --exclude='private/pupikes-metamask-coin-creator/wallet' \
    --exclude='private/pupikes-metamask-coin-creator/wallet-backup-*' \
    --exclude='mm-edge-*' \
    --exclude='SECRET-*' \
    --exclude='private/configs/new-metatokens.conf' \
    --exclude='node_modules' \
    --exclude='.git' \
    --exclude='rustore' --exclude='huawei' --exclude='desktop' \
    --exclude='node_modules2' --exclude='patch' \
    --exclude='*-profile' --exclude='.promo-tmp' \
    --exclude='*.apk' --exclude='*.aab' --exclude='*.exe' \
    ${ASSET_EXCLUDE} \
    --exclude='*.log' \
    --exclude='logs' \
    --exclude='coverage' \
    --exclude='dist' \
    --exclude='build' \
    --exclude='.cache' \
    --exclude='tmp' \
    --exclude='*.swp' \
    --exclude='.DS_Store' \
    --exclude='*.zip' \
    --exclude='*.tar' \
    --exclude='*.gz' \
    --exclude='*.rar' \
    --exclude='04-deploy.sh' \
    --exclude='deploy.log' \
    --exclude='private/token/cache' \
    --exclude='private/multisig/cache' \
    --exclude='private/brch1/cache' \
    --exclude='private/token/artifacts' \
    --exclude='private/multisig/artifacts' \
    --exclude='private/brch1/artifacts' \
    --exclude='private/medikit-harvester/testsets' \
    --exclude='private/medikit-harvester/testsets2' \
    --exclude='private/medikit-harvester/samples' \
    --exclude='private/medikit-harvester/images' \
    --exclude='private/medikit-harvester/cache' \
    --exclude='private/btcrecover-master' \
    --exclude='private/pupikes-dom/data' \
    --exclude='private/pupikes-dom/uploads' \
    --exclude='private/pupikes-dom/node_modules' \
    -C "$(dirname "$(pwd)")" "$(basename "$(pwd)")" 2>&1 || die "tar не успя да архивира"

ARCHIVE_SIZE=$(du -h "$ARCHIVE_NAME" | cut -f1)
TAR_TIME=$((SECONDS - START_TIME))
log "  ${GREEN}✓ ${ARCHIVE_NAME} (${ARCHIVE_SIZE}) — ${TAR_TIME}s${NC}"

# Авто-чистка: пази само НАЙ-НОВИТЕ 2 деплой-архива в $HOME (иначе се трупат — по 1-2GB на деплой).
# Регулируемо с KCY_KEEP_ARCHIVES (по подразбиране 2). Пази само нашите kcy-deploy-*.tar.gz.
_KEEP="${KCY_KEEP_ARCHIVES:-2}"
_OLD=$(ls -t "${HOME}"/kcy-deploy-*.tar.gz 2>/dev/null | tail -n +$((_KEEP + 1)))
if [ -n "$_OLD" ]; then
    _FREED=$(echo "$_OLD" | xargs du -ch 2>/dev/null | tail -1 | cut -f1)
    echo "$_OLD" | xargs rm -f 2>/dev/null
    log "  ${CYAN}🧹 Изчистих стари деплой-архиви (освободих ~${_FREED}); пазя най-новите ${_KEEP}.${NC}"
fi

# ═══ STEP 2: UPLOAD ARCHIVE ═══
log ""
log "${GREEN}[2/5] Качване на архива на сървъра...${NC}"
log "  ${YELLOW}[debug] scp ${SCP_OPTS} ${ARCHIVE_NAME} → ${STAGING}/${NC}"

# Ensure staging dir exists (с безкраен опит до успех или Ctrl+C; KCY_NET_MAX_ATTEMPTS за CI)
MK_OK=0; ATTEMPT=0
while :; do
    ATTEMPT=$((ATTEMPT+1))
    ssh -n ${SSH_OPTS} "${USER}@${SERVER}" "mkdir -p ${STAGING}" && { MK_OK=1; break; }
    if [ "${_NET_MAX:-0}" -gt 0 ] && [ "$ATTEMPT" -ge "${_NET_MAX}" ]; then break; fi
    log "  ${YELLOW}  Не мога да създам ${STAGING} (опит ${ATTEMPT}) — пак след 15с… (Ctrl+C/Ctrl+D за спиране)${NC}"
    net_wait 15; [ $? -eq 2 ] && break
done
[ "$MK_OK" = 1 ] || die "Не мога да създам ${STAGING}"

# Твърд таймаут на прехвърляне: ако scp „увисне" (връзка жива, но нула байти),
# убиваме го след XFER_TIMEOUT → минаваме на следващ опит, вместо да виси до безкрай.
# Портируемо за Git Bash — НЕ ползваме `timeout` бинарника (на Windows е друг, интерактивен).
run_with_timeout() {
    local secs="$1"; shift
    "$@" &
    local cmd_pid=$!
    ( sleep "$secs"; kill -TERM "$cmd_pid" 2>/dev/null; sleep 3; kill -KILL "$cmd_pid" 2>/dev/null ) &
    local killer=$!
    wait "$cmd_pid"; local rc=$?
    kill -TERM "$killer" 2>/dev/null; wait "$killer" 2>/dev/null
    return $rc
}
# Таймаутът е спрямо размера (консервативно ~50 KB/s под), за да НЕ убива реален бавен трансфер:
#   байтове/50000 + 120с буфер; под 240с, таван 1200с; override с KCY_SCP_TIMEOUT.
ARCHIVE_BYTES=$(wc -c < "$ARCHIVE_NAME" 2>/dev/null || echo 0)
XFER_TIMEOUT="${KCY_SCP_TIMEOUT:-$(( ARCHIVE_BYTES/50000 + 120 ))}"
[ "$XFER_TIMEOUT" -lt 240 ] && XFER_TIMEOUT=240
[ "$XFER_TIMEOUT" -gt 1200 ] && XFER_TIMEOUT=1200

START_TIME=$SECONDS
SCP_OK=false
ATTEMPT=0
# Безкраен опит до успех или Ctrl+C (KCY_NET_MAX_ATTEMPTS=N за CI).
while :; do
    ATTEMPT=$((ATTEMPT+1))
    log "  ${YELLOW}[опит ${ATTEMPT} · таймаут ${XFER_TIMEOUT}с]${NC}"
    if run_with_timeout "$XFER_TIMEOUT" scp ${SCP_OPTS} "$ARCHIVE_NAME" "${USER}@${SERVER}:${STAGING}/"; then
        SCP_OK=true
        break
    fi
    log "  ${RED}  ✗ Неуспешно (грешка или увисна над ${XFER_TIMEOUT}с — прекъснато)${NC}"
    if [ "${_NET_MAX:-0}" -gt 0 ] && [ "$ATTEMPT" -ge "${_NET_MAX}" ]; then break; fi
    log "  ${YELLOW}  Изчакване 15с преди нов опит… (Ctrl+C/Ctrl+D за спиране)${NC}"
    net_wait 15; [ $? -eq 2 ] && break
done
if [ "$SCP_OK" = false ]; then
    die "scp не успя след ${ATTEMPT} опита"
fi
UPLOAD_TIME=$((SECONDS - START_TIME))
log "  ${GREEN}✓ Качен за ${UPLOAD_TIME}s${NC}"

# ═══ STEP 3: EXTRACT ON SERVER ═══
log ""
log "${GREEN}[3/5] Разархивиране на сървъра...${NC}"
log "  ${YELLOW}[debug] Изтриване на старите файлове в ${STAGING} и разархивиране...${NC}"

ARCHIVE_BASENAME=$(basename "$ARCHIVE_NAME")
ssh ${SSH_OPTS} "${USER}@${SERVER}" "
    set -e
    cd ${STAGING}
    echo '  [server] Изтриване на стари файлове (без архива)...'
    find ${STAGING} -mindepth 1 -maxdepth 1 ! -name '${ARCHIVE_BASENAME}' -exec rm -rf {} + 2>/dev/null || true
    echo '  [server] Разархивиране (strip top dir)...'
    tar -xzf ${ARCHIVE_BASENAME} --strip-components=1 2>&1
    rm -f ${ARCHIVE_BASENAME}

    # Safety net: нормализирай line endings (за случай че някой файл е CRLF).
    # Bash на Linux чупи скриптове с \r\n → '\$\\r': command not found.
    if command -v dos2unix >/dev/null 2>&1; then
        echo '  [server] Нормализиране на line endings в .sh файлове...'
        find ${STAGING}/deploy-scripts -name '*.sh' -exec dos2unix -q {} + 2>/dev/null || true
        echo '  [server] ✓ Готово'
    else
        # fallback със sed (по-бавен но винаги работи)
        echo '  [server] Нормализиране на line endings (sed fallback)...'
        find ${STAGING}/deploy-scripts -name '*.sh' -exec sed -i 's/\\r\$//' {} + 2>/dev/null || true
    fi
    # Направи всички shell скриптове изпълними
    find ${STAGING}/deploy-scripts -name '*.sh' -exec chmod +x {} + 2>/dev/null || true

    echo \"  [server] .git: \$([ -d .git ] && echo 'ДА — git pull е възможен' || echo 'НЯМА')\"
    echo '  [server] Готово.'
" || die "Разархивирането на сървъра не успя"

log "  ${GREEN}✓ Разархивирано${NC}"

# ═══ STEP 4: VERIFY ═══
log ""
log "${GREEN}[4/5] Проверка на сървъра...${NC}"
ssh ${SSH_OPTS} "${USER}@${SERVER}" "
    echo ''
    echo '  Съдържание на ${STAGING}/:'
    echo '  ─────────────────────────────────'
    for dir in public private deploy-scripts docs tests; do
        if [ -d \"${STAGING}/\$dir\" ]; then
            COUNT=\$(find ${STAGING}/\$dir -type f | wc -l)
            printf '  %-20s %s файла\n' \"\$dir/\" \"\$COUNT\"
        else
            printf '  %-20s %s\n' \"\$dir/\" 'ЛИПСВА!'
        fi
    done
    ROOT_FILES=\$(ls ${STAGING}/*.js ${STAGING}/*.json 2>/dev/null | wc -l)
    printf '  %-20s %s файла\n' 'root configs' \"\$ROOT_FILES\"
    echo ''
    if ls ${STAGING}/*.version 1>/dev/null 2>&1; then
        echo \"  Version: \$(ls ${STAGING}/*.version) → \$(cat ${STAGING}/*.version)\"
    else
        echo '  Version: НЯМА .version файл!'
    fi
    echo ''
"

# ═══ STEP 5: RUN SERVER-INSTALL ═══
log ""
log "${GREEN}[5/5] Активиране — изпълнение на инсталацията...${NC}"
log ""

# Питай дали да run-ва автоматично (default: yes)
RUN_INSTALL="y"
if [ -t 0 ] && [ "${DEPLOY_NO_PAUSE:-0}" != "1" ]; then
    read -p "  Пусни инсталацията автоматично сега? [Y/n, Enter = Да]: " RUN_INSTALL
    RUN_INSTALL="${RUN_INSTALL:-y}"
fi

if [ "$RUN_INSTALL" = "y" ] || [ "$RUN_INSTALL" = "Y" ]; then
    INSTALL_PATH="${STAGING}/deploy-scripts/server/05-server-install.sh"
    log "  ${CYAN}[debug] ssh → sudo ${INSTALL_PATH}${NC}"
    log ""

    # Първо chmod +x за да гарантираме изпълнимост
    ssh ${SSH_OPTS} "${USER}@${SERVER}" "chmod +x ${INSTALL_PATH}" 2>/dev/null

    # Запиши target info в hint файл, който 05-server-install.sh ще прочете
    # за да направи правилни предложения (server_name = IP/domain/both)
    # nginx server_name = главния домейн от domains.conf (НЕ SSH хоста).
    PROD_DOMAIN="${MAIN_DOMAIN:-$TARGET_prod_SERVER}"
    # ЧАСТИЧЕН ДЕПЛОЙ: ако е ограничен до избрани/само-Релийз приложения (KCY_APPS_ONLY),
    # пакетът НЕ носи всички апове → 05 НЕ бива да пуска rsync --delete (иначе трие чуждите).
    _PARTIAL_DEPLOY=0; [ -n "${KCY_APPS_ONLY:-}" ] && _PARTIAL_DEPLOY=1
    ssh ${SSH_OPTS} "${USER}@${SERVER}" "cat > /tmp/deploy_target_info << TARGETINFO
TARGET_NAME=${TARGET_NAME:-custom}
TARGET_SERVER=${SERVER}
TARGET_PROD_DOMAIN=${PROD_DOMAIN}
AUTO_NPM=${KCY_AUTO_NPM:-0}
AUTO_DEFAULTS=${KCY_AUTO_DEFAULTS:-0}
DROP_DB=${KCY_DROP_DB:-0}
WITH_ASSETS=${KCY_WITH_ASSETS:-0}
PARTIAL_DEPLOY=${_PARTIAL_DEPLOY}
TARGETINFO
" 2>/dev/null

    # Run-ни 05-server-install.sh през sudo (без bash prefix — match-ва sudoers entry)
    # -t флагът заделя TTY за интерактивни прозорци (ако скриптът пита)
    if ssh -t ${SSH_OPTS} "${USER}@${SERVER}" "sudo ${INSTALL_PATH}"; then
        log ""
        log "${GREEN}═══════════════════════════════════════════════════${NC}"
        log "${GREEN}  ✓ INSTALL COMPLETE${NC}"
        log "${GREEN}═══════════════════════════════════════════════════${NC}"
        # Failover авто-възстановяване (05 го изтри). Пропуска се при пълна инсталация
        # (02) — там restore-ът е накрая, СЛЕД услугите (иначе 18/19 конфликтват).
        if [ -z "${KCY_IN_FULL_INSTALL:-}" ]; then
            log ""
            log "  ${CYAN}→ Failover авто-възстановяване (ако е бил активен)...${NC}"
            ssh -t ${SSH_OPTS} "${USER}@${SERVER}" "sudo ${STAGING}/deploy-scripts/server/12-setup-failover.sh --auto-restore" || \
                log "  ${YELLOW}! Failover restore не мина — пусни ръчно опция 37${NC}"
        fi
    else
        EXIT_CODE=$?
        log ""
        log "${RED}═══════════════════════════════════════════════════${NC}"
        log "${RED}  ✗ 05-server-install.sh завърши с грешка (exit ${EXIT_CODE})${NC}"
        log "${RED}═══════════════════════════════════════════════════${NC}"
        log ""
        log "${YELLOW}Възможни причини:${NC}"
        log "  1. ${USER} още няма limited sudo за инсталацията"
        log "     → Пусни опция 30 (Update sudoers на сървъра)"
        log "  2. Инсталацията падна по време на изпълнение"
        log "     → Пусни отново опция 4 (Deploy проекта) — изпълнява инсталацията автоматично"
        log ""
    fi
else
    log "  ${YELLOW}Пропуснато. За активиране пусни отново опция 4 (Deploy проекта)${NC}"
    log "  ${YELLOW}— тя изпълнява инсталацията автоматично.${NC}"
fi

# ═══ CLEANUP LOCAL ═══
rm -f "$ARCHIVE_NAME"
log "  ${GREEN}✓ Локалният архив изтрит${NC}"

# ═══ DONE ═══
TOTAL_TIME=$((SECONDS))
log ""
log "${GREEN}═══════════════════════════════════════════════════${NC}"
log "${GREEN}  ✓ DEPLOY COMPLETE (${TOTAL_TIME}s)${NC}"
log "${GREEN}═══════════════════════════════════════════════════${NC}"
log ""
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log "${YELLOW}  НЕОБХОДИМИ ПОТРЕБИТЕЛИ НА СЪРВЪРА               ${NC}"
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log ""
log "  ${RED}РЪЧНО${NC} — създай преди първата инсталация:"
log ""
log "  ${CYAN}deploy${NC} — само качва файлове, без sudo"
log "     Парола: по избор — може и SSH ключ, може и парола"
log "     sudo:   НЕ"
log "     ${GREEN}useradd -m -s /bin/bash deploy${NC}"
log "     ${GREEN}passwd deploy${NC}"
log "     SSH ключ от PowerShell:"
log "     ${GREEN}type \$env:USERPROFILE\\.ssh\\id_ed25519.pub | ssh -p ${PORT}${NC}"
log "     ${GREEN}deploy@${SERVER} \"mkdir -p ~/.ssh &&${NC}"
log "     ${GREEN}cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys\"${NC}"
log ""
log "  ${CYAN}kcy-admin${NC} — инсталира и управлява production"
log "     Парола: ДА — за sudo"
log "     sudo:   ДА, премахва се след инсталация"
log "     ${GREEN}useradd -m -s /bin/bash kcy-admin${NC}"
log "     ${GREEN}passwd kcy-admin${NC}"
log "     ${GREEN}usermod -aG sudo kcy-admin${NC}"
log "     Достъп: ${CYAN}ssh deploy@... → su - kcy-admin${NC}"
log ""
log "  ${GREEN}АВТОМАТИЧНО${NC} — 05-server-install.sh ги създава сам:"
log ""
log "  ${CYAN}kcy-chat${NC} — system user за chat сървиса"
log "     Тип: system user, без shell login"
log "     Пише в: private/chat/database/, private/chat/uploads/, /var/log/kcy-ecosystem/"
log ""
log "  ${CYAN}kcy-eco3${NC} — system user за ECO-3 и Portals сървисите"
log "     Тип: system user, без shell login"
log "     Пише в: private/eco-3/database/, private/portals/database/, /var/log/kcy-ecosystem/"
log "     Не може да чете /private/chat/database/ (изолация)"
log ""
log "  ${CYAN}Група kcy${NC} — обща група, .env е root:kcy с mode 640 (read-only за services)"
log ""
log "  sudo управление:"
log "     ${GREEN}опция 51${NC} (kcy-admin sudo вкл./изкл.) — дай или премахни sudo"
log "     ${GREEN}опция 30${NC} (Update sudoers на сървъра) — обнови white-list правата"
log ""
log "${YELLOW}  Бърз ъпдейт (без пълен deploy):${NC}"
log "  ${CYAN}опция 5 (Прехвърли само СОРС)${NC} — качва само кода"
log "  или ${CYAN}опция 4 (Deploy проекта)${NC} — пълен deploy + инсталация автоматично"
log ""
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log "${YELLOW}  .env КОНФИГУРАЦИЯ                                ${NC}"
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log ""
log "  .env НЕ се качва с deploy — тайните не пътуват по мрежата."
log "  Трябва да съществува на сървъра преди инсталация."
log ""
log "  ${CYAN}Шаблон:${NC}  docs/ENV-EXAMPLE.env"
log "  ${CYAN}Реален:${NC}  ${STAGING}/private/configs/.env"
log "  05-server-install.sh го копира автоматично на правилното място."
log ""
log "  ${CYAN}Как:${NC}"
log "  1. Влез на сървъра: ${GREEN}ssh -p ${PORT} deploy@${SERVER}${NC}"
log "  2. Копирай шаблона: ${GREEN}cp ${STAGING}/docs/ENV-EXAMPLE.env ${STAGING}/private/configs/.env${NC}"
log "  3. Попълни:         ${GREEN}nano ${STAGING}/private/configs/.env${NC}"
log "  4. Пусни инсталация"
log ""

# ═══ ENV шаблон — опционално показване и копиране ═══
# По default: пропуска. Активирай с DEPLOY_SHOW_ENV=1 за да покаже + питай.
if [ -f "docs/ENV-EXAMPLE.env" ] && [ "${DEPLOY_SHOW_ENV:-0}" = "1" ]; then
    log "  ${CYAN}Съдържание на docs/ENV-EXAMPLE.env:${NC}"
    log ""
    while IFS= read -r line; do
        log "  ${GREEN}${line}${NC}"
    done < "docs/ENV-EXAMPLE.env"
    log ""

    read -p "  Да копирам шаблона на сървъра като .env? [y/N]: " CREATE_ENV
    if [ "$CREATE_ENV" = "y" ] || [ "$CREATE_ENV" = "Y" ]; then
        scp ${SCP_OPTS} "docs/ENV-EXAMPLE.env" "${USER}@${SERVER}:${STAGING}/private/configs/.env" && \
            log "  ${GREEN}✓ Копиран: ${STAGING}/private/configs/.env${NC}" && \
            log "" && \
            log "  ${YELLOW}Влез и попълни стойностите:${NC}" && \
            log "    ${CYAN}ssh -p ${PORT} deploy@${SERVER}${NC}" && \
            log "    ${CYAN}nano ${STAGING}/private/configs/.env${NC}" || \
            log "  ${RED}✗ Не успя да копира${NC}"
    fi
elif [ ! -f "docs/ENV-EXAMPLE.env" ]; then
    log "  ${RED}✗ docs/ENV-EXAMPLE.env не е намерен!${NC}"
else
    log "  ${YELLOW}(прескочено — за показване на шаблона: DEPLOY_SHOW_ENV=1 ./deploy-scripts/04-deploy.sh)${NC}"
fi

# ═══ ПРАВНИ ДОКУМЕНТИ (Privacy/Terms и др., изисквани от Huawei/RuStore) ═══
# В КРАЯ на деплоя проверяваме ОНЛАЙН дали документите на всяко приложение са ЖИВИ
# (връщат 200, не 404) и са КОНКРЕТНИ за приложението (не чуждо съдържание).
# Не проваля деплоя — само докладва силно, за да не подаваш в магазина с 404.
log ""
if [ -n "${KCY_IN_FULL_INSTALL:-}" ]; then
    log "  ${CYAN}(проверки на документи/сървизи — ВЕДНЪЖ накрая на пълната инсталация, не пер-машина)${NC}"
else
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log "${YELLOW}  ПРАВНИ ДОКУМЕНТИ — проверка онлайн (Huawei/RuStore)${NC}"
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log ""
if command -v node >/dev/null 2>&1 && [ -f "$PROJECT_ROOT/deploy-scripts/check-legal-links.mjs" ]; then
    if ( cd "$PROJECT_ROOT" && node deploy-scripts/check-legal-links.mjs ); then
        log "  ${GREEN}✓ Всички правни документи са живи и конкретни за приложенията.${NC}"
    else
        log "  ${RED}⚠ Има приложения с проблемни/липсващи документи (виж горе).${NC}"
        log "  ${RED}  НЕ подавай в магазина, докато не станат зелени! Пусни точка 33 и провери пак.${NC}"
    fi
else
    log "  ${YELLOW}(пропуснато — липсва node или скриптът за проверка)${NC}"
fi

# ═══ СЪРВИСИ (бекендите, нужни на приложенията) — живи ли са? ═══
log ""
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log "${YELLOW}  СЪРВИЗИ — живи ли са бекендите на приложенията    ${NC}"
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log ""
if command -v node >/dev/null 2>&1 && [ -f "$PROJECT_ROOT/deploy-scripts/check-all-app-services.mjs" ]; then
    if ( cd "$PROJECT_ROOT" && node deploy-scripts/check-all-app-services.mjs ); then
        log "  ${GREEN}✓ Всички очаквани сървиси са живи.${NC}"
    else
        log "  ${RED}⚠ Очакван сървис е ДОЛУ — приложенията му няма да работят пълноценно (виж горе).${NC}"
    fi
else
    log "  ${YELLOW}(пропуснато — липсва node или скриптът за проверка)${NC}"
fi
fi   # край на гарда KCY_IN_FULL_INSTALL — при пълна инсталация проверките са ВЕДНЪЖ накрая (02)

log ""
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log "${YELLOW}  СИГУРНОСТ: Забрани root SSH достъп               ${NC}"
log "${YELLOW}═══════════════════════════════════════════════════${NC}"
log ""
log "  ${RED}root${NC} е най-атакуваният потребител — ботове"
log "  непрекъснато пробват root+парола по SSH."
log "  Забрани директен root login след като се увериш"
log "  че deploy + kcy-admin работят."
log ""
log "  ${CYAN}Стъпки:${NC}"
log ""
log "  1. Провери че deploy SSH работи:"
log "     ${GREEN}ssh -p ${PORT} deploy@${SERVER}${NC}"
log ""
log "  2. Провери su + sudo:"
log "     ${GREEN}su - kcy-admin${NC}"
log "     ${GREEN}sudo whoami${NC}   — трябва да каже: root"
log ""
log "  3. Забрани root SSH:"
log "     ${GREEN}sudo nano /etc/ssh/sshd_config${NC}"
log "     Намери реда PermitRootLogin и го промени на:"
log "     ${RED}PermitRootLogin no${NC}"
log ""
log "  4. Рестартирай SSH:"
log "     ${GREEN}sudo systemctl restart sshd${NC}"
log ""
log "  ${YELLOW}Ако се заключиш:${NC}"
log "  DigitalOcean → Droplets → Access → Launch Droplet Console"
log "  Там влизаш като root с парола, независимо от SSH настройките."
log ""
log "  Лог: ${YELLOW}${LOG_FILE}${NC}"
log ""
