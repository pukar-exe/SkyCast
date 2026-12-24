# SkyCast — integrated WeatherIQ edition

One runnable web application: your original responsive SkyCast HTML/CSS/JS dashboard, now served by the Python FastAPI backend alongside a dedicated historical analytics and independent ML dashboard.

## Quick start on Windows

1. Install Python **3.12** from https://www.python.org/downloads/ (enable the Python launcher during installation).
2. Extract the ZIP completely, then open the extracted **SkyCast-Integrated** folder.
3. Double-click **RUN_SKYCAST.bat**. The first run creates a local virtual environment and installs the Python dependencies; this requires internet access and may take a few minutes. Subsequent runs use the existing environment.
4. Wait for the browser to open at http://127.0.0.1:8000. Keep the terminal open while using SkyCast. Press Ctrl+C in that terminal to stop the server.
5. The default is **Demo / offline**. This uses clearly labeled generated data. Switch the data mode to **Live weather** to request real-time provider estimates. Click **Analytics** in the navigation for historical data analysis and ML results.

No Node.js or frontend build process is required to run the website. Do not double-click index.html or launch the frontend with Live Server: FastAPI must serve it and its API together.

### Manual setup (PowerShell, project root)

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:OMP_NUM_THREADS = "2"
.\.venv\Scripts\python.exe launch.py
```

Alternatively start the server manually:
```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Then visit http://127.0.0.1:8000. If port 8000 is already occupied, stop the other server or start Uvicorn on a different port.

macOS/Linux:
```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
OMP_NUM_THREADS=2 .venv/bin/python launch.py
```

## Included features

- Original SkyCast mountain image, weather icons, glass panels, responsive dashboard, favorites, settings, light/dark theme, geolocation permission flow, daily details and map launcher.
- City search, current conditions, 24 hours, seven days, feels-like, humidity, wind, visibility, surface pressure, precipitation, daily rain totals, sunrise/sunset and live US AQI. All weather/search/AQI requests go through FastAPI, not directly from the browser to the weather provider. AQI is a separate request, so failure does not stop forecasts.
- Explicit Demo and Live modes. No silent switch to simulated data on provider error. Demo supports a fixed list of cities and does not manufacture AQI measurements. Geolocation and arbitrary map locations require live mode. The optional Leaflet map needs internet access for libraries and tiles; forecast cards remain available without it. Dynamic location imagery is optional and gracefully falls back offline.
- New Analytics page in the SkyCast visual style: dataset selection, date filtering, month/year grouping, counts and completeness metrics, rainfall chart, temperature statistics in the table and CSV export, independent ML model prediction, chronological model evaluation, and actual-vs-predicted holdout visualization. The remaining analytics charts use local canvas code and do not need Chart.js.
- Live historical analysis loads stored ERA5 hourly reanalysis data from Parquet partitions. The WeatherIQ model is a histogram gradient boosting regressor, independent of the live Open-Meteo forecast. ML uses the full stored dataset for the selected city, not the chart date filter.
- Same-origin API documentation: http://127.0.0.1:8000/docs

## Demo vs real

| Page | Demo | Live / real |
|---|---|---|
| Home | Synthetic current/7-day/24-hour demonstration | Open-Meteo modeled weather estimates |
| Air quality | Explicitly unavailable | Open-Meteo modeled US AQI |
| Analytics | Synthetic hourly history (2020-2024) | Actual stored ERA5 reanalysis, after ingestion |
| ML | Trained/evaluated on synthetic demo history; no real accuracy claim | Trained/evaluated on ingested ERA5 reference values |

ERA5 is reanalysis, not independent observed weather-station data. The model predicts the next UTC calendar day **after the last complete archive day**, not necessarily tomorrow. The displayed target date and MAE/RMSE are calculated, not invented. Test evaluation uses chronological 80/20 holdout and the previous-day persistence baseline. Historical analysis excludes incomplete days from daily summaries; partial month/year totals must be compared with coverage data.

## Collect real historical weather (recommended for hackathon)

Double-click **COLLECT_STARTER_DATA.bat** after setup. It fetches real hourly ERA5 reanalysis for Kathmandu, Pokhara and Lalitpur from 2022–2024. The script retains successfully written partitions if it fails. It requires internet; provider terms and request quotas apply.

