@echo off
title CRGST - Launcher
echo Starting CRGST Next.js application...
echo.
echo Make sure XAMPP MySQL (port 3306) is running.
echo.
if not exist "%~dp0.env.local" (
  echo Missing .env.local. Copy .env.example to .env.local and configure MySQL, SMTP, and provider credentials.
  pause
  exit /b 1
)

start "CRGST Next.js (3000)" cmd /k "cd /d ""%~dp0"" && npm.cmd run dev"
echo.
echo Next.js URL: http://localhost:3000
echo Configure an HTTPS tunnel to port 3000 when provider webhooks are needed.
pause
