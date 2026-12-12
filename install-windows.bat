@echo off
setlocal
echo ============================================================================
echo  NETVISION PRO — Windows Setup, Build & Desktop Packaging
echo ============================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js 18.19+ or 22 LTS is required. Download from https://nodejs.org/
  pause
  exit /b 1
)

echo [INFO] Detected Node.js version:
node -v

echo [STEP 1/4] Installing npm dependencies...
call npm install
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo [STEP 2/4] Building production frontend and server bundles...
call npm run build:all
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

echo [STEP 3/4] Running automated real-system verification tests...
call npm test
if %ERRORLEVEL% NEQ 0 (
  echo [WARNING] Some verification checks reported issues. Review output above.
)

echo [STEP 4/4] Checking Nmap availability (optional, native fallback included)...
where nmap >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  nmap --version
) else (
  if exist "C:\Program Files (x86)\Nmap\nmap.exe" (
    echo [INFO] Found Nmap at C:\Program Files ^(x86^)\Nmap\nmap.exe
  ) else if exist "C:\Program Files\Nmap\nmap.exe" (
    echo [INFO] Found Nmap at C:\Program Files\Nmap\nmap.exe
  ) else (
    echo [INFO] Nmap not detected. Official download: https://nmap.org/download.html
  )
)

echo.
echo [SUCCESS] NETVISION PRO is installed and built.
echo Run start-windows.bat to launch the Electron desktop application,
echo or run "npm run dist:win" to build the Windows NSIS installer and portable .exe.
pause
