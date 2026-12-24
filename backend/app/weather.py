from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import math
from fastapi import HTTPException
from .config import FORECAST_URL, GEOCODE_URL
from .locations import PLACES, location_dict, find_place
from .upstream import get_json

CURRENT = "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,visibility,surface_pressure,precipitation"
HOURLY = "temperature_2m,weather_code,is_day,precipitation_probability"
DAILY = "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum,wind_speed_10m_max"
UNITS = {"temperature": "°C", "wind_speed": "km/h", "visibility": "km", "pressure": "hPa", "humidity": "%", "precipitation_probability": "%"}

CODES = {
    0: ("Clear sky", "clear"), 1: ("Mostly clear", "clear"), 2: ("Partly cloudy", "partly-cloudy"),
    3: ("Overcast", "cloudy"), 45: ("Fog", "fog"), 48: ("Freezing fog", "fog"),
    51: ("Light drizzle", "drizzle"), 53: ("Drizzle", "drizzle"), 55: ("Heavy drizzle", "drizzle"),
    56: ("Light freezing drizzle", "drizzle"), 57: ("Freezing drizzle", "drizzle"),
    61: ("Light rain", "rain"), 63: ("Rain", "rain"), 65: ("Heavy rain", "rain"),
    66: ("Light freezing rain", "rain"), 67: ("Freezing rain", "rain"),
    71: ("Light snow", "snow"), 73: ("Snow", "snow"), 75: ("Heavy snow", "snow"), 77: ("Snow grains", "snow"),
    80: ("Light showers", "rain"), 81: ("Rain showers", "rain"), 82: ("Heavy showers", "rain"),
    85: ("Light snow showers", "snow"), 86: ("Heavy snow showers", "snow"),
    95: ("Thunderstorm", "thunderstorm"), 96: ("Thunderstorm with hail", "thunderstorm"),
    97: ("Severe thunderstorm", "thunderstorm"), 99: ("Thunderstorm with heavy hail", "thunderstorm"),
}

def condition(code, is_day=None):
    label, icon = CODES.get(code, ("Unknown", "unknown"))
    if is_day == 0 and icon in ("clear", "partly-cloudy"):
        icon += "-night"
    return {"weather_code": code, "condition": label, "icon": icon}

