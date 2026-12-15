@echo off
setlocal
cd /d "%~dp0app" || exit /b 1
where node.exe >nul 2>&1 || goto no_node
node -e "for(const p of Object.keys(require('./package.json').dependencies))require.resolve(p);require('koffi');require('esbuild').transformSync('')" >nul 2>&1
if errorlevel 1 (
  where npm.cmd >nul 2>&1 || goto no_node
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "node_modules\electron\dist\electron.exe" (
  node node_modules\electron\install.js
  if errorlevel 1 goto failed
)
node -e "const fs=require('fs');const time=f=>fs.statSync(f).mtimeMs;if(!fs.existsSync('avatar.js')||fs.readdirSync('.').some(f=>f.endsWith('.js')&&time(f)>time('avatar.js')))require('esbuild').buildSync({entryPoints:['stage.js'],bundle:true,outfile:'avatar.js'})"
if errorlevel 1 goto failed
if not exist "Peak.exe" goto audio
if exist "Song.exe" goto launch
:audio
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%CD%\build-audio.ps1"
if errorlevel 1 goto failed
:launch
if /i "%~1"=="--smoke" (
  "node_modules\electron\dist\electron.exe" . --smoke
  exit /b
)
start "" "node_modules\electron\dist\electron.exe" . %*
exit /b
:no_node
echo Install Node.js LTS with npm, then run this file again.
:failed
echo Desktop Companion 3D did not start. See README.md.
if /i not "%~1"=="--smoke" pause
exit /b 1