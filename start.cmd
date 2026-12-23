@rem Version: 1.0251
@echo off
rem Pupikes start menu. Run from this folder (PowerShell needs .\ in front of the name).
cd /d "%~dp0"
set "GITBASH=C:\Program Files\Git\bin\bash.exe"
if not exist "%GITBASH%" set "GITBASH=D:\Git\bin\bash.exe"
"%GITBASH%" ./start %*
