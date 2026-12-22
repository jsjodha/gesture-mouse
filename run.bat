@echo off
title Aegis Mouse Daemon Launcher
color 0B
echo ============================================================
echo   AEGIS MOUSE: NATIVE WINDOWS OS CONTROLLER LAUNCHER
echo ============================================================
echo.
echo [*] Checking and installing Python dependencies...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo [!] ERROR: Python 3.10+ was not found on PATH.
    echo     Install Python from https://www.python.org/downloads/ and check "Add Python to PATH".
    echo.
    pause
    exit /b 1
)

python -m pip install --upgrade pip
python -m pip install -r requirements.txt

if %errorlevel% neq 0 (
    echo.
    echo [!] ERROR: Dependency installation failed.
    echo     Please inspect the pip output above and retry.
    echo.
    pause
    exit /b 1
) else (
    echo.
    echo [*] Python dependencies verified successfully!
)

echo.
echo [*] Launching Aegis Mouse Daemon...
echo     NOTE: Press 'q' on the OpenCV skeletal tracking window to stop.
echo.
python daemon.py
echo.
echo [*] Daemon stopped safely.
pause
