"""Unit tests for ReliefSwarm's pure decision logic (no network, no framework)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import logic


def pt(lat, lng):
    return {"lat": lat, "lng": lng}


CENTER = pt(26.1445, 91.7362)


# ---------------------------------------------------------------- haversine
def test_haversine_known_distances():
    assert logic.haversine_km(CENTER, CENTER) == 0.0
    one_deg_lat = logic.haversine_km(pt(26.0, 91.0), pt(27.0, 91.0))
    assert 110.5 < one_deg_lat < 111.5
    near = logic.haversine_km(pt(26.16, 91.71), pt(26.17, 91.72))
    assert 1.3 < near < 1.7  # ~1.49 km


# ---------------------------------------------------------------- hazard score
def test_hazard_score_bounds_and_monotonicity():
    assert logic.hazard_score(0, 0, 0) == 0.0
    assert logic.hazard_score(500, 2000, 500) == 1.0  # saturates, never exceeds 1
    low = logic.hazard_score(5, 20, 10)
    high = logic.hazard_score(50, 180, 60)
    assert high > low
    assert logic.severity_label(0.9) == "critical"
    assert logic.severity_label(0.1) == "low"


# ---------------------------------------------------------------- route risk
def _zone(lat, lng, radius_km, severity, name="zone"):
    return {
        "name": name,
        "center": pt(lat, lng),
        "radius_km": radius_km,
        "severity": severity,
    }


def test_route_risk_safe_route_is_zero():
    route = logic.interpolate_route(pt(26.20, 91.70), pt(26.20, 91.78))
    risk, hits = logic.route_risk(route, [_zone(26.05, 91.74, 2.0, 0.9)], [])
    assert risk == 0.0 and hits == []


def test_route_risk_crossing_critical_zone_is_high():
    route = logic.interpolate_route(pt(26.1445, 91.71), pt(26.1445, 91.76))
    zones = [_zone(26.1445, 91.735, 2.5, 0.85, "rain cell")]
    risk, _hits = logic.route_risk(route, zones, [])
    assert risk > 0.5
    assert logic.critical_exposure(route, zones) == ["rain cell"]


def test_route_risk_blockage_imposes_floor():
    route = logic.interpolate_route(pt(26.1445, 91.71), pt(26.1445, 91.76))
    blockages = [
        {
            "name": "Causeway",
            "from": pt(26.1445, 91.73),
            "to": pt(26.1445, 91.74),
            "active": True,
        }
    ]
    risk, hits = logic.route_risk(route, [], blockages)
    assert risk >= 0.85
    assert any("blocked" in h for h in hits)
    # inactive blockage is ignored
    blockages[0]["active"] = False
    assert logic.route_risk(route, [], blockages)[0] == 0.0


def test_detour_bow_reduces_risk():
    a, b = pt(26.10, 91.71), pt(26.10, 91.77)
    zones = [_zone(26.10, 91.74, 2.0, 0.9)]
    direct_risk, _ = logic.route_risk(logic.interpolate_route(a, b, n=12), zones, [])
    detour_risk, _ = logic.route_risk(
        logic.interpolate_route(a, b, n=12, bow_lat=0.04), zones, []
    )
    assert detour_risk < direct_risk


# ---------------------------------------------------------------- allocation
def _supplier(sid, lat, lng, inv, reliability=0.9, lead=30, online=True):
    return {
        "id": sid,
        "name": sid,
        "lat": lat,
        "lng": lng,
        "inventory": inv,
        "reliability": reliability,
        "lead_time_min": lead,
        "online": online,
    }


def test_allocation_prefers_stock_and_reliability():
    shelter = pt(26.1445, 91.7362)
    sparse = _supplier("NEAR-POOR", 26.15, 91.74, {"food": 10}, reliability=0.6)
    rich = _supplier("FAR-RICH", 26.20, 91.80, {"food": 5000}, reliability=0.99)
    allocs, unmet = logic.allocate_inventory({"food": 1000}, [sparse, rich], shelter)
    assert unmet == {}
    assert allocs[0]["items"] == {"food": 990} or allocs[0]["supplier_id"] == "FAR-RICH"
    total = sum(a["items"]["food"] for a in allocs)
    assert total == 1000


def test_allocation_partial_fulfilment_and_offline_excluded():
    shelter = pt(26.1445, 91.7362)
    a = _supplier("A", 26.15, 91.74, {"water": 300})
    off = _supplier("OFF", 26.145, 91.737, {"water": 9999}, online=False)
    allocs, unmet = logic.allocate_inventory({"water": 1000}, [off, a], shelter)
    assert unmet == {"water": 700}
    assert all(x["supplier_id"] == "A" for x in allocs)


def test_allocation_respects_reserved_stock_conflict():
    # Commander arbitration: stock reserved for another mission is not re-promised
    shelter = pt(26.1445, 91.7362)
    a = _supplier("A", 26.15, 91.74, {"medicine": 100})
    _allocs, unmet = logic.allocate_inventory(
        {"medicine": 80}, [a], shelter, reserved={("A", "medicine"): 60}
    )
    assert unmet == {"medicine": 40}


def test_allocation_does_not_mutate_inventory():
    shelter = pt(26.1445, 91.7362)
    a = _supplier("A", 26.15, 91.74, {"food": 500})
    logic.allocate_inventory({"food": 100}, [a], shelter)
    assert a["inventory"]["food"] == 500


# ---------------------------------------------------------------- vehicle matching
def _vehicle(cid, lat, lng, cap, vtype="truck", status="idle", fuel=80):
    return {
        "id": cid,
        "name": cid,
        "lat": lat,
        "lng": lng,
        "capacity": cap,
        "type": vtype,
        "status": status,
        "fuel": fuel,
    }


def test_match_vehicle_capacity_and_status():
    pickup = pt(26.1445, 91.7362)
    vehicles = [
        _vehicle("SMALL", 26.145, 91.737, 100),
        _vehicle("BUSY", 26.145, 91.737, 900, status="en-route"),
    ]
    assert logic.match_vehicle(500, pickup, vehicles) is None


def test_match_vehicle_right_sizes_and_types():
    pickup = pt(26.1445, 91.7362)
    vehicles = [
        _vehicle("BIG-FAR", 26.30, 91.90, 550),
        _vehicle("VAN-NEAR", 26.145, 91.737, 220, vtype="van"),
        _vehicle("BOAT", 26.145, 91.737, 400, vtype="boat"),
    ]
    assert logic.match_vehicle(200, pickup, vehicles)["id"] == "VAN-NEAR"
    # boat loads never steal land vehicles and vice versa
    assert (
        logic.match_vehicle(300, pickup, vehicles, vehicle_type="boat")["id"] == "BOAT"
    )
    assert logic.match_vehicle(300, pickup, vehicles)["id"] == "BIG-FAR"


# ---------------------------------------------------------------- store seed sanity
def test_store_seed_shape():
    from app.store import Store

    s = Store()
    snap = s.snapshot()
    assert len(snap["shelters"]) == 6
    assert len(snap["suppliers"]) == 8
    assert len(snap["vehicles"]) == 10
    assert snap["kpis"]["supplies_needed"] > 0
    assert snap["incident"]["center"]["lat"] == 26.1445


# ---------------------------------------------------------------- forecast agent logic
def test_forecast_risk_river_low_elevation_highest():
    heavy = [35.0, 30.0]
    causeway = logic.forecast_segment_risk(
        heavy, 60, 20, elev_m=37.5, river_dist_km=0.4
    )
    bridge = logic.forecast_segment_risk(heavy, 60, 20, elev_m=52.0, river_dist_km=2.1)
    assert causeway > bridge
    assert 0.5 < causeway <= 1.0


def test_forecast_risk_monotonic_in_rain_and_longer_window():
    dry = logic.forecast_segment_risk([2.0, 1.0], 20, 10, 40.0, 1.0)
    wet = logic.forecast_segment_risk([30.0, 25.0], 20, 10, 40.0, 1.0)
    longer = logic.forecast_segment_risk([30.0, 25.0, 20.0, 15.0], 20, 10, 40.0, 1.0)
    assert wet > dry
    assert longer >= wet


def test_forecast_risk_bounds():
    assert logic.forecast_segment_risk([0, 0], 0, 0, 60, 5.0) == 0.0
    assert logic.forecast_segment_risk([80, 80, 80], 300, 100, 35, 0.1) == 1.0


# ---------------------------------------------------------------- dispatch scoring
def test_score_assignment_risky_route_scores_worse():
    safe = logic.score_assignment(
        eta_min=20,
        risk=0.05,
        capacity=500,
        load=450,
        fuel_pct=90,
        distance_km=2,
        shelter_priority=2,
    )
    risky = logic.score_assignment(
        eta_min=20,
        risk=0.8,
        capacity=500,
        load=450,
        fuel_pct=90,
        distance_km=2,
        shelter_priority=2,
    )
    assert risky["total"] > safe["total"]
    assert risky["breakdown"]["risk"] > safe["breakdown"]["risk"]


def test_score_assignment_right_sized_and_fuelled_wins():
    right = logic.score_assignment(
        eta_min=25,
        risk=0.1,
        capacity=550,
        load=500,
        fuel_pct=95,
        distance_km=3,
        shelter_priority=3,
    )
    oversized_thirsty = logic.score_assignment(
        eta_min=25,
        risk=0.1,
        capacity=550,
        load=500,
        fuel_pct=20,
        distance_km=3,
        shelter_priority=3,
    )
    assert right["total"] < oversized_thirsty["total"]
    # breakdown is visible and sums to the total (within rounding)
    parts = sum(right["breakdown"].values())
    assert abs(parts - right["total"]) < 0.01
    assert 0.0 <= right["confidence"] <= 1.0
