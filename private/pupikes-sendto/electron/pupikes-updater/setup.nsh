; Version: 1.0253
; Ясен край на инсталирането и деинсталирането на програмите Pupikes. При тихо пускане (/S: ъпдейт, Pupikes-Manager) няма прозорци.
; МАСТЕР: app-shared/installer. deploy-scripts/desktop-prebuild.cjs го копира до ъпдейтъра на програмата; копията не се редактират.
; Програма със свои стъпки (Desk, SendTo, Manager): преди include слага „!define PL_OWN“ и сама вика plInstalled и plRemoved последни.
!define PL_TOP "MB_OK|MB_TOPMOST|MB_SETFOREGROUND"

!ifndef BUILD_UNINSTALLER
  Var plDone
  Function .onGUIEnd        ; прозорецът се затваря, а краят не е стигнат
    StrCmp $plDone "1" +2
    MessageBox ${PL_TOP}|MB_ICONSTOP "${PRODUCT_NAME} НЕ Е инсталирана.$\r$\n$\r$\nПусни инсталатора още веднъж.$\r$\n$\r$\nПрограмма НЕ установлена. Запустите установщик ещё раз."
  FunctionEnd
!endif

; Пита програмата може ли да се махне; изход 3 = не.
!macro plAsk BG RU
    ${IfNot} ${isUpdated}
    ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ClearErrors
      ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --uninstall-check' $R0
      ${If} $R0 == 3
        MessageBox ${PL_TOP}|MB_ICONSTOP "${PRODUCT_NAME} НЕ Е деинсталирана: ${BG}.$\r$\n$\r$\nПрограмма НЕ удалена: ${RU}."
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
!macroend

; Стандартната проверка не затваряше отворената програма и половината файлове оставаха. Първо се затваря нормално (да си запише данните), после насила.
!macro customCheckAppRunning
  !ifdef BUILD_UNINSTALLER
  !if "${PRODUCT_NAME}" == "Pupikes-Club-Client-office"        ; компютър в залата се освобождава само с кода му (shared/uninstall-check.cjs)
    !insertmacro plAsk "трябва кодът на този компютър от администратора" "нужен код этого компьютера от администратора"
  !endif
  !if "${PRODUCT_NAME}" == "Pupikes-Club-Client-home"          ; вкъщи — с паролата на курсиста
    !insertmacro plAsk "трябва паролата, с която влизаш в уроците" "нужен пароль, с которым вы входите в уроки"
  !endif
  !endif
  Push $R0
  Push $R1
  Push $R2
  ; Инсталаторите в Pupikes-Manager се казват като самата програма: без този номер инсталаторът затваря и себе си.
  System::Call 'kernel32::GetCurrentProcessId() i .R2'
  StrCpy $R1 0
  ; Клиентът на клуба пуска Install-n-Learn пак до 5 секунди след затварянето и старите файлове оставаха заети.
  ; Първо се сменя името на .exe (може и докато работи), за да няма какво да пусне; после се затваря.
  !ifndef BUILD_UNINSTALLER
  !if "${PRODUCT_NAME}" == "Pupikes-Install-n-Learn"
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}.old"
      Rename "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}.old"
      ClearErrors
    ${EndIf}
  !endif
  !endif
  ${Do}
    nsExec::Exec '"$SYSDIR\cmd.exe" /c ""$SYSDIR\tasklist.exe" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FI "PID ne $R2" /FO csv /NH | "$SYSDIR\find.exe" /i "${APP_EXECUTABLE_FILENAME}""'
    Pop $R0
    ${If} $R0 != 0
      ${ExitDo}
    ${EndIf}
    ${If} $R1 >= 10
      !ifdef BUILD_UNINSTALLER
        MessageBox ${PL_TOP}|MB_ICONSTOP "${PRODUCT_NAME} НЕ Е деинсталирана: програмата още работи и не може да се затвори.$\r$\n$\r$\nРестартирай компютъра и опитай пак.$\r$\n$\r$\nПрограмма НЕ удалена. Перезагрузите компьютер и повторите." /SD IDOK
      !endif
      SetErrorLevel 2
      Quit
    ${EndIf}
    ${If} $R1 < 3
      nsExec::Exec '"$SYSDIR\taskkill.exe" /FI "PID ne $R2" /im "${APP_EXECUTABLE_FILENAME}"'
    ${Else}
      nsExec::Exec '"$SYSDIR\taskkill.exe" /f /FI "PID ne $R2" /im "${APP_EXECUTABLE_FILENAME}"'
    ${EndIf}
    Pop $R0
    Sleep 1000
    IntOp $R1 $R1 + 1
  ${Loop}
  Pop $R2
  Pop $R1
  Pop $R0
!macroend

; Старата версия не се махна: при тихо пускане няма прозорец, който да чака някой да го натисне, а само код за грешка.
!macro plOldFailed
  IfErrors 0 +3
  DetailPrint "Старият деинсталатор не тръгна."
  Return
  ${If} $R0 != 0
    MessageBox ${PL_TOP}|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend
!ifndef BUILD_UNINSTALLER
!macro customUnInstallCheck
  !insertmacro plOldFailed
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro plOldFailed
!macroend
!endif

!macro plInstalled
  ${IfNot} ${Silent}
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${AndIf} ${FileExists} "$INSTDIR\resources\app.asar"
      StrCpy $plDone "1"
      MessageBox ${PL_TOP}|MB_ICONINFORMATION "${PRODUCT_NAME} ${VERSION} Е ИНСТАЛИРАНА успешно.$\r$\n$\r$\nНатисни ОК и програмата се отваря. После я пускаш от иконата на работния плот.$\r$\n$\r$\nПрограмма установлена. Нажмите ОК, и она откроется."
    ${Else}
      Quit
    ${EndIf}
  ${EndIf}
!macroend

!macro plRemoved
  ${IfNot} ${isUpdated}
    SetOutPath $TEMP                                         ; иначе самата папка е заета от деинсталатора
    StrCpy $R1 0
    ${DoWhile} ${FileExists} "$INSTDIR\*.*"
      ${If} $R1 >= 10
        ${ExitDo}
      ${EndIf}
      RMDir /r "$INSTDIR"
      IntOp $R1 $R1 + 1
      Sleep 500
    ${Loop}
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "/S" $R1
    ${If} ${Errors}                                          ; без /S = човек го е пуснал
      ${If} ${FileExists} "$INSTDIR\*.*"
        MessageBox ${PL_TOP}|MB_ICONEXCLAMATION "${PRODUCT_NAME} е деинсталирана, но НЕ НАПЪЛНО: останаха заети файлове в$\r$\n$INSTDIR$\r$\n$\r$\nРестартирай компютъра и изтрий тази папка.$\r$\n$\r$\nПрограмма удалена не полностью: перезагрузите компьютер и удалите эту папку."
      ${Else}
        MessageBox ${PL_TOP}|MB_ICONINFORMATION "${PRODUCT_NAME} Е ДЕИНСТАЛИРАНА успешно.$\r$\n$\r$\nДанните ѝ (записи и настройки) са запазени и ще са тук, ако я инсталираш пак.$\r$\n$\r$\nПрограмма удалена. Данные сохранены."
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!ifndef PL_OWN
!macro customInstall
  !insertmacro plInstalled
!macroend
!macro customUnInstall
  !insertmacro plRemoved
!macroend
!endif
