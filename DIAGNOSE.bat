@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing_node
where npm >nul 2>nul
if errorlevel 1 goto missing_node
node -e "const v=process.versions.node.split('.').map(Number); if(v[0]<22||(v[0]===22&&v[1]<13)) process.exit(1)"
if errorlevel 1 goto old_node
if not exist ".env" copy /y ".env.example" ".env" >nul
if not exist "node_modules\ws\package.json" (
  echo Первый запуск: установка зависимости из package-lock.json...
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto install_error
)
echo Независимая проверка бота и публичного HTTPS.
echo Проверка с этого компьютера не заменяет запуск на телефоне.
call npm run diagnose
set "leura_exit=%errorlevel%"
echo.
if "%leura_exit%"=="2" echo Открой SETUP_TELEGRAM.bat: там поле для токена и кнопка СОХРАНИТЬ.
if "%leura_exit%"=="1" echo Проверка обнаружила проблему. Причина указана выше.
pause
exit /b %leura_exit%
:missing_node
echo Нужны Node.js 22.13 или новее и npm. Установи Node.js и повтори запуск.
pause
exit /b 1
:old_node
echo Версия Node.js слишком старая. Требуется 22.13 или новее.
pause
exit /b 1
:install_error
echo Не удалось установить зависимость. Проверь интернет и доступ к npm, затем повтори запуск.
pause
exit /b 1
