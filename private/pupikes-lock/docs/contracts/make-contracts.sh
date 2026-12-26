#!/usr/bin/env bash
# Version: 1.0252
# Прави всички договори наново с цените от ценовите документи ../12-dokumenta/NN-*.odt → Dogovor-*.odt и .pdf
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; DEST="$HERE/../12-dokumenta"
OUT="$(mktemp -d)"; W="$(cygpath -m "$OUT")"; H="$(cygpath -m "$HERE")"
OO="C:/Program Files (x86)/OpenOffice 4/program"
D="$(cygpath -m "$DEST")"
PYTHONIOENCODING=utf-8 python -I "$H/read-prices.py" "$D" "$W/prices.json"
node "$H/generate-contracts.cjs" "$W" "$W/prices.json" >/dev/null || { echo "ГРЕШКА: договорите НЕ са сменени — поправи документа по-горе и пусни пак"; exit 1; }
PYTHONIOENCODING=utf-8 python -I "$H/html2odt.py" "$W"
(cd "$OO" && PYTHONPATH="$OO" URE_BOOTSTRAP="vnd.sun.star.pathname:$OO/fundamental.ini" ./python.exe "$H/odt2pdf.py" "$W" "$W/pdf" "$W/profile")
n=$(ls "$OUT"/Dogovor-*.odt | wc -l); p=$(ls "$OUT"/pdf/Dogovor-*.pdf | wc -l)
[ "$n" = "$p" ] || { echo "ГРЕШКА: $n odt, но $p pdf — нищо не е копирано"; exit 1; }
cp "$OUT"/Dogovor-*.odt "$DEST/"; cp "$OUT"/pdf/Dogovor-*.pdf "$DEST/pdf/"
echo "Готово: $n договора (.odt и .pdf) в docs/12-dokumenta"
