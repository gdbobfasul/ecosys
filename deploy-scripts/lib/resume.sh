#!/usr/bin/env bash
# Version: 1.0252
# resume.sh — продължаване на прекъснати дълги точки (2, 57, 65, 97).
# Файлът private/bug-bot/resume/<точка>.state помни отговорите и завършените стъпки. Изтрива се, щом точката
# приключи без провалени стъпки; ако остане — следващото пускане пита „Да продължа ли от последното място?".
#   rs_offer 57                      → 0 = да, продължаваме (отговорите са върнати в променливите)
#   rs_begin 57 "настройки" VAR…     → начало (при „да" само отваря стария файл)
#   rs_at "текст"                    → докъде сме (показва се при въпроса)
#   rs_done ключ [път…]              → 0 = вече е направено и кодът в пътищата не е сменян оттогава
#   rs_ever ключ                     → 0 = правено е, дори кодът да е сменен
#   rs_mark ключ / rs_fail ключ      → стъпката е готова / не успя
#   rs_end                           → край; остава само ако има провалена стъпка
# Под-скриптовете ползват същия файл през KCY_RS_FILE; без него всичко тук мълчи и нищо не се прескача.
RS_DIR="${RS_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/private/bug-bot/resume}"
RS_RESUME="${RS_RESUME:-0}"

rs_offer() {
    local rs_f="$RS_DIR/$1.state" rs_l rs_a
    RS_RESUME=0
    [ -f "$rs_f" ] && grep -q $'^P\t' "$rs_f" || return 1
    echo ""
    echo -e "  ${YELLOW:-}Предишното пускане на точка $1 ($(sed -n $'s/^T\t//p' "$rs_f" | head -1)) не е довършено.${NC:-}"
    echo "    спря на:    $(sed -n $'s/^P\t//p' "$rs_f" | tail -1)"
    echo "    готови:     $(sed -n $'s/^D\t[^\t]*\t//p' "$rs_f" | sort -u | wc -l | tr -d ' ') стъпки"
    rs_l="$(sed -n $'s/^H\t//p' "$rs_f" | head -1)"; [ -n "$rs_l" ] && echo "    настройки:  $rs_l"
    read -r -p "  Да продължа ли от последното място със същите настройки? [Y/n]: " rs_a || return 1
    case "${rs_a,,}" in n|no|н|не) return 1 ;; esac
    while IFS= read -r rs_l; do eval "$rs_l"; done < <(sed -n $'s/^V\t//p' "$rs_f")
    RS_RESUME=1; return 0
}
rs_begin() {
    local rs_f="$RS_DIR/$1.state" rs_h="$2" rs_v; shift 2
    mkdir -p "$RS_DIR"
    if [ "$RS_RESUME" != 1 ]; then
        { printf 'T\t%s\n' "$(date '+%d.%m %H:%M')"; printf 'H\t%s\n' "$rs_h"
          for rs_v in "$@"; do printf 'V\t%s=%q\n' "$rs_v" "${!rs_v}"; done; } > "$rs_f"
    fi
    export KCY_RS_FILE="$rs_f" KCY_RS_HEAD; KCY_RS_HEAD="$(git rev-parse HEAD 2>/dev/null)"
}
rs_at()   { [ -z "${KCY_RS_FILE:-}" ] || printf 'P\t%s\n' "$*" >> "$KCY_RS_FILE"; }
rs_mark() { [ -z "${KCY_RS_FILE:-}" ] || printf 'D\t%s\t%s\n' "${KCY_RS_HEAD:-}" "$1" >> "$KCY_RS_FILE"; }
rs_fail() { [ -z "${KCY_RS_FILE:-}" ] || printf 'F\t\t%s\n' "$1" >> "$KCY_RS_FILE"; }
rs_ever() { [ -f "${KCY_RS_FILE:-}" ] && K="$1" awk -F'\t' '$1=="D"&&$3==ENVIRON["K"]{f=1} END{exit !f}' "$KCY_RS_FILE"; }
rs_done() {
    [ -f "${KCY_RS_FILE:-}" ] || return 1
    local h k="$1"; shift
    h="$(K="$k" awk -F'\t' '($1=="D"||$1=="F")&&$3==ENVIRON["K"]{h=($1=="D"?$2:"")} END{print h}' "$KCY_RS_FILE")"
    [ -n "$h" ] || return 1
    [ "$#" -eq 0 ] && return 0
    # файловете, които самият билд променя, не се броят за нов код
    git diff --quiet "$h" HEAD -- "$@" ':(exclude,glob)**/app.version' ':(exclude,glob)**/src/version.js' ':(exclude,glob)**/.build-hash' ':(exclude,glob)**/build-info.js' 2>/dev/null
}
# 0 = има стъпка, която не е успяла и после не е минала
rs_failed() { [ -f "${KCY_RS_FILE:-}" ] && awk -F'\t' '$1=="F"{b[$3]=1} $1=="D"{delete b[$3]} END{n=0; for(k in b)n++; exit !n}' "$KCY_RS_FILE"; }
rs_end() {
    [ -n "${KCY_RS_FILE:-}" ] || return 0
    if rs_failed; then echo -e "\n  ${YELLOW:-}⚠ Има недовършени стъпки. Пусни същата точка пак и избери да продължи — ще направи само тях.${NC:-}"
    else rm -f "$KCY_RS_FILE"; fi
    unset KCY_RS_FILE KCY_RS_HEAD; RS_RESUME=0
}
