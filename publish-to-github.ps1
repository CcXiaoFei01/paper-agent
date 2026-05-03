$ErrorActionPreference = "Stop"

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectDir

function Invoke-GitStep {
  param(
    [Parameter(Mandatory = $true)]
    [string]$CommandText,
    [Parameter(Mandatory = $true)]
    [scriptblock]$Action,
    [Parameter(Mandatory = $true)]
    [string]$FailureMessage
  )

  Write-Host $CommandText
  & $Action

  if ($LASTEXITCODE -ne 0) {
    Write-Host $FailureMessage
    Write-Host ""
    Pause
    exit 1
  }
}

Write-Host ""
Write-Host "===== Paper Agent Publish ====="
Write-Host ""

try {
  git rev-parse --is-inside-work-tree | Out-Null
} catch {
  Write-Host "This folder is not a Git repository."
  Write-Host ""
  Pause
  exit 1
}

$statusLines = @(git status --porcelain)
$aheadCount = 0

try {
  $aheadRaw = git rev-list --count origin/main..HEAD 2>$null
  if ($aheadRaw) {
    [int]::TryParse(($aheadRaw | Select-Object -First 1).Trim(), [ref]$aheadCount) | Out-Null
  }
} catch {
  $aheadCount = 0
}

if ($statusLines.Count -eq 0) {
  if ($aheadCount -gt 0) {
    Write-Host "No uncommitted changes detected."
    Write-Host "Local branch is ahead of origin/main by $aheadCount commit(s)."
    Write-Host ""
    Invoke-GitStep -CommandText "Running git push origin main ..." -Action { git push origin main } -FailureMessage "git push failed. Check network or repository permission."

    Write-Host ""
    Write-Host "Push completed. Wait for Vercel deployment to become Ready."
    Write-Host ""
    Pause
    exit 0
  }

  Write-Host "No local changes detected and nothing is waiting to push."
  Write-Host ""
  Pause
  exit 0
}

Write-Host "Changes to publish:"
$statusLines | ForEach-Object { Write-Host $_ }
Write-Host ""

$commitMsg = ""
if ($args.Count -gt 0) {
  $commitMsg = ($args -join " ").Trim()
}

if ([string]::IsNullOrWhiteSpace($commitMsg)) {
  $commitMsg = Read-Host "Commit message (blank = auto)"
}

if ([string]::IsNullOrWhiteSpace($commitMsg)) {
  $commitMsg = "update project $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
}

Write-Host ""
Invoke-GitStep -CommandText "Running git add -A ..." -Action { git add -A } -FailureMessage "git add failed."
Invoke-GitStep -CommandText "Running git commit -m `"$commitMsg`" ..." -Action { git commit -m $commitMsg } -FailureMessage "git commit failed."
Invoke-GitStep -CommandText "Running git push origin main ..." -Action { git push origin main } -FailureMessage "git push failed. Check network or repository permission."

Write-Host ""
Write-Host "Publish completed. Wait for Vercel deployment to become Ready."
Write-Host ""
Pause
exit 0
