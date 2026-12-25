@echo off
rem Version: 1.0252
rem Encrypts .env, keystores and the private folder with one password. See docs\ENCRYPTED-VAULTS.md
chcp 65001 >nul
cd /d "%~dp0"
node deploy-scripts\folder-vault.mjs lock keystores "D:\z_wrk\2026-09-26-p"
echo.
pause
