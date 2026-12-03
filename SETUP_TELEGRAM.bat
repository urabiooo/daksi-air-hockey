@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing_node
node -e "const v=process.versions.node.split('.').map(Number); if(v[0]<22||(v[0]===22&&v[1]<13)) process.exit(1)"
if errorlevel 1 goto missing_node
echo Откроется поле для токена. Вставь токен и нажми СОХРАНИТЬ.
echo После сохранения закрой это окно.
node scripts/setup-ui.js
if errorlevel 1 pause
exit /b
:missing_node
echo Нужен Node.js 22.13 или новее. Установи его с https://nodejs.org и повтори запуск.
pause
exit /b 1
