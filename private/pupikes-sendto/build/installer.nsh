; PupikesSendTo — авто-старт при ИНСТАЛИРАНЕ.
; При инсталиране записваме Run-ключа към ИНСТАЛИРАНОТО .exe, за да има инсталираната версия
; приоритет над portable: след инсталиране Windows винаги пуска инсталираната версия при вход,
; дори да не е отваряна още. (Portable си връща автостарта, ако го пуснеш веднъж.)
; При деинсталиране чистим ключа.
!define PL_OWN
!include "${PROJECT_DIR}\electron\pupikes-updater\setup.nsh"      ; ясен край: инсталирана ли е
; Програмата се казваше PupikesSendTo. Старата се затваря, а след ъпдейта новата се пуска, за да не остане
; компютърът без нея: старият ъпдейтър търси файла със старото име.
!ifndef BUILD_UNINSTALLER
  Var stOld
!endif
!macro customInit
  StrCpy $stOld ""
  ${If} ${FileExists} "$LOCALAPPDATA\Programs\pupikes-sendto\PupikesSendTo.exe"
    StrCpy $stOld "1"
    nsExec::Exec '"$SYSDIR\taskkill.exe" /f /im "PupikesSendTo.exe"'
    Pop $R0
    Sleep 1000
  ${EndIf}
!macroend
!macro customInstall
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesSendTo" "$\"$INSTDIR\${APP_EXECUTABLE_FILENAME}$\""
  ${If} $stOld == "1"
  ${AndIf} ${Silent}
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  ${EndIf}
  !insertmacro plInstalled
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesSendTo"
  !insertmacro plRemoved
!macroend
