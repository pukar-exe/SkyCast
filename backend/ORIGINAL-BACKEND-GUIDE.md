# WeatherIQ / WeatherCast — Backend v1.0

A Python REST API for the three responsive WeatherCast designs (mobile, tablet and desktop). The project was originally called WeatherIQ; the UI mockups say WeatherCast, so both names refer to this backend. **This package is the backend, not a recreation of the frontend.**

## 1. Run on Windows

Install Python 3.11 or 3.12. Extract this ZIP and open a PowerShell terminal **inside the extracted WeatherIQ-Backend folder**.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:OMP_NUM_THREADS = "2"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

If Python 3.11 is installed instead, use `py -3.11` in line 1. The activation command is optional; the commands use the virtual environment directly to avoid PowerShell execution-policy issues.

macOS/Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
OMP_NUM_THREADS=2 python -m uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/docs to see the interactive API testing console.
Try these URLs in your browser first:
- http://127.0.0.1:8000/health
- http://127.0.0.1:8000/api/v1/weather/dashboard?mode=demo
- http://127.0.0.1:8000/api/v1/weather/dashboard?mode=live

No API key is needed for the Open-Meteo non-commercial public endpoints, subject to provider terms and quotas. The live mode requires internet access. Demo mode works without internet after dependencies have been installed.

## 2. Architecture

```
Frontend (friend's responsive design)
     | HTTP/JSON        | same API for phone, tablet, desktop
     v
FastAPI (/api/v1)
     |-- City search -------- Open-Meteo geocoding
     |-- Dashboard ---------- Open-Meteo forecast + 5-minute response cache
     |-- Historical analysis - columnar Parquet partitions + pandas/Arrow
     |-- ML prediction ------- gradient-boosted regression + persistence benchmark
                               ^
Offline ingestion CLI ---------+
     |
Open-Meteo ERA5 archive (hourly UTC, explicitly selected)
```

There are no secrets in this package. Real and demonstration data stay separate. Parquet + Arrow/pandas were selected instead of an additional database server so the prototype can be run locally without SQL server setup.

## 3. API contract

Base URL: `http://127.0.0.1:8000`. Routes return JSON. Unless specified otherwise, `mode=live` is the default. `live` on historical and ML routes means **real stored reanalysis**, not real-time predictions.

| Method | Path | Description |
|---|---|---|
| GET | /health | Process health |
| GET | /docs | Interactive API documentation (Swagger) |
| GET | /api/v1/locations?q=Kathmandu | Global city search; `mode=demo` searches demo presets |
| GET | /api/v1/presets | Exact coordinates for supported presets, including 10 Nepali cities |
| GET | /api/v1/weather/dashboard | One response for all dashboard cards |
| GET | /api/v1/history/datasets | List ingested city/year partitions and hourly row counts |
| GET | /api/v1/history/analytics | Group historical data by month or year |
| GET | /api/v1/ml/next-day | Train/evaluate and predict the day after the latest complete archive day |

Weather, historical and ML routes accept `latitude`, `longitude` and `mode`; default coordinates are Kathmandu (27.7172, 85.3240). Historical analytics also accepts `start=YYYY-MM-DD`, `end=YYYY-MM-DD` (inclusive) and `group_by=month\|year`. Missing units/data return JSON null, which the frontend should display as an em dash, not zero. Demo mode only supports coordinates from `/presets`. In live mode the dashboard supports global coordinates; stored historical data and the model require the exact four-decimal dataset coordinates.

### Mapping the frontend designs

