; PupikesSendTo — авто-старт при ИНСТАЛИРАНЕ.
; При инсталиране записваме Run-ключа към ИНСТАЛИРАНОТО .exe, за да има инсталираната версия
; приоритет над portable: след инсталиране Windows винаги пуска инсталираната версия при вход,
; дори да не е отваряна още. (Portable си връща автостарта, ако го пуснеш веднъж.)
; При деинсталиране чистим ключа.
!define PL_OWN
!include "${PROJECT_DIR}\electron\pupikes-updater\setup.nsh"      ; ясен край: инсталирана ли е
!macro customInstall
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesSendTo" "$\"$INSTDIR\${APP_EXECUTABLE_FILENAME}$\""
  !insertmacro plInstalled
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesSendTo"
  !insertmacro plRemoved
!macroend
