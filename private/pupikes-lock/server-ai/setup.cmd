@echo off
setlocal
REM ============================================================================
REM  Pupikes-Club-Manager — провизиране на СЪРВЪРНИЯ ИИ (оцелява преинсталиране — в git).
REM  Слага нецензуриран модел в ОТДЕЛНА Ollama инстанция (порт 11435), без да пипа
REM  стандартните модели на C: (порт 11434). Пуска се от меню т.99 опция 4.
REM  Употреба: setup.cmd [ПАПКА] [МОДЕЛ]   (по подр. E:\uncensored  dolphin-mixtral:8x7b)
REM ============================================================================
set "DIR=%~1"
if "%DIR%"=="" set "DIR=E:\uncensored"
set "MODEL=%~2"
if "%MODEL%"=="" set "MODEL=dolphin-mixtral:8x7b"
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"

echo === Pupikes-Club-Manager: сървърен ИИ  папка=%DIR%  модел=%MODEL% ===
if not exist "%OLLAMA_EXE%" (
  echo ! Ollama липсва. Инсталирай от https://ollama.com (или през пренос-бота), после пусни пак.
  exit /b 1
)
if not exist "%DIR%" mkdir "%DIR%"

REM Копирай помощните скриптове (каноничните са в git, тук → работната папка)
copy /Y "%~dp0start-uncensored-ollama.cmd" "%DIR%\" >nul
copy /Y "%~dp0chat-uncensored.cmd" "%DIR%\" >nul
copy /Y "%~dp0chat-censored.cmd" "%DIR%\" >nul
echo Помощните скриптове са в %DIR%.

REM Пусни изолираната инстанция (11435), ако не върви
powershell -NoProfile -Command "if(-not (Test-NetConnection 127.0.0.1 -Port 11435 -WarningAction SilentlyContinue).TcpTestSucceeded){Start-Process -WindowStyle Minimized '%DIR%\start-uncensored-ollama.cmd'; Start-Sleep 6}"

set OLLAMA_HOST=127.0.0.1:11435
set "OLLAMA_MODELS=%DIR%"
echo Теглене на модела (еднократно, голямо — може да отнеме време)...
"%OLLAMA_EXE%" pull %MODEL%
if errorlevel 1 ( echo ! Тегленето се провали. Провери интернет/диск и пусни пак. & exit /b 1 )

echo.
echo === ГОТОВО ===
echo Превключване: в Pupikes-Club-Manager мастера → бутон "ИИ"; или chat-uncensored.cmd / chat-censored.cmd в %DIR%.
endlocal
