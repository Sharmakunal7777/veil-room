@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or later and reopen this launcher.
  pause
  exit /b 1
)
if not exist "node_modules\sql.js\dist\sql-wasm.wasm" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
node scripts/start-local.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Veil Room could not start. Check the error above.
pause
exit /b 1
