"""External data providers with graceful fallbacks.

Weather: Open-Meteo (free, no key). Routing: OSRM public demo server.
Both are wrapped so any failure returns None and callers use the built-in
models — the dashboard shows a degraded-mode badge via store.meta.
"""

from __future__ import annotations

import os
import time

import httpx

from . import logic

WEATHER_URL = os.getenv("WEATHER_API_URL", "https://api.open-meteo.com/v1/forecast")
ROUTING_SERVER = os.getenv("ROUTING_SERVER", "https://router.project-osrm.org")

# --- tiny TTL caches (demo scale: dict + monotonic clock is enough) ----------
_weather_cache: dict = {}
_route_cache: dict = {}
WEATHER_TTL_S = 60.0
ROUTE_TTL_S = 300.0


async def fetch_weather(lat: float, lng: float) -> dict | None:
    """Current rain/wind + 24h accumulation from Open-Meteo, or None (TTL-cached)."""
    key = (round(lat, 2), round(lng, 2))
    hit = _weather_cache.get(key)
    if hit and time.monotonic() - hit[0] < WEATHER_TTL_S:
        return hit[1]
    params = {
        "latitude": lat,
        "longitude": lng,
        "current": "rain,wind_speed_10m",
        "hourly": "precipitation",
        "forecast_days": 2,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            r = await client.get(WEATHER_URL, params=params)
            r.raise_for_status()
            d = r.json()
        cur = d.get("current", {})
        hourly = d.get("hourly", {}).get("precipitation", [])
        times = d.get("hourly", {}).get("time", [])
        rain_24h = float(sum(hourly[-24:])) if hourly else 0.0
        # next 8 forecast hours (rain mm per hour) for the Forecast Agent
        forecast = (
            [{"t": times[i], "rain_mm": float(hourly[i])} for i in range(len(hourly))][
                -8:
            ]
            if hourly
            else []
        )
        result = {
            "rain_mm_hr": float(cur.get("rain", 0.0)),
            "rain_24h_mm": rain_24h,
            "wind_kmh": float(cur.get("wind_speed_10m", 0.0)),
            "forecast": forecast,
            "source": "open-meteo",
        }
        _weather_cache[key] = (time.monotonic(), result)
        return result
    except Exception:
        return None


async def fetch_route_osrm(a: dict, b: dict) -> list[dict] | None:
    """Driving route from the OSRM public demo server, or None (TTL-cached)."""
    key = (
        round(a["lat"], 3),
        round(a["lng"], 3),
        round(b["lat"], 3),
        round(b["lng"], 3),
    )
    hit = _route_cache.get(key)
    if hit and time.monotonic() - hit[0] < ROUTE_TTL_S:
        return hit[1]
    url = (
        f"{ROUTING_SERVER}/route/v1/driving/{a['lng']},{a['lat']};{b['lng']},{b['lat']}"
    )
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            r = await client.get(
                url, params={"overview": "full", "geometries": "geojson"}
            )
            r.raise_for_status()
            coords = r.json()["routes"][0]["geometry"]["coordinates"]
        result = [{"lat": round(c[1], 6), "lng": round(c[0], 6)} for c in coords]
        _route_cache[key] = (time.monotonic(), result)
        return result
    except Exception:
        return None


def fallback_route(
    a: dict, b: dict, hazards: list[dict], blockages: list[dict]
) -> list[dict]:
    """Straight-line route; if it crosses a hazard, bow north (higher ground)."""
    direct = logic.interpolate_route(a, b, n=10)
    risk, _ = logic.route_risk(direct, hazards, blockages)
    if risk > 0.45:
        detour = logic.interpolate_route(a, b, n=12, bow_lat=0.035)
        risk_d, _ = logic.route_risk(detour, hazards, blockages)
        if risk_d < risk:
            return detour
    return direct
