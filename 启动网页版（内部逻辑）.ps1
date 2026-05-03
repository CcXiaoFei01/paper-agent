$ErrorActionPreference = "Stop"

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path

& (Join-Path $projectDir "launch-paper-agent.ps1")
