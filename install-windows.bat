@echo off
setlocal
echo ============================================================================
echo  NETVISION PRO — Windows Setup & Dependency Installer
echo ============================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js 22+ is required. Download from https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=v." %%a in ('node -v') do set NODE_MAJOR=%%a
echo [INFO] Detected Node.js version:
node -v

echo [STEP 1/3] Installing npm dependencies...
call npm install
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo [STEP 2/3] Building production frontend bundle...
call npm run build
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

echo [STEP 3/3] Checking Nmap availability (optional, native fallback included)...
where nmap >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  nmap --version
) else (
  if exist "C:\Program Files (x86)\Nmap\nmap.exe" (
    echo [INFO] Found Nmap at C:\Program Files (x86)\Nmap\nmap.exe
  ) else (
    echo [INFO] Nmap not detected. You can download it from https://nmap.org/download.html
  )
)

echo.
echo [SUCCESS] NETVISION PRO is installed and built.
echo Run start-windows.bat (or PowerShell Start-NetVisionPro.ps1) to launch.
pause