Or run:
```powershell
cd backend
..\.venv\Scripts\python.exe -m app.ingest --preset starter --start 2022-01-01 --end 2024-12-31
```
For the 10-city Nepal preset:
```powershell
..\.venv\Scripts\python.exe -m app.ingest --preset nepal --start 2015-01-01 --end 2024-12-31
```
Approximately 876,720 hourly records if complete; this is a collection target, not an included dataset. The backend stores per-city/year Parquet partitions under backend/data/era5/. Real analytics will list ingested locations automatically. For another location use `--coords LAT LON` with exact four-decimal coordinates. Use a historical end date at least six days ago.

The analytics pipeline uses Pandas and PyArrow/Parquet. It is a local columnar analytics implementation, **not** a distributed Spark cluster. There is no requirement to use PySpark or DuckDB to open SkyCast.

## API

| Route | Description |
|---|---|
| / | Main frontend |
| /analytics.html | Analytics dashboard |
| /health | Process health |
| /docs | FastAPI docs |
| /api | Service metadata |
| /api/v1/locations?q=Kathmandu&mode=demo | Location search |
| /api/v1/presets | Demo and ingestion preset locations |
| /api/v1/weather/dashboard?mode=demo | Forecast payload |
| /api/v1/weather/air-quality?mode=live | Live AQI |
| /api/v1/history/datasets | Stored real datasets |
| /api/v1/history/analytics?mode=demo&group_by=year | Historical aggregate |
| /api/v1/ml/next-day?mode=demo | Model evaluation and target |

Weather, AQI, history and ML use latitude/longitude query parameters; defaults are Kathmandu. Weather defaults to live on the API; the website explicitly requests its selected mode. Date filters are optional inclusive start/end values. History and ML use UTC calendar days; weather displays location-local times. Missing values remain null.

## Project layout

```text
SkyCast-Integrated/
  RUN_SKYCAST.bat
  COLLECT_STARTER_DATA.bat
  TEST_SKYCAST.bat
  launch.py
  README.md
  frontend/
    index.html         Original forecast page with API mode/analytics navigation
    styles.css         Original styles + minimal additions
    analytics.html     New analytics page
    analytics.css
    assets/            Original mountain photo
    js/                Frontend adapter, renderer and analytics
    tests/             Node unit tests
  backend/
    app/               FastAPI, weather/AQI, history, ML, ingestion
    requirements.txt
    tests/
    data/              Created during ingestion
```

## Verification and limits

Run TEST_SKYCAST.bat (backend tests; frontend tests if Node.js is installed). Or run `python -m unittest discover -s tests -v` from backend after installing requirements and `node --test tests/*.test.mjs` from frontend.

19 Python and 14 Node automated checks passed in the development environment. Checks cover same-origin pages/assets, the original renderer data contract, demo forecast, live-provider fixtures, AQI, error handling, historical storage, date filters, model leakage/holdout and model comparison series. The headless Chromium binary was unavailable in this environment, so full graphical browser interaction/mobile layout is not verified here. Live provider requests, genuine archive download, production hosting, and the batch launcher on Windows were not executed in this environment. Demo mode needs Python dependencies installed but no weather-provider connection. The optional map and city photos require internet; analytics charts do not. Real archive data is not bundled.

## Hosting

The app can be served as one process on a hosting service supporting Python ASGI, with a persistent data volume. Use root Dockerfile if desired. Set production HTTPS, rate limits, server timeouts, persistent dataset storage and monitoring. Model training per request is suitable for local demo traffic, not high-volume traffic; precompute/cache/limit ML results for public use. No deployment has been performed.

## Data attribution

Forecast and location: https://open-meteo.com/en/docs and https://open-meteo.com/en/docs/geocoding-api
AQI: https://open-meteo.com/en/docs/air-quality-api (CAMS)
Historical: https://open-meteo.com/en/docs/historical-weather-api (ERA5, Copernicus Climate Change Service)
Provider usage conditions: https://open-meteo.com/en/terms
Map: OpenStreetMap, Leaflet. Original frontend visuals retained.

The original input projects are unchanged. Integrated setup instructions supersede the separate original project guides.

## Maintenance notes

See MAINTENANCE-REPORT.md for the current fixes and verification status. This maintenance work does not change the integrated project's version (FastAPI metadata remains 2.0.0), architecture, or dependencies. API documentation is still available directly at /docs but is not in the user navigation. Forecasts expand on Home; the dedicated Temperature Trend charts were removed, while rainfall, temperature statistics and ML visualizations remain. Background photos are illustrative, not live camera feeds. Wikimedia queries are optional and send only selected public city/country names. On failure the regional illustration or a weather-themed gradient is used. See the report for attribution and limits.
