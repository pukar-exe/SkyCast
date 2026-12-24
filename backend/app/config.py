import os
from pathlib import Path

DATA_DIR = Path(os.getenv("WEATHERIQ_DATA_DIR", str(Path(__file__).resolve().parents[1] / "data")))
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
CORS_ORIGINS = [x.strip() for x in os.getenv(
    "WEATHERIQ_CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
).split(",") if x.strip()]
