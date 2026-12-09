param(
  [string]$RepoPath = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path,
  [string]$TaskName = "BriefReadyLocalAIWorker"
)

$ErrorActionPreference = "Stop"

$runnerBat = Join-Path $RepoPath "server\scripts\run-windows-worker.bat"
$batContent = @"
@echo off
cd /d "$RepoPath"
call npx tsx server/worker/localWorker.ts >> "%LOCALAPPDATA%\BriefReady\worker.log" 2>&1
"@

New-Item -ItemType Directory -Force -Path (Join-Path $env:LOCALAPPDATA "BriefReady") | Out-Null
Set-Content -Path $runnerBat -Value $batContent -Encoding ASCII

$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$runnerBat`"" -WorkingDirectory $RepoPath
$triggerStartup = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Days 365)

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $action `
  -Trigger $triggerStartup `
  -Settings $settings `
  -Description "BriefReady Central Local AI Processing Worker (Ollama + OCR + ChromaDB)" `
  -Force | Out-Null

Write-Output "Registered Windows Scheduled Task '$TaskName' pointing to $runnerBat"
