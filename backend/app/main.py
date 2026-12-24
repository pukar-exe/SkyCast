from datetime import date
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from typing import Literal
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from .config import CORS_ORIGINS
from .weather import dashboard, search_places, air_quality
from .history import analytics, list_datasets
from .model import train_predict
from .locations import PLACES, location_dict

app=FastAPI(title="SkyCast / WeatherIQ API",version="2.0.0",
    description="Dashboard forecasts, historical ERA5 analytics and independent next-day temperature regression. Demo weather is synthetic.")
app.add_middleware(CORSMiddleware,allow_origins=CORS_ORIGINS,allow_credentials=False,
                   allow_methods=["GET"],allow_headers=["*"])
Mode=Literal["live","demo"]

@app.get("/api")
def root():
    return {"service":"SkyCast / WeatherIQ","docs":"/docs","health":"/health","api":"/api/v1"}

@app.get("/health")
def health():
    return {"status":"ok","note":"Process health only; upstream availability is not checked."}

@app.get("/api/v1/locations")
def locations(q:str=Query(min_length=2,max_length=100),mode:Mode="live",count:int=Query(10,ge=1,le=25)):
    if len(q.strip())<2:
        raise HTTPException(422,"Search must contain at least two non-space characters.")
    return search_places(q.strip(),mode,count)

@app.get("/api/v1/presets")
def presets():
    return {"results":[location_dict(p) for p in PLACES]}

@app.get("/api/v1/weather/dashboard")
def weather(latitude:float=Query(27.7172,ge=-90,le=90),longitude:float=Query(85.3240,ge=-180,le=180),
            mode:Mode="live"):
    return dashboard(latitude,longitude,mode)

@app.get("/api/v1/history/datasets")
def datasets():
    return list_datasets()

@app.get("/api/v1/history/analytics")
def history(latitude:float=Query(27.7172,ge=-90,le=90),longitude:float=Query(85.3240,ge=-180,le=180),
            mode:Mode="live",start:date|None=None,end:date|None=None,group_by:Literal["month","year"]="month"):
    return analytics(latitude,longitude,mode,start,end,group_by)

@app.get("/api/v1/ml/next-day")
def predict(latitude:float=Query(27.7172,ge=-90,le=90),longitude:float=Query(85.3240,ge=-180,le=180),
            mode:Mode="live"):
    return train_predict(latitude,longitude,mode)

@app.get("/api/v1/weather/air-quality")
def air(latitude:float=Query(27.7172,ge=-90,le=90),longitude:float=Query(85.3240,ge=-180,le=180),mode:Mode="live"):
    return air_quality(latitude,longitude,mode)

# Serve the supplied frontend from the same origin as the API.
FRONTEND=Path(__file__).resolve().parents[2]/"frontend"
app.mount("/",StaticFiles(directory=FRONTEND,html=True),name="frontend")
