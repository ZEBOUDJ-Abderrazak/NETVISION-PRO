@echo off
setlocal
cd /d "%~dp0"
if exist "release\win-unpacked\NETVISION PRO.exe" (
  echo Launching NETVISION PRO Desktop Application...
  start "" "release\win-unpacked\NETVISION PRO.exe"
) else (
  echo Starting NETVISION PRO Electron Desktop Console...
  call npm run desktop
)
