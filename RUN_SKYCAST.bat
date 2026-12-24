@echo off
setlocal
cd /d "%~dp0"
echo SkyCast - WeatherIQ launcher
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    echo Install Python 3.12 from https://www.python.org/downloads/ and run this file again.
    pause
    exit /b 1
  )
  py -3.12 -m venv .venv
  if errorlevel 1 (
    echo Could not create virtual environment. Install Python 3.12 and retry.
    pause
    exit /b 1
  )
)
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, httpx, pandas, pyarrow, sklearn, tzdata" >nul 2>nul
if errorlevel 1 (
  echo Installing project dependencies. Internet access is required for this first setup.
  ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt
  if errorlevel 1 (
    echo Installation failed. Check the internet connection and try again.
    pause
    exit /b 1
  )
)
set OMP_NUM_THREADS=2
".venv\Scripts\python.exe" launch.py
pause