def direction(degrees):
    if degrees is None:
        return None
    return ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][int((degrees % 360 + 11.25) // 22.5) % 16]

def search_places(q, mode, count=10):
    if mode == "demo":
        results = [location_dict(p) for p in PLACES if q.casefold() in (p[0]+" "+p[1]).casefold()]
    else:
        raw = get_json(GEOCODE_URL, {"name":q, "count":count, "language":"en", "format":"json"}, ttl=3600)
        results = []
        for p in raw.get("results") or []:
            if "latitude" not in p or "longitude" not in p:
                continue
            results.append({k:p.get(k) for k in ("id","name","country","country_code","admin1","latitude","longitude","timezone")})
    return {"mode":mode, "source":"synthetic-demo" if mode=="demo" else "Open-Meteo Geocoding API", "results":results[:count]}

def _at(series, field, i):
    arr = series.get(field, [])
    return arr[i] if i < len(arr) else None

def normalize(raw, lat, lon, mode):
    c, h, d = (raw[x] for x in ("current","hourly","daily"))
    current_time = datetime.fromisoformat(c["time"])
    next_hour = current_time.replace(minute=0,second=0,microsecond=0)+timedelta(hours=1)
    hourly = []
    for i, t in enumerate(h["time"]):
        if datetime.fromisoformat(t) >= next_hour:
            day = _at(h,"is_day",i)
            hourly.append({"time":t, "temperature":_at(h,"temperature_2m",i), "is_day":day,
                           "precipitation_probability":_at(h,"precipitation_probability",i),
                           **condition(_at(h,"weather_code",i),day)})
        if len(hourly)==24:
            break
    daily = [{"date":t,"max_temperature":_at(d,"temperature_2m_max",i),
              "min_temperature":_at(d,"temperature_2m_min",i),"sunrise":_at(d,"sunrise",i),
              "sunset":_at(d,"sunset",i),"precipitation_probability":_at(d,"precipitation_probability_max",i),
              "precipitation_sum":_at(d,"precipitation_sum",i),"max_wind_speed":_at(d,"wind_speed_10m_max",i),
              **condition(_at(d,"weather_code",i))}
             for i,t in enumerate(d["time"]) if t>=current_time.date().isoformat()][:7]
    if not daily or len(hourly)<24 or len(daily)<7:
        raise ValueError("Incomplete forecast timeline")
    v = c.get("visibility")
    today = daily[0]
    place = find_place(lat,lon)
    return {
        "mode":mode, "source":"Synthetic demonstration (not actual weather)" if mode=="demo" else "Open-Meteo Forecast API",
        "location":{"latitude":lat,"longitude":lon,"name":place[0] if place else None,
                    "country":place[1] if place else None,"timezone":raw["timezone"],
                    "utc_offset_seconds":raw.get("utc_offset_seconds")},
        "units":UNITS, "served_at":datetime.now(timezone.utc).isoformat(),
        "current":{
            "time":c["time"],"temperature":c.get("temperature_2m"),"feels_like":c.get("apparent_temperature"),
            "humidity":c.get("relative_humidity_2m"),"wind_speed":c.get("wind_speed_10m"),
            "wind_direction_degrees":c.get("wind_direction_10m"),
            "wind_direction":direction(c.get("wind_direction_10m")),
            "visibility":round(v/1000,2) if v is not None else None,"pressure":c.get("pressure_msl"),"surface_pressure":c.get("surface_pressure"),"precipitation":c.get("precipitation"),
            "is_day":c.get("is_day"),"max_temperature":today["max_temperature"],"min_temperature":today["min_temperature"],
            **condition(c.get("weather_code"),c.get("is_day")),
        },
        "hourly":hourly, "daily":daily,
        "highlights":{k:today[k] for k in ("max_temperature","min_temperature","sunrise","sunset")},
    }

def demo_raw(lat,lon):
    place=find_place(lat,lon)
    if not place:
        raise HTTPException(404,"Demo mode supports only preset cities. Use /api/v1/locations?mode=demo.")
    now=datetime.now(ZoneInfo(place[4])).replace(second=0,microsecond=0,tzinfo=None)
    start=now.replace(hour=0,minute=0)
    temp_offset = round((lat-27.7172)*0.08,1)
    hourly_times=[start+timedelta(hours=i) for i in range(168)]
    days=[start+timedelta(days=i) for i in range(7)]
    codes=[2,0,3,61,0,2,80]
    temps=[round(21.5+5.5*math.sin((h.hour-9)*math.pi/12)+temp_offset,1) for h in hourly_times]
    return {
        "timezone":place[4],"utc_offset_seconds":int(datetime.now(ZoneInfo(place[4])).utcoffset().total_seconds()),
        "current":{"time":now.isoformat(timespec="minutes"),"temperature_2m":temps[now.hour],
          "relative_humidity_2m":68,"apparent_temperature":round(temps[now.hour]+2,1),
          "is_day":int(6<=now.hour<18),"weather_code":2,"pressure_msl":1013,"wind_speed_10m":12,
          "wind_direction_10m":315,"visibility":10000,"surface_pressure":865 if place[0]=="Kathmandu" else 995,"precipitation":0},
        "hourly":{"time":[t.isoformat(timespec="minutes") for t in hourly_times],
          "temperature_2m":temps,"weather_code":[codes[i//24] for i in range(168)],
          "is_day":[int(6<=t.hour<18) for t in hourly_times],
          "precipitation_probability":[70 if codes[i//24] in (61,80) else 10 for i in range(168)]},
        "daily":{"time":[t.date().isoformat() for t in days],
          "weather_code":codes,"temperature_2m_max":[round(27+temp_offset,1)]*7,
          "temperature_2m_min":[round(16+temp_offset,1)]*7,
          "sunrise":[(t+timedelta(hours=6,minutes=12)).isoformat(timespec="minutes") for t in days],
          "sunset":[(t+timedelta(hours=17,minutes=32)).isoformat(timespec="minutes") for t in days],
          "precipitation_probability_max":[70 if c in (61,80) else 10 for c in codes],
          "precipitation_sum":[4 if c in (61,80) else 0 for c in codes],"wind_speed_10m_max":[14,15,12,17,13,14,16]}
    }

def dashboard(lat,lon,mode):
    raw = demo_raw(lat,lon) if mode=="demo" else get_json(FORECAST_URL,{
        "latitude":lat,"longitude":lon,"timezone":"auto","forecast_days":7,"current":CURRENT,
        "hourly":HOURLY,"daily":DAILY,"temperature_unit":"celsius","wind_speed_unit":"kmh",
        "precipitation_unit":"mm"
    },ttl=300)
    try:
        return normalize(raw,lat,lon,mode)
    except (KeyError, TypeError, ValueError, IndexError) as exc:
        raise HTTPException(502,"Weather provider returned an incomplete or invalid forecast.") from exc

def air_quality(lat,lon,mode):
    if mode=="demo":
        return {"mode":"demo","source":"Demo: no AQI measurement","us_aqi":None,"time":None}
    raw=get_json("https://air-quality-api.open-meteo.com/v1/air-quality",
        {"latitude":lat,"longitude":lon,"current":"us_aqi","timezone":"auto"},ttl=300)
    c=raw.get("current")
    if not isinstance(c,dict):
        raise HTTPException(502,"Air quality provider returned incomplete data.")
    return {"mode":"live","source":"Open-Meteo Air Quality API (CAMS model estimates)",
            "us_aqi":c.get("us_aqi"),"time":c.get("time")}
