"""Columnar, per-location/year storage of hourly ERA5 reanalysis data."""
from datetime import date
from functools import lru_cache
from pathlib import Path
import os
import uuid
import numpy as np
import pandas as pd
import pyarrow.dataset as ds
from fastapi import HTTPException
from . import config
from .locations import find_place, coord_key

FIELDS = ["temperature_2m","relative_humidity_2m","precipitation","wind_speed_10m","pressure_msl"]
COLUMNS = ["time", *FIELDS]
SOURCE = "Open-Meteo Historical Weather API / ERA5 reanalysis (UTC)"

def city_dir(lat, lon, root=None):
    return Path(root or config.DATA_DIR)/"era5"/coord_key(lat,lon)

def persist_partition(frame, lat, lon, year, root=None):
    folder=city_dir(lat,lon,root)
    folder.mkdir(parents=True,exist_ok=True)
    dest=folder/f"{year}.parquet"
    if dest.exists():
        frame=pd.concat([pd.read_parquet(dest, columns=COLUMNS),frame],ignore_index=True)
    frame=frame[COLUMNS].drop_duplicates("time",keep="last").sort_values("time")
    temp=folder/f".{year}-{uuid.uuid4().hex}.tmp"
    try:
        frame.to_parquet(temp,index=False,compression="zstd")
        os.replace(temp,dest)
    finally:
        temp.unlink(missing_ok=True)
    return len(frame)

