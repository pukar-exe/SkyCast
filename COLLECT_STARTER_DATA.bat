@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run RUN_SKYCAST.bat first to install dependencies.
  pause
  exit /b 1
)
echo Downloading real historical ERA5 data for Kathmandu, Pokhara and Lalitpur (2022-2024).
echo Internet required. Provider terms and quotas apply.
pause
cd backend
"..\.venv\Scripts\python.exe" -m app.ingest --preset starter --start 2022-01-01 --end 2024-12-31
if errorlevel 1 echo Collection failed or was incomplete. Already saved partitions remain available.
pause