| Mockup | JSON data |
|---|---|
| City dropdown/search field | Selected object from /locations or /presets (keep its name/country in frontend state) |
| Main number 24°C | current.temperature |
| Partly Cloudy | current.condition |
| Large icon | current.icon (e.g. partly-cloudy) |
| Feels like 26°C | current.feels_like |
| High / low arrows | current.max_temperature / current.min_temperature |
| Humidity | current.humidity (%) |
| Wind speed | current.wind_speed (km/h) |
| Wind direction | current.wind_direction (compass) / current.wind_direction_degrees |
| Visibility | current.visibility (km) |
| Pressure | current.pressure (mean sea-level pressure, hPa) |
| Hourly cards | hourly[0..7] for initial view; all 24 for Next 24h |
| Hourly time/icon/temp | hourly[i].time, .icon, .temperature |
| 7-day cards | daily[0..6] (today plus next six calendar dates) |
| Daily day/date/icon/high/low | daily[i].date, .icon, .max_temperature, .min_temperature |
| Today's Highlights | highlights.max_temperature, .min_temperature, .sunrise, .sunset |
| Explore More | Optional historical analytics and ML page (separate API routes); friend designs this |
| Home/About/Settings | Frontend routing and presentation; no backend required |
| Sun/moon toggle | Frontend theme; persist locally if desired |
| Real/demo switch | Show a conspicuous Demo data label whenever response.mode is demo |

Times in the weather dashboard are ISO local clock strings for the requested location. Display them as local wall-clock time without converting through the visitor's timezone. The response provides location.timezone and utc_offset_seconds. The provider can use a fixed UTC offset across daylight-saving transitions. Historical analysis and ML operate on UTC days, not the location's civil days. Weather icons are semantic keys, not artwork: clear, clear-night, partly-cloudy, partly-cloudy-night, cloudy, fog, drizzle, rain, snow, thunderstorm, unknown. Your friend's component should map them to original icons from the frontend.

Example:

```text
GET /api/v1/weather/dashboard?latitude=27.7172&longitude=85.3240&mode=demo
```

A complete offline response example is in `frontend-example/dashboard-demo.json`. It was generated by running the API and is explicitly synthetic; the values in the mockups are illustrations, not current Kathmandu conditions.

### Integrate the frontend

Copy `frontend-example/weatherApi.js` into your friend's frontend services directory. Example:

```js
import { makeWeatherApi, displayValue } from "./weatherApi.js";
const api = makeWeatherApi("http://127.0.0.1:8000", "demo");
const place = {name:"Kathmandu", country:"Nepal", latitude:27.7172, longitude:85.3240};
const data = await api.dashboard(place);
console.log(displayValue(data.current.temperature, "°C"));
console.log(data.hourly.slice(0, 8), data.daily);
```

For real weather switch the adapter's mode to "live"; never silently replace errors with demonstration values. Debounce city search (~300 ms), cancel outdated requests via AbortController, and add loading, empty results, and retry states. Preserve the selected location across screen sizes. Use frontend formatting for Fahrenheit if desired: C × 9/5 + 32. Do not request forecasts individually for every card; use the single dashboard endpoint.

CORS allows common React/Vite development ports 3000 and 5173 on localhost/127.0.0.1 by default. If your frontend runs elsewhere, set `WEATHERIQ_CORS_ORIGINS` to its exact origin(s) before starting uvicorn. Example PowerShell:

```powershell
$env:WEATHERIQ_CORS_ORIGINS = "http://localhost:5500,http://localhost:5173"
```

## 4. Big Data / historical pipeline

The archive ingestion command collects hourly **temperature, humidity, precipitation, wind speed and mean sea-level pressure**. It stores per-location/per-year Zstandard-compressed Parquet files. Requests are split by calendar year; completed partitions are retained on failure. Re-running a range deduplicates timestamps and replaces overlapping rows. Run ingestion once, not concurrently for the same location.

Start small (Windows PowerShell, after setup):
```powershell
.\.venv\Scripts\python.exe -m app.ingest --preset starter --start 2022-01-01 --end 2024-12-31
```
macOS/Linux: use `python` in place of `.\.venv\Scripts\python.exe`.

The starter preset collects Kathmandu, Pokhara and Lalitpur: approximately 78,900 hourly rows if complete, each with five measurements. For a bigger demonstration, collect ten preset Nepal cities across ten complete years:
```powershell
.\.venv\Scripts\python.exe -m app.ingest --preset nepal --start 2015-01-01 --end 2024-12-31
```
That range contains approximately 876,720 hourly observations if every requested hour is supplied. This is a target, **not a claim that those records have been downloaded**. Large requests take time and may reach provider limits; start with the smaller preset and observe those limits.

