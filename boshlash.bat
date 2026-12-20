@echo off
cd /d "%~dp0"
title Navbat
where node >nul 2>nul || (echo Node.js topilmadi. nodejs.org saytidan o'rnating. & pause & exit /b 1)
if not exist node_modules\wrangler call npm install
call npm run setup >nul
echo.
echo Boshqaruv paneli: http://admin.localhost:8787
echo Parol (SUPER_PASSWORD):
findstr SUPER_PASSWORD .dev.vars
echo.
start /b cmd /c "ping -n 15 127.0.0.1 >nul & start http://admin.localhost:8787"
set CI=1
call npm run dev
pause
