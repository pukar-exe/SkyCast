"""Next-day mean temperature regression; chronological holdout, no future features."""
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from fastapi import HTTPException
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from .history import load_hourly, complete_daily, SOURCE

FEATURES=["lag_1","lag_2","lag_3","lag_7","rolling_mean_7","prior_humidity",
          "prior_rainfall","season_sin","season_cos"]

def features(daily):
    t=daily.temperature_mean
    out=pd.DataFrame(index=daily.index)
    for lag in (1,2,3,7):
        out[f"lag_{lag}"]=t.shift(lag)
    out["rolling_mean_7"]=t.shift(1).rolling(7,min_periods=7).mean()
    out["prior_humidity"]=daily.humidity_mean.shift(1)
    out["prior_rainfall"]=daily.rainfall_mm.shift(1)
    out["season_sin"]=np.sin(2*np.pi*out.index.dayofyear/365.25)
    out["season_cos"]=np.cos(2*np.pi*out.index.dayofyear/365.25)
    return out

def estimator():
    return HistGradientBoostingRegressor(max_iter=100,max_leaf_nodes=15,learning_rate=.08,random_state=42)

def scores(actual,predicted):
    return {"mae_c":round(float(mean_absolute_error(actual,predicted)),3),
            "rmse_c":round(float(np.sqrt(mean_squared_error(actual,predicted))),3)}

def train_predict(lat,lon,mode):
    daily=complete_daily(load_hourly(lat,lon,mode))
    f=features(daily)
    # Time index includes missing dates, so every lag means a true calendar-day lag.
    all_rows=f.join(daily.temperature_mean.rename("target")).dropna()
    if len(all_rows)<180:
        raise HTTPException(422,"At least 180 complete feature/target days are required. Ingest more history.")
    split=int(len(all_rows)*.8)
    train,test=all_rows.iloc[:split],all_rows.iloc[split:]
    mdl=estimator()
    mdl.fit(train[FEATURES],train.target)
    predicted=mdl.predict(test[FEATURES])
    baseline=test.lag_1.to_numpy()
    # Test rows use only their own preceding observed days: a rolling one-step-ahead evaluation.
    evaluation={"strategy":"Chronological 80/20 holdout; rolling one-day-ahead evaluation",
      "train_days":len(train),"test_days":len(test),
      "train_end":str(train.index[-1].date()),"test_start":str(test.index[0].date()),
      "test_end":str(test.index[-1].date()),"model":scores(test.target,predicted),
      "persistence_baseline":scores(test.target,baseline),
      "recent_holdout":[{"date":str(dt.date()),"actual_c":round(float(a),2),"predicted_c":round(float(b),2),"baseline_c":round(float(c),2)} for dt,a,b,c in list(zip(test.index,test.target,predicted,baseline))[-30:]]}
    mdl.fit(all_rows[FEATURES],all_rows.target)
    latest=daily.temperature_mean.last_valid_index()
    target_date=latest+pd.Timedelta(days=1)
    extension=daily.reindex(pd.date_range(daily.index[0],target_date,freq="D")).loc[:target_date]
    row=features(extension).loc[[target_date],FEATURES]
    prediction=None
    if not row.isna().any(axis=None):
        prediction=round(float(mdl.predict(row)[0]),2)
    today=datetime.now(timezone.utc).date()
    return {"mode":mode,"source":SOURCE if mode=="live" else "Synthetic historical demo; metrics are not evidence of real-world accuracy",
      "algorithm":"Histogram Gradient Boosting Regression","target":"Next UTC calendar day mean temperature",
      "latitude":lat,"longitude":lon,"features":FEATURES,"evaluation":evaluation,
      "latest_complete_temperature_date":str(latest.date()),"prediction":{
       "target_date":str(target_date.date()),"temperature_mean_c":prediction,
       "persistence_baseline_c":round(float(daily.loc[latest,"temperature_mean"]),2),
       "is_past_target":target_date.date()<today,
       "note":"One day after the latest complete archive day, not necessarily tomorrow. A null prediction means recent lag data are missing."},
      "training_rows_after_refit":len(all_rows)}
