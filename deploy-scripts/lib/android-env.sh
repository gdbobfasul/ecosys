# Version: 1.0251
# Android среда за билд: проверява Java 17+ и Android SDK; ако нещо липсва, предлага да го инсталира
# (install-mobile-env.sh --auto) и продължава В СЪЩИЯ прозорец, без нов терминал. Source-ва се от менюто.

_machine_env() { powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('$1','Machine')" </dev/null 2>/dev/null | tr -d '\r'; }

# Зарежда JAVA_HOME/ANDROID_HOME от Windows и попълва ANDROID_MISSING (празно = всичко е налице).
load_android_env() {
  local jh ah sdk major
  ANDROID_MISSING=""
  jh="${JAVA_HOME:-$(_machine_env JAVA_HOME)}"
  if [ -n "$jh" ] && [ -e "$(cygpath -u "$jh")/bin/java.exe" ]; then
    export JAVA_HOME="$jh"; case ":$PATH:" in *":$(cygpath -u "$jh")/bin:"*) ;; *) export PATH="$(cygpath -u "$jh")/bin:$PATH" ;; esac
  fi
  major="$(java -version 2>&1 </dev/null | head -1 | grep -oE '[0-9]+' | head -1)"
  [ "${major:-0}" -ge 17 ] 2>/dev/null || ANDROID_MISSING="Java 17"
  ah="${ANDROID_HOME:-$(_machine_env ANDROID_HOME)}"; sdk=""
  [ -n "$ah" ] && sdk="$(cygpath -u "$ah")"
  if [ -n "$sdk" ] && ls -d "$sdk"/platforms/android-* >/dev/null 2>&1 && ls -d "$sdk"/build-tools/* >/dev/null 2>&1; then
    export ANDROID_HOME="$ah" ANDROID_SDK_ROOT="$ah"
  else
    ANDROID_MISSING="${ANDROID_MISSING:+$ANDROID_MISSING, }Android SDK"
  fi
  [ -z "$ANDROID_MISSING" ]
}

# 0 = средата е готова; 1 = липсва и не е инсталирана.
ensure_android_env() {
  local a
  load_android_env && { echo -e "  ${GREEN}✓ Java и Android SDK са налице${NC}"; return 0; }
  echo -e "  ${YELLOW}За билд липсва: ${ANDROID_MISSING}${NC}"
  read -p "  Да го инсталирам ли сега? Тегли няколко GB. [Y/n]: " a || a=n   # няма вход = отказ, не „да“
  case "$a" in n|N|н|Н) echo "  Отказано — без това не може да се билдва."; return 1 ;; esac
  bash "$SCRIPT_DIR/install-mobile-env.sh" --auto
  load_android_env && { echo -e "  ${GREEN}✓ Готово — продължавам${NC}"; return 0; }
  echo -e "  ${RED}✗ Още липсва: ${ANDROID_MISSING}. Виж лога: %USERPROFILE%\\\\kcy-mobile-install.log${NC}"
  return 1
}
