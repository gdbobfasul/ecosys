; Pupikes-Desk — настройки при ИНСТАЛИРАНЕ (NSIS върви с правата на човека, не като администратор).
; 1) Авто-старт на приложението при вход (Run-ключ към инсталираното .exe) — приоритет над portable.
; 2) Услуга за достъп ПРЕДИ login (PupikesDeskSecure, LocalSystem, auto-start) — вдига се още тук, за да
;    работи след всеки рестарт ПРЕДИ вход, без клик и без приложението да е админско при boot.
!define PL_OWN
!include "${PROJECT_DIR}\electron\pupikes-updater\setup.nsh"      ; ясен край: инсталирана ли е
!macro customInstall
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesDesk" "$\"$INSTDIR\${APP_EXECUTABLE_FILENAME}$\""
  ; услуга за екрана за вход и системните прозорци („Искате ли да разрешите…“): слага се само с администраторски права.
  ; Инсталаторът върви без тях → при ръчна инсталация Windows пита веднъж; при тиха (/S, обновяване) не пита нищо.
  Push $R8
  Push $R9
  StrCpy $R8 "$INSTDIR\resources\app.asar.unpacked\electron\service\PupikesDeskService.exe"
  UserInfo::GetAccountType
  Pop $R9
  StrCmp $R9 "Admin" 0 plSvcAsk
    nsExec::Exec '"$R8" --setup'
    Pop $R9
    Goto plSvcEnd
  plSvcAsk:
  IfSilent plSvcEnd 0
    ExecShellWait "runas" "$R8" "--setup" SW_HIDE
  plSvcEnd:
  Pop $R9
  Pop $R8
  ClearErrors
  !insertmacro plInstalled
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PupikesDesk"
  nsExec::Exec 'cmd /c sc stop PupikesDeskSecure'
  nsExec::Exec 'cmd /c sc delete PupikesDeskSecure'
  !insertmacro plRemoved
!macroend
