$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

if (-not (Test-Path (Join-Path $ScriptDir "dist\index.html"))) {
  Write-Host "Building NETVISION PRO production bundle..." -ForegroundColor Cyan
  npm run build
}

$env:NODE_ENV = "production"
$env:PORT = "3000"

$proc = Start-Process -FilePath "npx.cmd" -ArgumentList "tsx", "server.ts" -WorkingDirectory $ScriptDir -PassThru -WindowStyle Hidden

Start-Sleep -Seconds 2
$url = "http://localhost:3000"

# Launch in standalone desktop app mode using Edge or Chrome if available
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"

if (Test-Path $edge) {
  Start-Process -FilePath $edge -ArgumentList "--app=$url"
} elseif (Test-Path $chrome) {
  Start-Process -FilePath $chrome -ArgumentList "--app=$url"
} else {
  Start-Process $url
}

Write-Host "NETVISION PRO is running at $url (PID $($proc.Id)). Press Enter to stop the server." -ForegroundColor Green
Read-Host | Out-Null
if (-not $proc.HasExited) {
  Stop-Process -Id $proc.Id -Force
}
