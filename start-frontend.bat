@echo off
echo ========================================================
echo   CampusFlow - Starting Frontend Development Server
echo ========================================================
echo.
cd /d "%~dp0\web"

start http://localhost:3000
npm run dev
pause
