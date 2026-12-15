@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\autostart.ps1" -Mode Enable
if errorlevel 1 (pause & exit /b 1)
pause
