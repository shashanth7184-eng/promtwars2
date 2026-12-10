"""Pure, testable decision logic for ReliefSwarm agents.

No I/O here: weather scoring, route risk, inventory allocation and vehicle
matching are deterministic functions over plain dicts, so they are unit-tested
in backend/tests/test_logic.py without network or framework dependencies.
"""

from __future__ import annotations

import math

EARTH_KM = 6371.0


def haversine_km(a: dict, b: dict) -> float:
    lat1 = math.radians(a["lat"])
    lng1 = math.radians(a["lng"])
    lat2 = math.radians(b["lat"])
    lng2 = math.radians(b["lng"])
    dlat = lat2 - lat1
    dlng = lng2 - lng1
    h = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    )
    return 2 * EARTH_KM * math.asin(min(1.0, math.sqrt(h)))


def hazard_score(rain_mm_hr: float, rain_24h_mm: float, wind_kmh: float) -> float:
    """0..1 flood/wind hazard score from Open-Meteo-style aggregates."""
    s = (
        (min(rain_mm_hr, 60) / 60) * 0.5
        + (min(rain_24h_mm, 250) / 250) * 0.3
        + (min(wind_kmh, 120) / 120) * 0.2
    )
    return round(max(0.0, min(1.0, s)), 3)


def severity_label(score: float) -> str:
    if score >= 0.75:
        return "critical"
    if score >= 0.5:
        return "high"
    if score >= 0.3:
        return "moderate"
    return "low"


def point_segment_km(p: dict, a: dict, b: dict) -> float:
    """Distance from p to segment a-b in km (equirectangular approximation)."""
    lat0 = math.radians(p["lat"])
    kx = 111.32 * math.cos(lat0)
    ky = 110.57

    def xy(q):
        return ((q["lng"] - p["lng"]) * kx, (q["lat"] - p["lat"]) * ky)

    ax, ay = xy(a)
    bx, by = xy(b)
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(ax, ay)
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy)


def route_risk(
    points: list[dict], hazards: list[dict], blockages: list[dict]
) -> tuple[float, list[str]]:
    """Risk 0..1 for a route polyline.

    - Hazard circles: sampled route fraction inside × severity (max zone weight).
    - Blockage segments: any route point within 120 m of an active blockage
      imposes a heavy floor (0.85) on the score — the road is simply gone.
    Returns (risk, human-readable hit descriptions).
    """
    if not points:
        return 1.0, ["empty route"]
    hits: list[str] = []
    worst = 0.0
    for hz in hazards:
        center = hz["center"]
        radius = hz.get("radius_km", 1.0)
        inside = sum(1 for p in points if haversine_km(p, center) <= radius)
        frac = inside / len(points)
        if frac > 0:
            # a route spending 45%+ of its length in a zone is effectively inside it;
            # weight exposure superlinearly because flood depth is unknown mid-crossing
            score = hz.get("severity", 0.5) * min(1.0, frac * 2.2)
            worst = max(worst, score)
            hits.append(
                f"{frac:.0%} of route inside '{hz.get('name', 'hazard zone')}' "
                f"(severity {hz.get('severity', 0.5):.2f})"
            )
    for bl in blockages:
        if not bl.get("active", True):
            continue
        d = min(point_segment_km(p, bl["from"], bl["to"]) for p in points)
        if d <= 0.12:
            worst = max(worst, 0.85)
            hits.append(
                f"route passes {d*1000:.0f} m from blocked segment '{bl.get('name', 'road')}'"
            )
    return round(min(1.0, worst), 3), hits


def critical_exposure(
    points: list[dict], hazards: list[dict], min_severity: float = 0.8
) -> list[str]:
    """Names of critical (severity ≥ min) zones the route physically crosses.

    Flood depth mid-crossing is unknown, so any crossing of a critical zone
    is treated as unsafe regardless of the fractional risk score.
    """
    hits = []
    for hz in hazards:
        if hz.get("severity", 0) < min_severity:
            continue
        if any(
            haversine_km(p, hz["center"]) <= hz.get("radius_km", 1.0) for p in points
        ):
            hits.append(hz.get("name", "critical hazard zone"))
    return hits


def path_length_km(points: list[dict]) -> float:
    return sum(haversine_km(points[i], points[i + 1]) for i in range(len(points) - 1))


def interpolate_route(a: dict, b: dict, n: int = 8, bow_lat: float = 0.0) -> list[dict]:
    """Straight-line fallback route with an optional latitude bow (detour)."""
    pts = []
    for i in range(n + 1):
        t = i / n
        bow = bow_lat * math.sin(math.pi * t)
        pts.append(
            {
                "lat": round(a["lat"] + (b["lat"] - a["lat"]) * t + bow, 6),
                "lng": round(a["lng"] + (b["lng"] - a["lng"]) * t, 6),
            }
        )
    return pts


def supplier_score(supplier: dict, shelter: dict, items: dict) -> float:
    """Higher is better: stock coverage, reliability, proximity, lead time."""
    inv = supplier.get("inventory", {})
    coverable = sum(min(inv.get(it, 0), qty) for it, qty in items.items())
    total = max(1, sum(items.values()))
    coverage = coverable / total
    dist = haversine_km(supplier, shelter)
    proximity = 1.0 / (1.0 + dist / 5.0)  # ~0.33 at 10 km
    lead = 1.0 / (1.0 + supplier.get("lead_time_min", 30) / 60.0)
    return round(
        0.45 * coverage
        + 0.25 * supplier.get("reliability", 0.8)
        + 0.20 * proximity
        + 0.10 * lead,
        4,
    )


