"""Download ERA5 hourly records in year partitions; never mix with synthetic data."""
import argparse
from datetime import date, timedelta
from pathlib import Path
import sys
import time
import pandas as pd
from fastapi import HTTPException
from . import config
from .history import FIELDS, COLUMNS, persist_partition
from .locations import PLACES
from .upstream import get_json

def download(lat,lon,start,end,root=None):
    goal=end
    while start<=goal:
        stop=min(goal,date(start.year,12,31))
        raw=get_json(config.ARCHIVE_URL,{"latitude":lat,"longitude":lon,
          "start_date":start.isoformat(),"end_date":stop.isoformat(),"hourly":",".join(FIELDS),
          "timezone":"UTC","models":"era5","temperature_unit":"celsius",
          "wind_speed_unit":"kmh","precipitation_unit":"mm"})
        try:
            h=raw["hourly"]
            frame=pd.DataFrame({key:h[key] for key in COLUMNS})
            frame["time"]=pd.to_datetime(frame["time"],errors="raise")
            if frame.empty or frame.time.isna().any() or not frame.time.eq(frame.time.dt.floor("h")).all():
                raise ValueError("Empty or invalid hourly time series")
            frame=frame[frame.time.between(pd.Timestamp(start),pd.Timestamp(stop)+pd.Timedelta(hours=23))]
            if frame.empty:
                raise ValueError("No timestamps in requested year")
            for col in FIELDS:
                frame[col]=pd.to_numeric(frame[col],errors="coerce").astype("float64")
            rows=persist_partition(frame,lat,lon,start.year,root)
            print(f"{lat:.4f}, {lon:.4f} | {start} through {stop}: stored {rows:,} rows in year partition",flush=True)
        except (KeyError,TypeError,ValueError) as exc:
            raise RuntimeError("Archive response did not contain valid hourly weather data") from exc
        start=stop+timedelta(days=1)
        if start<=goal:
            time.sleep(.5)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--preset",choices=["nepal","starter"])
    group.add_argument("--coords",nargs=2,type=float,metavar=("LAT","LON"))
    parser.add_argument("--start",type=date.fromisoformat,required=True)
    parser.add_argument("--end",type=date.fromisoformat,required=True)
    parser.add_argument("--data-dir",type=Path,default=config.DATA_DIR)
    args=parser.parse_args()
    if args.start<date(1940,1,1) or args.end<args.start or args.end>date.today()-timedelta(days=6):
        parser.error("Use a range from 1940 onward ending at least six days ago (ERA5 archive lag).")
    if args.coords:
        if not (-90<=args.coords[0]<=90 and -180<=args.coords[1]<=180):
            parser.error("Coordinates out of range.")
        coords=[args.coords]
    else:
        selected=[p for p in PLACES if p[1]=="Nepal" and p[0]!="Itahari"]
        if args.preset=="starter":
            selected=selected[:3]
        coords=[(p[2],p[3]) for p in selected]
    try:
        for lat,lon in coords:
            download(round(lat,4),round(lon,4),args.start,args.end,args.data_dir)
            time.sleep(.5)
    except (HTTPException,RuntimeError,OSError) as exc:
        print("Ingestion stopped. Completed partitions remain saved. "+str(exc),file=sys.stderr)
        return 1
    return 0

if __name__=="__main__":
    sys.exit(main())
