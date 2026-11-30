@echo off
REM Разговор с НЕЦЕНЗУРИРАНИЯ ИИ (dolphin-mixtral:8x7b) от тази папка (порт 11435).
set "OLLAMA_MODELS=%~dp0"
set OLLAMA_HOST=127.0.0.1:11435
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
powershell -NoProfile -Command "if(-not (Test-NetConnection 127.0.0.1 -Port 11435 -WarningAction SilentlyContinue).TcpTestSucceeded){Start-Process -WindowStyle Minimized '%~dp0start-uncensored-ollama.cmd'; Start-Sleep 5}"
echo Нецензуриран ИИ (dolphin-mixtral:8x7b). Пиши. За изход: /bye
"%OLLAMA_EXE%" run dolphin-mixtral:8x7b
pause
