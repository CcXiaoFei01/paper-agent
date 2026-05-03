$ErrorActionPreference = "Stop"

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$title = "Paper Agent Dev Server"
$port = 3000

while (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
  $port += 1
}

$appUrl = "http://localhost:$port"
$serverCommand = "title `"$title`" && cd /d `"$projectDir`" && npm.cmd run dev -- -p $port"

Start-Process -FilePath "cmd.exe" -ArgumentList "/k", $serverCommand -WorkingDirectory $projectDir

Write-Host "Starting Paper Agent on $appUrl ..."

$deadline = (Get-Date).AddMinutes(2)

while ((Get-Date) -lt $deadline) {
  try {
    $response = Invoke-WebRequest -Uri $appUrl -UseBasicParsing -TimeoutSec 2

    if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
      Start-Process $appUrl
      exit 0
    }
  } catch {
    Start-Sleep -Seconds 2
  }
}

Start-Process $appUrl
