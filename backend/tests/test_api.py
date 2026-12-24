import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch
import pandas as pd
from fastapi.testclient import TestClient
from app.main import app
from app import config
from app.history import COLUMNS, FIELDS, persist_partition, load_hourly, analytics, complete_daily
from app.model import features
from app.weather import demo_raw, direction

LAT, LON=27.7172,85.324
API="/api/v1"

class BackendTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)
    def test_health_and_docs(self):
        self.assertEqual(self.client.get("/health").json()["status"],"ok")
        self.assertEqual(self.client.get("/openapi.json").status_code,200)
    def test_demo_dashboard(self):
        r=self.client.get(API+"/weather/dashboard?mode=demo")
        self.assertEqual(r.status_code,200)
        data=r.json()
        self.assertEqual(data["mode"],"demo")
        self.assertEqual(data["location"]["timezone"],"Asia/Kathmandu")
        self.assertEqual(len(data["hourly"]),24)
        self.assertEqual(len(data["daily"]),7)
        self.assertEqual(data["current"]["visibility"],10)
        self.assertEqual(data["current"]["wind_direction"],"NW")
        self.assertEqual(data["highlights"]["max_temperature"],data["current"]["max_temperature"])
        self.assertGreater(data["hourly"][0]["time"],data["current"]["time"])
    def test_live_dashboard_mapping_and_request(self):
        raw=demo_raw(LAT,LON)
        raw["current"]["visibility"]=None
        with patch("app.weather.get_json",return_value=raw) as upstream:
            d=self.client.get(API+"/weather/dashboard").json()
        self.assertEqual(d["mode"],"live")
        self.assertIsNone(d["current"]["visibility"])
        self.assertEqual(upstream.call_args.args[1]["timezone"],"auto")
        self.assertIn("weather_code",upstream.call_args.args[1]["daily"])
    def test_upstream_failure_not_synthetic(self):
        from fastapi import HTTPException
        with patch("app.weather.get_json",side_effect=HTTPException(502,"unavailable")):
            r=self.client.get(API+"/weather/dashboard")
        self.assertEqual(r.status_code,502)
    def test_bad_upstream_timeline(self):
        raw=demo_raw(LAT,LON)
        raw["hourly"]["time"]=[]
        with patch("app.weather.get_json",return_value=raw):
            self.assertEqual(self.client.get(API+"/weather/dashboard").status_code,502)
    def test_demo_search_and_validation(self):
        response=self.client.get(API+"/locations?q=kath&mode=demo").json()
        self.assertEqual(response["results"][0]["name"],"Kathmandu")
        self.assertEqual(self.client.get(API+"/locations?q=noresults&mode=demo").json()["results"],[])
        self.assertEqual(self.client.get(API+"/weather/dashboard?latitude=100").status_code,422)
        self.assertEqual(self.client.get(API+"/weather/dashboard?mode=invalid").status_code,422)
        self.assertEqual(self.client.get(API+"/weather/dashboard?mode=demo&latitude=1&longitude=1").status_code,404)
    def test_live_search_mapping(self):
        fixture={"results":[{"id":1,"name":"Kathmandu","latitude":LAT,"longitude":LON,"country":"Nepal","timezone":"Asia/Kathmandu"}]}
        with patch("app.weather.get_json",return_value=fixture):
            r=self.client.get(API+"/locations?q=Kathmandu")
        self.assertEqual(r.json()["results"][0]["country"],"Nepal")
    def test_demo_analytics(self):
        r=self.client.get(API+"/history/analytics?mode=demo&start=2023-01-01&end=2023-12-31&group_by=month")
        self.assertEqual(r.status_code,200)
        data=r.json()
        self.assertEqual(data["hourly_rows"],8760)
        self.assertEqual(len(data["groups"]),12)
        self.assertEqual(data["complete_temperature_days"],365)
        self.assertEqual(data["missing_hours_in_loaded_span"],0)
    def test_historical_missing(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(config,"DATA_DIR",Path(tmp)):
            self.assertEqual(self.client.get(API+"/history/analytics").status_code,404)
            self.assertEqual(self.client.get(API+"/history/datasets").json()["datasets"],[])
    def test_parquet_merge_filter_and_coverage(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(config,"DATA_DIR",Path(tmp)):
            times=pd.date_range("2023-01-01",periods=48,freq="h")
            frame=pd.DataFrame({"time":times,**{field:[1.0]*48 for field in FIELDS}})
            persist_partition(frame.iloc[:24],LAT,LON,2023)
            persist_partition(frame,LAT,LON,2023)
            self.assertEqual(len(load_hourly(LAT,LON,"live")),48)
            self.assertEqual(len(load_hourly(LAT,LON,"live",date(2023,1,2),date(2023,1,2))),24)
            r=self.client.get(API+"/history/datasets").json()
            self.assertEqual(r["datasets"][0]["hourly_rows"],48)
            result=analytics(LAT,LON,"live")
            self.assertEqual(result["groups"][0]["rainfall_total_mm"],48)
            incomplete=complete_daily(frame.iloc[:23])
            self.assertTrue(pd.isna(incomplete.rainfall_mm.iloc[0]))
    def test_ingestion_fixture(self):
        from app.ingest import download
        h={"time":pd.date_range("2023-12-31",periods=24,freq="h").strftime("%Y-%m-%dT%H:%M").tolist()}
        h.update({field:[1.0]*24 for field in FIELDS})
        with tempfile.TemporaryDirectory() as tmp, patch("app.ingest.get_json",return_value={"hourly":h}) as mock:
            download(LAT,LON,date(2023,12,31),date(2023,12,31),tmp)
            self.assertEqual(mock.call_args.args[1]["models"],"era5")
            self.assertEqual(len(load_hourly(LAT,LON,"live",root=tmp)),24)
    def test_model_features_do_not_use_target_day(self):
        dates=pd.date_range("2024-01-01",periods=10)
        frame=pd.DataFrame({"temperature_mean":list(range(10)),"humidity_mean":[10]*10,"rainfall_mm":[1]*10},index=dates)
        changed=frame.copy()
        changed.iloc[-1]=999
        pd.testing.assert_series_equal(features(frame).iloc[-1],features(changed).iloc[-1])
        self.assertEqual(features(frame).iloc[-1]["lag_1"],8)
    def test_demo_ml(self):
        r=self.client.get(API+"/ml/next-day?mode=demo")
        self.assertEqual(r.status_code,200)
        data=r.json()
        self.assertEqual(data["mode"],"demo")
        self.assertIn("Synthetic",data["source"])
        e=data["evaluation"]
        self.assertLess(e["train_end"],e["test_start"])
        self.assertGreaterEqual(e["model"]["mae_c"],0)
        self.assertIn("mae_c",e["persistence_baseline"])
        self.assertEqual(data["prediction"]["target_date"],"2025-01-01")
        self.assertIsNotNone(data["prediction"]["temperature_mean_c"])
    def test_compass(self):
        self.assertEqual(direction(0),"N")
        self.assertEqual(direction(360),"N")
        self.assertEqual(direction(315),"NW")
        self.assertIsNone(direction(None))

if __name__=="__main__":
    unittest.main()
