"""API, bus, LLM-fallback and edge-case tests (deterministic: external
weather/routing providers are stubbed to their fallback paths)."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient

from app import logic


@pytest.fixture(scope="module")
def client(monkeypatch_module):
    from app import providers

    async def no_weather(lat, lng):
        return None

    async def no_route(a, b):
        return None

    providers.fetch_weather = no_weather
    providers.fetch_route_osrm = no_route

    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def monkeypatch_module():
    # module-scoped monkeypatch substitute (pytest's monkeypatch is function-scoped)
    import pytest as _pt

    yield _pt.MonkeyPatch.context()


# --------------------------------------------------------------------- bus
def test_message_bus_fanout_and_log():
    from app.bus import MessageBus
    from app.store import Store

    async def scenario():
        store = Store()
        bus = MessageBus(store)
        q = bus.register("Listener")
        mine = bus.register("Sender")
        await bus.publish("Sender", "Listener", "PING", {"x": 1}, "test reasoning")
        msg = await asyncio.wait_for(q.get(), timeout=2)
        assert msg["type"] == "PING" and msg["reasoning"] == "test reasoning"
        assert mine.empty()  # sender does not receive its own message
        assert store.messages[-1]["type"] == "PING"

    asyncio.run(scenario())


# --------------------------------------------------------------------- llm mock fallback
def test_llm_mock_mode_without_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    from app.llm import LLMProvider, mock_sitrep

    provider = LLMProvider()
    assert provider.mode == "mock"
    facts = {
        "kpis": {
            "supplies_delivered": 5,
            "supplies_needed": 10,
            "missions_active": 1,
            "routes_replanned": 0,
            "unsafe_avoided": 0,
            "people_served": 0,
            "population_total": 100,
        },
        "weather": {"rain_mm_hr": 3, "hazard_score": 0.1, "source": "simulated-model"},
        "low_shelters": [],
    }
    out = mock_sitrep(facts)
    assert "5/10" in out.headline


# --------------------------------------------------------------------- edge cases
def test_allocation_empty_inventory_returns_all_unmet():
    shelter = {"lat": 26.14, "lng": 91.73}
    suppliers = [
        {
            "id": "E",
            "name": "E",
            "lat": 26.15,
            "lng": 91.74,
            "inventory": {},
            "reliability": 0.9,
            "lead_time_min": 10,
            "online": True,
        }
    ]
    allocs, unmet = logic.allocate_inventory(
        {"food": 100, "water": 50}, suppliers, shelter
    )
    assert allocs == [] and unmet == {"food": 100, "water": 50}


def test_match_vehicle_zero_capacity_and_all_busy():
    pickup = {"lat": 26.14, "lng": 91.73}
    zero_cap = [
        {
            "id": "Z",
            "name": "Z",
            "lat": 26.14,
            "lng": 91.73,
            "capacity": 0,
            "type": "truck",
            "status": "idle",
            "fuel": 90,
        }
    ]
    assert logic.match_vehicle(10, pickup, zero_cap) is None
    busy = [dict(zero_cap[0], id="B", capacity=500, status="en-route")]
    assert logic.match_vehicle(10, pickup, busy) is None


def test_route_risk_empty_and_all_unsafe():
    assert logic.route_risk([], [], [])[0] == 1.0
    route = logic.interpolate_route(
        {"lat": 26.14, "lng": 91.71}, {"lat": 26.14, "lng": 91.77}, n=10
    )
    zones = [
        {
            "name": "flood",
            "center": {"lat": 26.14, "lng": 91.74},
            "radius_km": 5.0,
            "severity": 0.95,
        }
    ]
    risk, hits = logic.route_risk(route, zones, [])
    assert risk > 0.8 and hits


def test_reserved_stock_arbitration_inputs():
    from app.store import Store

    s = Store()
    sup = s.suppliers[0]
    s.missions.append(
        {"supplier_id": sup["id"], "status": "dispatched", "items": {"food": 100}}
    )
    assert s.reserved_stock()[(sup["id"], "food")] == 100


# --------------------------------------------------------------------- API (TestClient)
def test_health_endpoint(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and "weather" in body and "routing" in body


def test_state_shape_and_limit(client):
    r = client.get("/state")
    assert r.status_code == 200
    body = r.json()
    for key in (
        "incident",
        "shelters",
        "suppliers",
        "vehicles",
        "missions",
        "hazard_zones",
        "messages",
        "forecast",
        "sms_log",
        "kpis",
        "meta",
    ):
        assert key in body
    limited = client.get("/state", params={"limit": 3}).json()
    assert len(limited["messages"]) <= 3


def test_chat_answers_from_live_data(client):
    r = client.post("/chat", json={"message": "Which shelters are low on water?"})
    assert r.status_code == 200
    assert "Shelter" in r.json()["reply"]


def test_crowd_invalid_type_and_decision_without_pending(client):
    r = client.post("/crowd/report", json={"type": "bogus", "message": "x"})
    assert r.status_code == 200 and r.json()["ok"] is False
    r2 = client.post("/scenario/decision", json={"decision": "approve"})
    assert r2.status_code == 200 and r2.json()["ok"] is False


def test_scenario_shelter_and_crowd_needs(client):
    r = client.post("/scenario/shelter")
    assert r.status_code == 200 and r.json()["ok"] is True
    r2 = client.post(
        "/crowd/report",
        json={
            "type": "needs",
            "message": "urgent water",
            "shelter_id": "S-1",
            "items": {"water": 50},
        },
    )
    assert r2.status_code == 200 and r2.json()["ok"] is True
    state = client.get("/state").json()
    assert any(s["name"].startswith("Shelter 7") for s in state["shelters"])
    assert len(state["crowd_reports"]) >= 1
