@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run RUN_SKYCAST.bat first.
  pause
  exit /b 1
)
set OMP_NUM_THREADS=2
cd backend
"..\.venv\Scripts\python.exe" -m unittest discover -s tests -v
if errorlevel 1 exit /b 1
cd ..\frontend
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not installed. Frontend tests skipped; install Node.js to run them.
) else (
  node --test tests\weather.test.mjs tests\background.test.mjs
  if errorlevel 1 exit /b 1
)
pause
