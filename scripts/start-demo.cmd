@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0\.."
set "ROOT_DIR=%CD%"

echo ============================================================
echo   DiplomaChain - Local Demo Launcher
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  exit /b 1
)

if not exist "%ROOT_DIR%\node_modules" (
  echo [1/5] Installing root dependencies...
  call npm install --legacy-peer-deps
  if errorlevel 1 exit /b 1
)
if not exist "%ROOT_DIR%\backend\node_modules" (
  echo [1/5] Installing backend dependencies...
  pushd "%ROOT_DIR%\backend"
  call npm install
  if errorlevel 1 ( popd & exit /b 1 )
  popd
)
if not exist "%ROOT_DIR%\frontend\node_modules" (
  echo [1/5] Installing frontend dependencies...
  pushd "%ROOT_DIR%\frontend"
  call npm install
  if errorlevel 1 ( popd & exit /b 1 )
  popd
)

echo [1/5] Starting local Hardhat node on http://127.0.0.1:8545 ...
start "DiplomaChain - Hardhat Node" /min /d "%ROOT_DIR%" cmd /c "npx hardhat node > hardhat-node.log 2>&1"

set /a TRIES=0
:wait_node
netstat -ano | findstr "127.0.0.1:8545" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 goto node_ready
set /a TRIES+=1
if %TRIES% GEQ 30 (
  echo [ERROR] Hardhat node failed to start. Check hardhat-node.log.
  goto cleanup
)
ping 127.0.0.1 -n 2 >nul
goto wait_node

:node_ready
echo [2/5] Deploying DiplomaRegistry contract...
call npm run deploy:local
if errorlevel 1 goto cleanup

echo [3/5] Seeding sample diplomas and off-chain storage...
call npm run seed:local
if errorlevel 1 goto cleanup

echo [4/5] Starting off-chain backend on http://localhost:4000 ...
start "DiplomaChain - Backend" /min /d "%ROOT_DIR%\backend" cmd /c "npm start > ..\backend.log 2>&1"

set /a TRIES=0
:wait_backend
netstat -ano | findstr ":4000" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 goto backend_ready
set /a TRIES+=1
if %TRIES% GEQ 20 (
  echo [ERROR] Backend failed to start. Check backend.log.
  goto cleanup
)
ping 127.0.0.1 -n 2 >nul
goto wait_backend

:backend_ready
echo [5/5] Starting frontend dApp on http://127.0.0.1:5173 ...
echo.
echo Services running:
echo   - Hardhat RPC : http://127.0.0.1:8545  (log: hardhat-node.log)
echo   - Backend API : http://localhost:4000/api/health  (log: backend.log)
echo   - Frontend    : http://127.0.0.1:5173
echo.
echo Close this window or press Ctrl+C (then N) to stop all services.
echo.

pushd "%ROOT_DIR%\frontend"
call npm run dev
popd

:cleanup
echo.
echo Stopping DiplomaChain background services...
taskkill /FI "WINDOWTITLE eq DiplomaChain - Hardhat Node*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq DiplomaChain - Backend*" /T /F >nul 2>&1
endlocal
