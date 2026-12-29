@echo off
rem Version: 1.0253
chcp 65001 >nul
cd /d "%~dp0"
title II - uroci
node deploy-scripts\ii-uroci.mjs X:\II-temp
pause
