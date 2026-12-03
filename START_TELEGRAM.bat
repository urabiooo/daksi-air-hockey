@echo off
title LEURA 0.15.0 - Telegram
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing_node
node -e "const v=process.versions.node.split('.').map(Number); if(v[0]<22||(v[0]===22&&v[1]<13)) process.exit(1)"
if errorlevel 1 goto missing_node
if not exist ".env" copy /y ".env.example" ".env" >nul
node -e "require('ws');require('ssh2')" >nul 2>nul
if errorlevel 1 (
  echo Первый запуск: установка компонента ws...
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto install_error
)
node --env-file-if-exists=.env scripts/start-telegram-local.js
set "leura_exit=%errorlevel%"
echo.
if not "%leura_exit%"=="0" echo Прочитай причину выше. Подробный журнал: data\telegram-launch.log
pause
exit /b %leura_exit%
:missing_node
echo Нужен Node.js 24: https://nodejs.org/
echo Установи Node.js, затем снова открой START_TELEGRAM.bat.
pause
exit /b 1
:install_error
echo Не удалось загрузить ws. Проверь интернет и повтори запуск.
pause
exit /b 1
