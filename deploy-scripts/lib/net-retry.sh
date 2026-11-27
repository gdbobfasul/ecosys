#!/usr/bin/env bash
# net-retry.sh — прекъсваемо изчакване между мрежови опити (деплой/sync).
#
# net_wait [SECONDS]  (по подразбиране 15):
#   • На ТЕРМИНАЛ изчаква до SECONDS, но слуша клавиатурата:
#       Ctrl+D (EOF) → спри да опитваш  → връща 2  (повикващият прекъсва цикъла)
#       Enter        → опитай ВЕДНАГА    → връща 1  (пропуска остатъка от чакането)
#       (изтекло време)                  → връща 0  (нов опит)
#   • БЕЗ терминал (пайп/CI) → обикновен sleep → връща 0 (никога не прекъсва само)
#
# Шаблон за ползване в цикъл:
#   while :; do
#       <опит> && break
#       [ "${_NET_MAX:-0}" -gt 0 ] && [ "$ATTEMPT" -ge "${_NET_MAX}" ] && break
#       net_wait 15; [ $? -eq 2 ] && { echo "Прекъснато (Ctrl+D)."; break; }
#   done
net_wait() {
    local secs="${1:-15}" _k rc
    if [ -t 0 ]; then
        IFS= read -r -t "$secs" _k; rc=$?
        [ "$rc" -eq 0 ]   && return 1     # прочетен ред = Enter → веднага
        [ "$rc" -gt 128 ] && return 0     # изтекло време → нов опит
        return 2                           # EOF (Ctrl+D) → отказ
    fi
    sleep "$secs"; return 0
}

# net_probe_tcp HOST PORT [TIMEOUT_SEC]:
#   Бърза проверка „отговаря ли TCP портът" със СОБСТВЕН таймаут (филтриран/офлайн
#   порт може да виси дълго, затова не разчитаме на TCP таймаута на ОС-а).
#   Връща 0 = отворен, 1 = затворен/без отговор до таймаута, 2 = лоши аргументи.
#   Ползва bash /dev/tcp (налично в Git-Bash/Linux); без нужда от nc.
net_probe_tcp() {
    local host="$1" port="$2" to="${3:-4}" pid i=0
    [ -n "$host" ] && [ -n "$port" ] || return 2
    ( exec 3<>"/dev/tcp/${host}/${port}" ) 2>/dev/null &
    pid=$!
    while kill -0 "$pid" 2>/dev/null; do
        sleep 1; i=$((i+1))
        if [ "$i" -ge "$to" ]; then kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; return 1; fi
    done
    wait "$pid"
}
