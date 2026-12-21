@echo off
chcp 65001 >nul
title Aluma + Shahaf bridge (local)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed. Install it from https://nodejs.org (LTS^), then run this file again.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing (first time only^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo npm install failed. & pause & exit /b 1 )
)
echo.
echo The Shahaf bridge is starting. Keep this window open; close it to stop.
echo.
node src/server.js --open
pause