For other coordinates (use the same four-decimal coordinates in the API):
```bash
python -m app.ingest --coords 27.7172 85.3240 --start 2020-01-01 --end 2024-12-31
```

Examples after ingestion:
- `/api/v1/history/datasets`
- `/api/v1/history/analytics?latitude=27.7172&longitude=85.3240&start=2022-01-01&end=2024-12-31&group_by=month`
- `/api/v1/history/analytics?mode=demo&group_by=year` (offline without ingestion)

Analytics produces missing-hour counts, null measurement counts, complete-day counts, average/min/max temperatures, rainfall totals, humidity and wind summaries. Daily rainfall is included only when all 24 hourly values are present. Use coverage fields when comparing groups, especially partial months or years. Arrow reads only the requested columns and filters date ranges; this is a local columnar analytics pipeline, not a distributed Spark cluster.

ERA5 is a model-based reanalysis, not direct weather-station measurements. Its native grid and terrain representation limit neighborhood-level precision. The archive has a delay, so the ingestion command requires an end date at least six days in the past. Historical results remain separate from the provider's live forecast.

## 5. Independent machine learning

```text
GET /api/v1/ml/next-day?mode=demo
GET /api/v1/ml/next-day?latitude=27.7172&longitude=85.3240&mode=live
```

The model predicts mean daily temperature for **one UTC calendar day after the latest complete historical temperature day**, not automatically tomorrow. It uses histogram gradient boosting regression with prior-day/2/3/7-day temperatures, a prior 7-day mean, prior humidity and rainfall, and seasonal features. It requires at least 180 complete feature/target days. Incomplete records are not filled with fabricated observations.

Evaluation:
- Earliest 80% of usable days: training.
- Latest 20%: chronological holdout (each test day's lag features are from earlier observed dates).
- Mean absolute error (MAE) and root mean squared error (RMSE), in °C.
- Persistence baseline predicts that tomorrow's mean equals the last available day's mean.
- Refit on all usable rows for the archive-next-day single prediction. If lag inputs are absent, prediction is null rather than invented.

Open-Meteo's 24-hour and 7-day forecasts remain the dashboard forecast. Model results are displayed separately; the model does not claim to beat Open-Meteo or forecast full weather conditions. Archive delays can make the prediction date historical; the response includes the actual target date and is_past_target. Demo results are generated with synthetic 2020–2024 data only, so their scores do not establish real-world accuracy.

## 6. Tests and deployment

Run tests:
```powershell
$env:OMP_NUM_THREADS = "2"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Tests exercise the dashboard payload (24 hourly and 7 daily entries), search, errors, unit conversion, empty history, Parquet storage, date filters, missing data, archive fixture ingestion and ML leakage prevention/chronological evaluation.

Optional Docker build:
```bash
docker build -t weatheriq-backend .
docker run --rm -p 8000:8000 -v weatheriq-data:/app/data weatheriq-backend
```
The Docker configuration is provided but Docker execution was not tested here. For live production, set exact CORS origins, HTTPS, persistent data volume, provider-compliant caching/rate limits, request limits and reverse-proxy monitoring. This is a local prototype: the ML endpoint trains a model per request and should be scheduled/precomputed, cached or protected before exposure to heavy traffic. No authentication is implemented; this read-only demo does not store user accounts.

## 7. Data sources and status

Official API documentation:
- Forecast: https://open-meteo.com/en/docs
- Historical weather (ERA5): https://open-meteo.com/en/docs/historical-weather-api
- Geocoding: https://open-meteo.com/en/docs/geocoding-api
- Terms: https://open-meteo.com/en/terms

Include data attribution (Open-Meteo and the relevant underlying provider) in the app. Check current usage terms and call quotas before public or commercial deployment.

Verified locally with automated offline/fixture tests. Outbound calls to the provider, real-data ingestion and live ML accuracy were not verified in this restricted work environment. No real archive dataset, deployed hosting or frontend source was supplied. The actual integration is the next step once your friend's source code is available.
