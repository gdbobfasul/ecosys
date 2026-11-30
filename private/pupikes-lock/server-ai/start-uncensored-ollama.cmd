@echo off
REM ── Изолиран Ollama за НЕЦЕНЗУРИРАНИТЕ модели (съхранявани в ТАЗИ папка) ──
REM Върви на порт 11435, отделно от стандартния Ollama (11434). Остави прозореца отворен.
set "OLLAMA_MODELS=%~dp0"
set OLLAMA_HOST=127.0.0.1:11435
echo Нецензуриран Ollama: модели=%OLLAMA_MODELS%  адрес=%OLLAMA_HOST%
"%LOCALAPPDATA%\Programs\Ollama\ollama.exe" serve