@lru_cache(maxsize=16)
def demo_frame(lat,lon):
    if not find_place(lat,lon):
        raise HTTPException(404,"Demo history supports preset cities only.")
    index=pd.date_range("2020-01-01","2024-12-31 23:00",freq="h")
    rng=np.random.default_rng(int(abs(lat*10000+lon*100))%2**32)
    day=index.dayofyear.to_numpy()
    hour=index.hour.to_numpy()
    seasonal=np.sin(2*np.pi*(day-90)/365.25)
    local=np.sin(2*np.pi*(hour-5)/24)
    daily_weather=np.repeat(rng.normal(0,1.8,len(index)//24),24)
    rain_probability=np.clip(.07+.27*(seasonal+1)/2,.01,.5)
    rain=np.where(rng.random(len(index))<rain_probability,rng.gamma(1.2,1.8,len(index)),0)
    return pd.DataFrame({
        "time":index,"temperature_2m":17+9*seasonal+4*local+daily_weather+rng.normal(0,.5,len(index))-(lat-27.7)*.1,
        "relative_humidity_2m":np.clip(58+17*seasonal+rain*2+rng.normal(0,6,len(index)),0,100),
        "precipitation":rain,"wind_speed_10m":np.abs(rng.normal(9,3,len(index))),
        "pressure_msl":1013-4*seasonal+rng.normal(0,2,len(index)),
    })

def load_hourly(lat,lon,mode,start=None,end=None,root=None):
    if start and end and end<start:
        raise HTTPException(422,"end must be on or after start.")
    if mode=="demo":
        frame=demo_frame(round(lat,4),round(lon,4))
        if start:
            frame=frame[frame.time>=pd.Timestamp(start)]
        if end:
            frame=frame[frame.time<pd.Timestamp(end)+pd.Timedelta(days=1)]
        frame=frame.copy()
    else:
        folder=city_dir(lat,lon,root)
        files=sorted(folder.glob("*.parquet"))
        if not files:
            raise HTTPException(404,"Historical data has not been collected for these exact coordinates. Run the ingestion command or select an ingested location.")
        predicate=None
        if start:
            predicate=ds.field("time")>=pd.Timestamp(start).to_pydatetime()
        if end:
            upper=ds.field("time")<(pd.Timestamp(end)+pd.Timedelta(days=1)).to_pydatetime()
            predicate=upper if predicate is None else predicate & upper
        frame=ds.dataset([str(f) for f in files],format="parquet").to_table(columns=COLUMNS,filter=predicate).to_pandas()
    if frame.empty:
        raise HTTPException(404,"No hourly records found in the requested period.")
    return frame.sort_values("time").drop_duplicates("time").reset_index(drop=True)

def list_datasets():
    root=config.DATA_DIR/"era5"
    results=[]
    if root.exists():
        for folder in sorted(root.iterdir()):
            if not folder.is_dir():
                continue
            parts=sorted(folder.glob("*.parquet"))
            if not parts:
                continue
            try:
                lat,lon=map(float,folder.name.split("_"))
            except ValueError:
                continue
            place=find_place(lat,lon)
            # Read Parquet metadata, not the full dataset.
            import pyarrow.parquet as pq
            rows=sum(pq.ParquetFile(p).metadata.num_rows for p in parts)
            results.append({"name":place[0] if place else None,"latitude":lat,"longitude":lon,
                            "year_partitions":[int(p.stem) for p in parts],"hourly_rows":rows})
    return {"source":SOURCE,"datasets":results}

def complete_daily(frame):
    # Require 24 observed hours and 24 non-null values per metric.
    f=frame.set_index("time").sort_index()
    g=f.resample("D")
    daily=pd.DataFrame({
        "temperature_mean":g.temperature_2m.mean(),
        "temperature_min":g.temperature_2m.min(),
        "temperature_max":g.temperature_2m.max(),
        "rainfall_mm":g.precipitation.sum(min_count=24),
        "humidity_mean":g.relative_humidity_2m.mean(),
        "wind_speed_mean":g.wind_speed_10m.mean(),
        "pressure_mean":g.pressure_msl.mean(),
    })
    good=g.size().eq(24)
    for field,colnames in {
        "temperature_2m":["temperature_mean","temperature_min","temperature_max"],
        "precipitation":["rainfall_mm"],
        "relative_humidity_2m":["humidity_mean"],"wind_speed_10m":["wind_speed_mean"],
        "pressure_msl":["pressure_mean"]}.items():
        daily.loc[~(good & g[field].count().eq(24)),colnames]=np.nan
    return daily

def _number(value,digits=2):
    return round(float(value),digits) if pd.notna(value) and np.isfinite(value) else None

def analytics(lat,lon,mode,start=None,end=None,group="month"):
    frame=load_hourly(lat,lon,mode,start,end)
    daily=complete_daily(frame)
    expected=(daily.index[-1]-daily.index[0]).days*24+24
    rows=[]
    for period,bucket in daily.groupby(daily.index.to_period("M" if group=="month" else "Y")):
        rows.append({"period":str(period),"calendar_days_in_loaded_span":len(bucket),
          "complete_temperature_days":int(bucket.temperature_mean.count()),
          "complete_rainfall_days":int(bucket.rainfall_mm.count()),
          "mean_temperature_c":_number(bucket.temperature_mean.mean()),
          "min_temperature_c":_number(bucket.temperature_min.min()),
          "max_temperature_c":_number(bucket.temperature_max.max()),
          "rainfall_total_mm":_number(bucket.rainfall_mm.sum(min_count=1)),
          "mean_humidity_percent":_number(bucket.humidity_mean.mean()),
          "mean_wind_speed_kmh":_number(bucket.wind_speed_mean.mean())})
    return {"mode":mode,"source":SOURCE if mode=="live" else "Synthetic historical demo (not measured weather)",
      "latitude":lat,"longitude":lon,"timezone":"UTC","start":str(daily.index[0].date()),
      "end":str(daily.index[-1].date()),"group_by":group,"hourly_rows":len(frame),
      "expected_hours_in_loaded_span":expected,"missing_hours_in_loaded_span":max(0,expected-len(frame)),
      "null_values":{col:int(frame[col].isna().sum()) for col in FIELDS},
      "complete_temperature_days":int(daily.temperature_mean.count()),
      "complete_rainfall_days":int(daily.rainfall_mm.count()),
      "rainfall_note":"Totals include complete rainfall days only; check coverage before comparing periods.",
      "groups":rows}
