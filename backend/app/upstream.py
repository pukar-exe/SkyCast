import time
from collections import OrderedDict
from threading import Lock
import httpx
from fastapi import HTTPException

_cache = OrderedDict()
_lock = Lock()

def get_json(url, params, ttl=0):
    key = (url, tuple(sorted(params.items())))
    if ttl:
        with _lock:
            hit = _cache.get(key)
            if hit and time.monotonic() - hit[0] < ttl:
                _cache.move_to_end(key)
                return hit[1]
    try:
        response = httpx.get(url, params=params, timeout=httpx.Timeout(45, connect=8))
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or data.get("error"):
            raise ValueError("Unexpected response")
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Weather provider timed out. Please retry.") from exc
    except httpx.HTTPStatusError as exc:
        status = 503 if exc.response.status_code == 429 else 502
        raise HTTPException(status, "Weather provider could not fulfill this request. Please retry later.") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(502, "Weather provider unavailable or returned invalid data.") from exc
    if ttl:
        with _lock:
            _cache[key] = (time.monotonic(), data)
            _cache.move_to_end(key)
            while len(_cache) > 256:
                _cache.popitem(last=False)
    return data
