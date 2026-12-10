"""ReliefSwarm backend entrypoint: FastAPI app wiring the agent swarm,
simulator and scenario controls. Run: uvicorn app.main:app --port 8000
"""

from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel

from . import agents as swarm
from .store import Store, now_iso

store = Store()
bus = routes_svc = llm = sim = None
_tasks: list[asyncio.Task] = []


@asynccontextmanager
async def lifespan(app: FastAPI):
    global bus, routes_svc, llm, sim
    bus, routes_svc, llm, agent_list, sim = swarm.build_swarm(store)
    for a in agent_list:
        _tasks.append(asyncio.create_task(a.run()))
    _tasks.append(asyncio.create_task(sim.run()))
    await asyncio.sleep(0.3)
    await bus.publish(
        "System",
        "Commander",
        "INCIDENT_CREATED",
        {"incident": store.incident},
        "New flood incident opened by the ops desk. Commander is taking charge of the swarm.",
    )
    yield
    for t in _tasks:
        t.cancel()


app = FastAPI(title="ReliefSwarm", version="1.0.0", lifespan=lifespan)
_cors_origins = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=r"https://[a-z0-9-]+\.vercel\.app",  # Vercel preview/prod domains
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)  # compress large /state payloads


class ChatIn(BaseModel):
    message: str


class SpeedIn(BaseModel):
    sim_speed: int  # sim-minutes per real second


class SupplierIn(BaseModel):
    supplier_id: str


class RoadIn(BaseModel):
    road_id: str


@app.get("/health")
def health():
    return {
        "ok": True,
        "llm": store.meta["llm"],
        "weather": store.meta["weather"],
        "routing": store.meta["routing"],
        "sim_minutes": store.meta["sim_minutes"],
        "missions_active": sum(
            1 for m in store.missions if m["status"] not in ("delivered", "failed")
        ),
    }


@app.get("/state")
def state(limit: int = 80):
    """Full dashboard snapshot; `limit` caps the agent-message history returned."""
    return store.snapshot(limit=max(1, min(300, limit)))


@app.post("/chat")
async def chat(body: ChatIn):
    reply = await swarm.handle_chat(store, bus, llm, body.message)
    return {"reply": reply, "from": "Commander"}


@app.post("/scenario/incident")
async def new_incident():
    with store.lock:
        store.incident["created_at"] = now_iso()
    await bus.publish(
        "Operator",
        "Commander",
        "INCIDENT_CREATED",
        {"incident": store.incident},
        "Operator created a new flood incident. Commander re-planning from current needs.",
    )
    await bus.publish(
        "Dispatch", "PLAN_MISSIONS", {}, "Re-planning missions for unmet needs."
    )
    return {"ok": True}


@app.post("/scenario/rain")
async def inject_rain():
    with store.lock:
        store.weather["injected_mm_hr"] = 75.0
        store.weather["rain_24h_mm"] = min(280.0, store.weather["rain_24h_mm"] + 25)
    # force an immediate weather evaluation so the demo chain-reaction is instant
    await bus.publish(
        "Operator",
        "WeatherMonitor",
        "OPERATOR_INJECT",
        {"injected_mm_hr": 75},
        "Operator injected a heavy-rain event (75 mm/hr storm cell). "
        "Weather agent is re-scoring hazards now.",
    )
    store.add_alert("warning", "Heavy rain injected by operator — watch for reroutes.")
    return {"ok": True}


@app.post("/scenario/road")
async def block_road(body: RoadIn):
    seg = next((s for s in store.road_segments if s["id"] == body.road_id), None)
    if not seg:
        return {"ok": False, "error": "unknown road"}
    with store.lock:
        if not any(b["name"] == seg["name"] and b["active"] for b in store.blockages):
            store.blockages.append(
                {
                    "id": f"B-{len(store.blockages)+1}",
                    "name": seg["name"],
                    "from": seg["from"],
                    "to": seg["to"],
                    "active": True,
                    "reason": "Floodwater / debris over carriageway (operator report)",
                }
            )
    store.add_alert("critical", f"Road blocked: {seg['name']}.")
    await bus.publish(
        "Operator",
        "Commander",
        "ROAD_BLOCKED",
        {"name": seg["name"]},
        f"Operator reports '{seg['name']}' impassable (floodwater/debris). "
        "Commander orders an immediate route re-check.",
    )
    return {"ok": True}


