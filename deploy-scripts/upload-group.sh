#!/bin/bash
# Version: 1.0253
# Качва на pupikes.app САМО избраните програми (точки 113 и 122). Другите приложения, каталогът, домейните и
# правните страници не се пипат — за тях е точка 8 (целият сайт).
#   upload-group.sh club                       -office, -home, Install-n-Learn и Manager (той ги носи в себе си), и снимките към уроците
#   upload-group.sh manager sendto desk …      изброените: файловете им за компютър и за телефон
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
F=()
setup() { F+=("apk/$1-Setup.exe"); }          # клубът, Install-n-Learn и Manager: само Setup
pc()    { F+=("apk/$1-Setup.exe" "apk/$1-portable.exe"); }
phone() { F+=("apk/other/site/$1-android-release.apk"); }
for a in "$@"; do case "$a" in
    club)            setup Pupikes-Club-Client-office; setup Pupikes-Club-Client-home; setup Pupikes-Install-n-Learn; setup Pupikes-Manager; export KCY_SYNC_CATALOG=1
                     # снимките към уроците: по един пакет за курс, курсистът ги тегли веднъж
                     node deploy-scripts/lesson-pics.mjs || exit 1; for p in apk/lesson-pics-*.pack apk/lesson-pics.json; do [ -s "$p" ] && F+=("$p"); done ;;
    manager)         setup Pupikes-Manager; phone Pupikes-Manager ;;
    sendto)          pc Pupikes-SendTo; phone PupikesSendTo ;;
    desk)            pc Pupikes-Desk; phone Pupikes-Desk ;;
    install-n-learn) setup Pupikes-Install-n-Learn ;;
    organizer)       pc Pupikes-Organizer ;;
    accounting)      setup Pupikes-Accounting ;;
    authenticator)   pc Pupikes-Authenticator ;;
    chat)            pc Pupikes-Chat ;;
    ai)              pc Pupikes-AI ;;
    tools)           pc Pupikes-Tools ;;
    *) echo -e "${RED}✗ непозната програма: $a${NC}"; exit 2 ;;
esac; done
[ "${#F[@]}" -gt 0 ] || { echo "употреба: upload-group.sh club | <програма…>"; exit 2; }
echo ""; echo -e "${CYAN}  Качвам САМО тези файлове на pupikes.app:${NC}"
for f in "${F[@]}"; do [ -s "$f" ] && echo "    ${f##*/}  ($(date -r "$f" '+%d.%m %H:%M'))" || { echo -e "  ${RED}✗ няма ${f##*/} — първо създай инсталаторите${NC}"; exit 1; }; done
# Кодът да не е по-нов от инсталатора: иначе на сайта би отишла старата програма.
export KCY_ONLY_CHANGED=1; unset KCY_REBUILD
same() { node deploy-scripts/built.mjs same "$1" >/dev/null 2>&1; }
OLD=()
for a in "$@"; do case "$a" in
    club)        for k in app:club-clients exe:install-n-learn exe:manager; do same "$k" || OLD+=("${k#*:}"); done ;;
    manager)     same exe:manager || OLD+=("manager"); same app:manager-phone || OLD+=("manager за телефон") ;;
    sendto|desk) same "app:private/pupikes-$a:" || { same "app:private/pupikes-$a:exe" && same "app:private/pupikes-$a:apk"; } || OLD+=("$a") ;;
    *)           same "exe:$a" || OLD+=("$a") ;;
esac; done
if [ "${#OLD[@]}" -gt 0 ]; then
    echo -e "  ${YELLOW}! Кодът е променен, след като са създадени инсталаторите: ${OLD[*]}.${NC}"
    case " $* " in *" club "*) echo "    Първо ги създай наново: точка 111 за клуба, точка 88 за другите." ;; *) echo "    Първо ги създай наново: пак точка 88, избор 1. Точка 111 не е нужна." ;; esac
    read -r -p "  Да кача ли въпреки това готовите? [y/N]: " Q; case "${Q,,}" in y|yes|д|да) ;; *) echo "  Нищо не е качено."; exit 1 ;; esac
fi
[ "${KCY_DRY:-0}" = 1 ] && exit 0
KCY_SYNC_FILES="${F[*]}" KCY_NO_PAUSE=1 KCY_REMOTE_SYNC=/var/www/deploy/deploy-scripts/server/17-sync-apps.sh bash deploy-scripts/sync-apps.sh "$(grep -q ^TARGET_prodts_SERVER .deploy-targets 2>/dev/null && echo prodts || echo prod)" || exit 1
echo ""; echo -e "${CYAN}═══ Какво дава сайтът сега ═══${NC}"
node - "${F[@]}" <<'J'
const fs = require('fs'), path = require('path'), own = JSON.parse(fs.readFileSync('apk/updates.json', 'utf8'));
(async () => {
  const live = await (await fetch('https://pupikes.app/updates.json?t=' + Date.now(), { cache: 'no-store' })).json(); let bad = 0;
  const all = (j) => [...Object.values(j.android || {}), ...Object.values(j.windows || {}).flatMap((w) => ['setup', 'portable'].filter((k) => w[k]).map((k) => ({ version: w.version, ...w[k] })))];
  if (process.argv.includes('apk/lesson-pics.json')) {
    const mine = fs.readFileSync('apk/lesson-pics.json', 'utf8'), r = await fetch('https://pupikes.app/lesson-pics.json?t=' + Date.now(), { cache: 'no-store' }), ok = r.ok && JSON.stringify(await r.json()) === JSON.stringify(JSON.parse(mine)); if (!ok) bad++;
    console.log('  ' + (ok ? '✓' : '✗') + ' снимките към уроците');
    for (const x of Object.values(JSON.parse(mine))) { const h = await fetch('https://pupikes.app/' + x.file, { method: 'HEAD', cache: 'no-store' }), good = h.ok && Number(h.headers.get('content-length')) === x.size; if (!good) bad++; console.log('  ' + (good ? '✓ ' : '✗ ') + x.file + ' ' + (x.size / 1048576).toFixed(1) + ' MB'); }
  }
  for (const f of process.argv.slice(2).filter((x) => !x.includes('lesson-pics')).map((x) => path.basename(x))) {
    const a = all(own).find((x) => x.file === f), b = all(live).find((x) => x.file === f), ok = a && b && a.sha256 === b.sha256; if (!ok) bad++;
    console.log('  ' + (ok ? '✓' : '✗') + ' ' + f + ' ' + (b ? b.version : 'липсва в списъка'));
  }
  if (process.env.KCY_SYNC_CATALOG === '1') for (const v of ['Club-Client-office', 'Club-Client-home', 'Install-n-Learn', 'Manager']) {
    const f = `Pupikes-${v}-portable.exe`, r = await fetch('https://pupikes.app/' + f, { method: 'HEAD', cache: 'no-store' }), gone = [401, 404].includes(r.status) && !all(live).some((x) => x.file === f); if (!gone) bad++;
    console.log('  ' + (gone ? '✓' : '✗') + ' ' + f + (gone ? ' — махнат от сайта' : ' — още е на сайта'));
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('  ✗ сайтът не отговори: ' + e.message); process.exit(1); });
J
RC=$?
[ "$RC" = 0 ] && echo -e "${GREEN}✓ Качени са. На другите компютри: Pupikes-Manager → Ъпдейт → Провери сега → Обнови сега.${NC}" || echo -e "${YELLOW}⚠ Нещо не съвпада — пусни точката пак, продължава оттам.${NC}"
exit "$RC"
