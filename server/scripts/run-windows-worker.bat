@echo off
cd /d "D:\BriefReady"
call npx tsx server/worker/localWorker.ts >> "%LOCALAPPDATA%\BriefReady\worker.log" 2>&1
