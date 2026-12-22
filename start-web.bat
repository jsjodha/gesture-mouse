@echo off
title Aegis Mouse Web Server Launcher
color 0A
echo ============================================================
echo   AEGIS MOUSE: GLASSMORPHIC WEB INTERFACE LAUNCHER
echo ============================================================
echo.
echo [*] Launching local HTTP server for localhost loading...
echo.
npx -y http-server -p 8080
echo.
pause