@app.post("/scenario/supplier")
async def supplier_offline(body: SupplierIn):
    sup = store.supplier(body.supplier_id)
    if not sup:
        return {"ok": False, "error": "unknown supplier"}
    with store.lock:
        sup["online"] = False
    store.add_alert("critical", f"Supplier offline: {sup['name']}.")
    await bus.publish(
        "Operator",
        "Commander",
        "SUPPLIER_OFFLINE",
        {"supplier_id": sup["id"], "supplier_name": sup["name"]},
        f"{sup['name']} reported offline (power/comms failure). Commander tasks "
        "SupplierDiscovery with re-allocating its pending missions.",
    )
    return {"ok": True}


@app.post("/scenario/speed")
def set_speed(body: SpeedIn):
    with store.lock:
        store.meta["sim_speed"] = max(1, min(30, body.sim_speed))
    return {"ok": True, "sim_speed": store.meta["sim_speed"]}


@app.post("/scenario/hitl")
def set_hitl(body: dict):
    with store.lock:
        store.meta["hitl"] = bool(body.get("hitl", False))
    return {"ok": True, "hitl": store.meta["hitl"]}


@app.post("/scenario/reset")
async def reset():
    with store.lock:
        store.reset()
    await bus.publish(
        "Operator",
        "Commander",
        "INCIDENT_CREATED",
        {"incident": store.incident},
        "Demo reset by operator. Commander is re-planning the flood incident from scratch.",
    )
    return {"ok": True}


class DecisionIn(BaseModel):
    decision: str  # approve | reject
    mission_id: str | None = None


class CrowdIn(BaseModel):
    type: str  # blockage | needs | hazard
    message: str = ""
    road_id: str | None = None
    shelter_id: str | None = None
    items: dict | None = None  # for type=needs: {item: qty}


@app.post("/scenario/decision")
async def decision(body: DecisionIn):
    """Operator decision from an Approve/Reject card (HITL)."""
    details = store.meta.get("pending_details") or {}
    mid = body.mission_id or details.get("mission_id")
    if not mid:
        return {"ok": False, "error": "no pending approval"}
    approve = body.decision == "approve"
    if details.get("kind") == "large-order":
        await bus.publish(
            "Operator",
            "Dispatch",
            "LARGE_ORDER_CONFIRMED" if approve else "LARGE_ORDER_REJECTED",
            {"mission_id": mid},
            f"Operator {'approved' if approve else 'rejected'} large order {mid} via HITL card.",
        )
    else:
        proposal = details.get("proposal") or {"mission_id": mid}
        await bus.publish(
            "Operator",
            "Dispatch",
            "REROUTE_APPROVED" if approve else "REROUTE_VETOED",
            proposal,
            f"Operator {'approved' if approve else 'vetoed'} reroute for {mid} via HITL card.",
        )
    return {"ok": True, "mission_id": mid, "decision": body.decision}