def allocate_inventory(
    needs: dict, suppliers: list[dict], shelter: dict, reserved: dict | None = None
) -> tuple[list[dict], dict]:
    """Greedy allocation across suppliers (partial fulfilment supported).

    reserved: {(supplier_id, item): qty} already promised to other missions —
    the Commander uses this to arbitrate stock conflicts.
    Returns (allocations, unmet) where allocations = [{supplier_id, items}].
    Does NOT mutate supplier inventory (caller commits).
    """
    reserved = reserved or {}
    remaining = dict(needs)
    allocations: list[dict] = []
    online = [s for s in suppliers if s.get("online", True)]
    ranked = sorted(
        online, key=lambda s: supplier_score(s, shelter, needs), reverse=True
    )
    avail = {
        s["id"]: {
            it: max(0, q - reserved.get((s["id"], it), 0))
            for it, q in s.get("inventory", {}).items()
        }
        for s in ranked
    }
    for sup in ranked:
        if not any(v > 0 for v in remaining.values()):
            break
        take = {}
        for item, qty in list(remaining.items()):
            got = min(qty, avail[sup["id"]].get(item, 0))
            if got > 0:
                take[item] = got
                remaining[item] = qty - got
        if take:
            allocations.append(
                {"supplier_id": sup["id"], "supplier_name": sup["name"], "items": take}
            )
    unmet = {k: v for k, v in remaining.items() if v > 0}
    return allocations, unmet


def match_vehicle(
    items_total: int,
    pickup: dict,
    vehicles: list[dict],
    vehicle_type: str | None = None,
) -> dict | None:
    """Best idle vehicle for a load: capacity fit, proximity, fuel, type bonus."""
    best, best_score = None, -1.0
    for v in vehicles:
        if v.get("status") != "idle":
            continue
        if vehicle_type == "boat" and v["type"] != "boat":
            continue
        if vehicle_type != "boat" and v["type"] == "boat":
            continue
        cap = v.get("capacity", 0)
        if cap < items_total:
            continue
        dist = haversine_km(pickup, v)
        fit = 1.0 - (cap - items_total) / max(cap, 1)  # prefer right-sized
        prox = 1.0 / (1.0 + dist / 3.0)
        fuel = v.get("fuel", 50) / 100.0
        score = 0.4 * fit + 0.4 * prox + 0.2 * fuel
        if score > best_score:
            best, best_score = v, score
    return best


def unmet_needs(shelter: dict) -> dict:
    needs, delivered = shelter.get("needs", {}), shelter.get("delivered", {})
    return {
        it: max(0, q - delivered.get(it, 0))
        for it, q in needs.items()
        if q - delivered.get(it, 0) > 0
    }


# --------------------------------------------------------------------------- #
# Predictive flood risk (Forecast Agent heuristics)
# --------------------------------------------------------------------------- #
def forecast_segment_risk(
    rain_next_h_mm: list[float],
    rain_24h_mm: float,
    wind_kmh: float,
    elev_m: float,
    river_dist_km: float,
) -> float:
    """Predicted flood risk (0..1) for a road segment over the forecast window.

    Base hazard comes from forecast rainfall accumulation; low elevation and
    river proximity amplify it (water has somewhere to go — the road).
    """
    total = sum(rain_next_h_mm)
    peak = max(rain_next_h_mm) if rain_next_h_mm else 0.0
    base = hazard_score(peak, rain_24h_mm + total, wind_kmh)
    proximity = max(0.35, min(1.7, 1.55 - river_dist_km * 0.38))  # at river → ×1.55
    elevation = max(
        0.5, min(1.35, 1.32 - (elev_m - 35.0) / 38.0)
    )  # 37 m → ×1.27, 52 m → ×0.87
    return round(max(0.0, min(1.0, base * proximity * elevation)), 3)


# --------------------------------------------------------------------------- #
# Multi-objective dispatch scoring
# --------------------------------------------------------------------------- #
def score_assignment(
    *,
    eta_min: float,
    risk: float,
    capacity: int,
    load: int,
    fuel_pct: float,
    distance_km: float,
    shelter_priority: int = 1,
    confidence: float = 0.85,
) -> dict:
    """Weighted score (lower is better) with a visible breakdown.

    Objectives: ETA, route risk, capacity fit, fuel reserve, dead-head distance.
    Shelter priority scales urgency: a top-priority shelter discounts ETA so its
    best vehicle is chosen even if a nearer vehicle exists for a quieter shelter
    (conflicts across missions are arbitrated by the Commander).
    """
    fit_penalty = 1.0 - min(1.0, load / max(1, capacity))  # right-sized vehicle wins
    priority_factor = (
        1.0 + min(shelter_priority, 5) * 0.06
    )  # ≤ ×1.30 urgency discount on ETA
    eta_term = (eta_min / priority_factor) / 60.0
    risk_term = risk * 1.4  # safety weighted highest
    fuel_term = max(0.0, (60.0 - fuel_pct)) / 60.0 * 0.5  # penalise <60% tanks
    dist_term = distance_km / 25.0
    fit_term = fit_penalty * 0.6
    total = eta_term + risk_term + fuel_term + dist_term + fit_term
    return {
        "total": round(total, 3),
        "breakdown": {
            "eta": round(eta_term, 3),
            "risk": round(risk_term, 3),
            "fuel": round(fuel_term, 3),
            "distance": round(dist_term, 3),
            "capacity_fit": round(fit_term, 3),
        },
        "eta_min": eta_min,
        "risk": risk,
        "confidence": confidence,
    }
