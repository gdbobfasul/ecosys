@echo off
REM Разговор със СТАНДАРТНИЯ ИИ (с цензура, qwen3.5:9b) — стандартен Ollama (порт 11434).
set OLLAMA_HOST=127.0.0.1:11434
echo Стандартен ИИ (qwen3.5:9b). Пиши. За изход: /bye
"%LOCALAPPDATA%\Programs\Ollama\ollama.exe" run qwen3.5:9b
pause
