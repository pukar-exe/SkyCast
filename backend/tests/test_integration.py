import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from app.main import app

class IntegratedApiTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)
    def test_same_origin_pages_and_assets(self):
        for path,needle in [("/", "SkyCast"),("/analytics.html","Weather intelligence"),("/styles.css","nav-wrap"),("/js/weather.js","adaptDashboard"),("/js/analytics.js","history/analytics")]:
            r=self.client.get(path)
            self.assertEqual(r.status_code,200,path)
            self.assertIn(needle,r.text)
    def test_demo_aqi_is_explicitly_unavailable(self):
        r=self.client.get("/api/v1/weather/air-quality?mode=demo")
        self.assertEqual(r.status_code,200)
        self.assertIsNone(r.json()["us_aqi"])
        self.assertEqual(r.json()["mode"],"demo")
    def test_live_aqi_proxy(self):
        with patch("app.weather.get_json",return_value={"current":{"us_aqi":43,"time":"2024-12-24T10:00"}}) as mock:
            r=self.client.get("/api/v1/weather/air-quality?mode=live")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["us_aqi"],43)
        self.assertEqual(mock.call_args.args[1]["current"],"us_aqi")
    def test_day_fields_and_popular_places(self):
        for lat,lon in [(27.7172,85.324),(26.6667,87.2833),(51.5072,-.1276)]:
            d=self.client.get(f"/api/v1/weather/dashboard?mode=demo&latitude={lat}&longitude={lon}").json()
            self.assertIn("surface_pressure",d["current"])
            self.assertIsNotNone(d["daily"][0]["precipitation_sum"])
            self.assertEqual(len(d["hourly"]),24)
    def test_model_holdout_series(self):
        d=self.client.get("/api/v1/ml/next-day?mode=demo").json()
        e=d["evaluation"]
        self.assertEqual(len(e["recent_holdout"]),30)
        self.assertGreaterEqual(e["recent_holdout"][0]["date"],e["test_start"])
        self.assertIn("predicted_c",e["recent_holdout"][0])
