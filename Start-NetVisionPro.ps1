$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

$packagedExe = Join-Path $ScriptDir "release\win-unpacked\NETVISION PRO.exe"
if (Test-Path $packagedExe) {
  Write-Host "Launching NETVISION PRO Desktop Application..." -ForegroundColor Cyan
  Start-Process -FilePath $packagedExe
  exit 0
}

if (-not (Test-Path (Join-Path $ScriptDir "dist\index.html")) -or -not (Test-Path (Join-Path $ScriptDir "dist-server\server.cjs"))) {
  Write-Host "Building NETVISION PRO production bundles..." -ForegroundColor Cyan
  npm run build:all
}

Write-Host "Launching NETVISION PRO via Electron..." -ForegroundColor Cyan
npx.cmd electron .
