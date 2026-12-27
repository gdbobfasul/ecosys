@echo off
rem Version: 1.0252
rem Shows and changes the two login passwords of Pupikes-Club-Manager-admin (private\configs\.env)
chcp 65001 >nul
cd /d "%~dp0"
node deploy-scripts\club-passwords.mjs
set RC=%ERRORLEVEL%
if defined KCY_NO_PAUSE exit /b %RC%
echo.
pause
exit /b %RC%
