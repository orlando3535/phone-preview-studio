@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 没有找到 Node.js，请先装 Node.js 22 或更高版本：https://nodejs.org
  pause
  exit /b 1
)
echo 正在启动手机预览工坊…
start "" /b cmd /c "timeout /t 2 >nul & start msedge --app=http://127.0.0.1:8900"
node server.mjs
pause
