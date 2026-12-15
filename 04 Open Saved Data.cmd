@echo off
setlocal
set "COMPANION_SAVES=%APPDATA%\Desktop Companion 3D\characters"
if not exist "%COMPANION_SAVES%" mkdir "%COMPANION_SAVES%"
explorer.exe "%COMPANION_SAVES%"
