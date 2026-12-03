@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Установи Node.js 22.13 или новее с https://nodejs.org и повтори запуск.
  pause
  exit /b 1
)
node start.cjs
if errorlevel 1 pause