@app.post("/scenario/shelter")
async def add_shelter():
    """Add a new shelter with urgent needs (scenario / crowd surge)."""
    with store.lock:
        if any(s["name"].startswith("Shelter 7") for s in store.shelters):
            return {"ok": True, "exists": True}
        c = store.incident["center"]
        shelter = {
            "id": f"S-{len(store.shelters) + 1}",
            "name": "Shelter 7 — East Relief Camp (URGENT)",
            "lat": round(c["lat"] + 0.018, 6),
            "lng": round(c["lng"] - 0.058, 6),
            "population": 520,
            "needs": {"medicine": 120, "water": 800, "food": 400, "blankets": 200},
            "delivered": {"medicine": 0, "water": 0, "food": 0, "blankets": 0},
            "priority": 5,
        }
        store.shelters.append(shelter)
    store.add_alert(
        "critical",
        "New shelter opened: Shelter 7 — East Relief Camp (520 people, urgent medicine/water).",
    )
    await bus.publish(
        "Operator",
        "Commander",
        "INCIDENT_CREATED",
        {"incident": store.incident},
        "New shelter 'Shelter 7 — East Relief Camp' registered with urgent needs "
        "(medicine 120, water 800). Commander re-plans with top priority.",
    )
    await bus.publish(
        "Operator",
        "Dispatch",
        "PLAN_MISSIONS",
        {},
        "Planning deliveries for the new Shelter 7 — urgent medicine and water first.",
    )
    return {"ok": True, "shelter": shelter["name"]}


@app.post("/crowd/report")
async def crowd_report(body: CrowdIn):
    """Field/crowd submission consumed by the agents as new hazard/needs data."""
    with store.lock:
        entry = {
            "type": body.type,
            "message": body.message,
            "created_at": now_iso(),
            "road_id": body.road_id,
            "shelter_id": body.shelter_id,
        }
        store.crowd_reports.insert(0, entry)
        store.crowd_reports = store.crowd_reports[:30]
    if body.type == "blockage":
        seg = next(
            (s for s in store.road_segments if s["id"] == body.road_id),
            store.road_segments[0],
        )
        with store.lock:
            if not any(
                b["name"] == seg["name"] and b["active"] for b in store.blockages
            ):
                store.blockages.append(
                    {
                        "id": f"B-{len(store.blockages)+1}",
                        "name": seg["name"],
                        "from": seg["from"],
                        "to": seg["to"],
                        "active": True,
                        "reason": body.message
                        or "Reported blocked by field team (crowd report)",
                    }
                )
        await bus.publish(
            "CrowdReport",
            "Commander",
            "ROAD_BLOCKED",
            {"name": seg["name"]},
            f"Crowd/field report: '{seg['name']}' blocked — {body.message or 'no detail given'}. "
            "Commander orders an immediate route re-check.",
        )
    elif body.type == "needs":
        shelter = (
            store.shelter(body.shelter_id) if body.shelter_id else store.shelters[0]
        )
        items = body.items or {"water": 200, "medicine": 20}
        if shelter:
            for it, q in items.items():
                shelter["needs"][it] = shelter["needs"].get(it, 0) + int(q)
                shelter["delivered"].setdefault(it, 0)
        await bus.publish(
            "CrowdReport",
            "Dispatch",
            "PLAN_MISSIONS",
            {},
            f"Crowd report: {shelter['name'] if shelter else 'a shelter'} needs {items}. "
            "Re-planning deliveries for the new demand.",
        )
    elif body.type == "hazard":
        shelter = (
            store.shelter(body.shelter_id) if body.shelter_id else store.shelters[2]
        )
        center = (
            {"lat": shelter["lat"], "lng": shelter["lng"]}
            if shelter
            else store.incident["center"]
        )
        with store.lock:
            store.hazard_zones.append(
                {
                    "id": f"HZ-C{len(store.hazard_zones)}",
                    "name": f"Crowd-reported hazard — {body.message or 'field report'}",
                    "center": center,
                    "radius_km": 1.2,
                    "severity": 0.7,
                    "source": "crowd-report",
                    "expires_at": None,
                }
            )
        await bus.publish(
            "CrowdReport",
            "Commander",
            "CROWD_HAZARD",
            {"name": "crowd-reported hazard", "message": body.message},
            f"Field report of hazardous conditions near {shelter['name'] if shelter else 'incident area'}: "
            f"{body.message or 'unspecified'}. Re-checking routes.",
        )
    else:
        return {"ok": False, "error": "unknown report type"}
    return {"ok": True, "type": body.type}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
