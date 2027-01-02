@echo off
rem Version: 1.0253
chcp 65001 >nul
cd /d "%~dp0"
title II - prevodi
node deploy-scripts\prevod-chaka.mjs X:\II-temp
pause
