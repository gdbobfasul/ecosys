@echo off
rem Version: 1.0252
rem Translates the club lessons (resumable). No argument = all languages; or: PREVEDI-UROCITE.cmd ru ky en
chcp 65001 >nul
cd /d "%~dp0"
set L=%*
if "%L%"=="" set L=all
node deploy-scripts\translate-lessons.mjs %L%
set RC=%ERRORLEVEL%
if defined KCY_NO_PAUSE exit /b %RC%
echo.
pause
exit /b %RC%
