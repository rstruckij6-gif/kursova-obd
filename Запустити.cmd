@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Потрібно встановити Node.js 24 LTS з https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules\@nestjs\core (
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node --use-system-ca scripts\start.ts
pause
