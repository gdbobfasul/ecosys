#!/usr/bin/env bash
# Version: 1.0252
# eta.sh — „колко остава" за дългите точки (112, 113): процент, оставащо време и час на края.
# Показва ред при всяка нова стъпка и същото в ЗАГЛАВИЕТО на прозореца (само се обновява, не разваля екрана).
# Помни колко е траяла всяка стъпка миналия път (private/bug-bot/timings/<точка>.tsv) и смята по това; ако днес
# компютърът или интернетът е по-бавен, оценката се премества според вече минатото.
#   eta_start 97            → начало; планът идва от stdin (eta_start 97 < <(…), НЕ през тръба — тя е под-процес): ключ<TAB>секунди по подразбиране[<TAB>=]   („=" → не гледай миналия път)
#   eta_add                 → още стъпки (stdin, същият вид)
#   eta_step ключ "текст"   → започва стъпката (предишната е свършила); с „-" вместо текст не печата, а оставя реда в $ETA_LINE
#   eta_skip ключ           → няма да се прави (вече е готова)
#   eta_end                 → край
# Под-скриптовете ползват същия файл през KCY_ETA; без него всичко тук мълчи.
ETA_DIR="${ETA_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/private/bug-bot/timings}"

_eta_human() { local m=$(( ($1 + 30) / 60 )); if [ "$m" -ge 60 ]; then echo "около $((m/60)) ч $((m%60)) мин"; elif [ "$m" -ge 1 ]; then echo "около $m мин"; else echo "под минута"; fi; }
# → „процент оставащи_секунди познати(0/1)". Познати = поне половината време е мерено, не предположено.
_eta_calc() {
    awk -F'\t' -v now="$(date +%s)" '
        $1=="H"{h[$2]=$3; c=$2; sub(/:.*/,"",c); cs[c]+=$3; cn[c]++; next}
        $1=="P"{n++; k[n]=$2; e[$2]=$3; f[$2]=$4; next}
        $1=="S"{ if(cur!=""){d[cur]=1; act+=$2-t0; aexp[cur]=1}; cur=$3; t0=$2; next}
        $1=="X"{d[$2]=1; skip[$2]=1; next}
        END{ for(i=1;i<=n;i++){ q=k[i]; if(q in seen)continue; seen[q]=1; c=q; sub(/:.*/,"",c)
                v=e[q]; ok=(f[q]=="="); if(!ok&&(q in h)){v=h[q];ok=1} else if(!ok&&cn[c]>2){v=cs[c]/cn[c];ok=1}
                if(q in skip)continue
                if(ok)kn+=v; all+=v
                if(q in d){done+=v} else if(q==cur){ce=v} else rest+=v }
             r=(act+120)/(done+120); if(r<0.4)r=0.4; if(r>4)r=4
             el=(cur!="")?now-t0:0; cl=ce*r-el; m=ce*r*0.1; if(cl<m)cl=m; if(ce==0)cl=0
             left=cl+rest*r; past=act+el; p=(past+left>0)?100*past/(past+left):0; if(p>99)p=99
             printf "%d %d %d\n", p, left, (all>0&&kn*2>=all) }' "$KCY_ETA"
}
_eta_text() {
    local p l k; read -r p l k < <(_eta_calc)
    if [ "$k" = 1 ]; then echo "${p}% · остават $(_eta_human "$l") · край към $(date -d "@$(( $(date +%s) + l ))" +%H:%M)"
    else echo "${p}% · остават $(_eta_human "$l") (грубо — още не съм мерил тези стъпки)"; fi
}
_eta_title() { { printf '\033]0;%s\007' "$1" > /dev/tty; } 2>/dev/null; return 0; }

_eta_save() {   # <live> <tsv>
    # Новите времена заместват старите; „=" стъпките (качените файлове) не се помнят поотделно.
    awk -F'\t' '$1=="H"{v[$2]=$3} $1=="P"{if($4!="=")p[$2]=1} $1=="S"{if(c!=""&&(c in p))v[c]=$2-t; c=$3; t=$2} END{for(q in v)print q"\t"v[q]}' "$1" | sort > "$2.new" && mv -f "$2.new" "$2"
}
eta_start() {
    [ -n "${KCY_ETA:-}" ] && return 0          # вътре в друга точка → нейното броене важи
    mkdir -p "$ETA_DIR"; ETA_OWNER=$$; ETA_NAME="$1"; export KCY_ETA="$ETA_DIR/$1.live"
    [ -f "$KCY_ETA" ] && _eta_save "$KCY_ETA" "$ETA_DIR/$1.tsv"      # прекъснато пускане: измереното до там не се губи
    { [ -f "$ETA_DIR/$1.tsv" ] && sed $'s/^/H\t/' "$ETA_DIR/$1.tsv"; sed $'s/^/P\t/'; } > "$KCY_ETA"
    export KCY_PROGRESS_ACTIVE=1               # вътрешните броячи (progress.sh) да не показват свои 100%
    ( while kill -0 "$ETA_OWNER" 2>/dev/null && [ -f "$KCY_ETA" ]; do _eta_title "$ETA_NAME · $(_eta_text)"; sleep 15; done ) >/dev/null 2>&1 &
    ETA_TICK=$!
}
eta_add() {
    [ -f "${KCY_ETA:-}" ] || { cat >/dev/null; return 0; }
    sed $'s/^/P\t/' >> "$KCY_ETA"
}
eta_step() {
    ETA_LINE=""; [ -f "${KCY_ETA:-}" ] || return 0
    printf 'S\t%s\t%s\n' "$(date +%s)" "$1" >> "$KCY_ETA"
    local x; x="$(_eta_text)"; _eta_title "$(basename "$KCY_ETA" .live) · $x"
    ETA_LINE="$x"; [ "${2:-}" = - ] && return 0
    echo -e "  \033[0;36m⏱ ${x}${2:+ · сега: $2}\033[0m"
}
eta_skip() { [ -f "${KCY_ETA:-}" ] || return 0; printf 'X\t%s\n' "$1" >> "$KCY_ETA"; }
eta_end() {
    [ -n "${KCY_ETA:-}" ] && [ "${ETA_OWNER:-}" = "$$" ] || return 0
    local tsv="${KCY_ETA%.live}.tsv" tot
    printf 'S\t%s\t\n' "$(date +%s)" >> "$KCY_ETA"
    _eta_save "$KCY_ETA" "$tsv"
    tot="$(awk -F'\t' '$1=="S"{if(!a)a=$2; b=$2} END{print b-a}' "$KCY_ETA")"
    kill "$ETA_TICK" 2>/dev/null; rm -f "$KCY_ETA"
    echo -e "  \033[0;32m⏱ общо време: $(_eta_human "$tot")\033[0m"; _eta_title "Pupikes · точка $ETA_NAME приключи"
    unset KCY_ETA KCY_PROGRESS_ACTIVE
}
