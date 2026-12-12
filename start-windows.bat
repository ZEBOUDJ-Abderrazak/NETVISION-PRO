@echo off
setlocal
echo Starting NETVISION PRO Desktop Console...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-NetVisionPro.ps1"
