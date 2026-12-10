"""ReliefSwarm backend entrypoint: FastAPI app wiring the agent swarm,
simulator and scenario controls. Run: uvicorn app.main:app --port 8000
"""
from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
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
    await bus.publish("System", "Commander", "INCIDENT_CREATED",
                      {"incident": store.incident},
                      "New flood incident opened by the ops desk. Commander is taking charge of the swarm.")
    yield
    for t in _tasks:
        t.cancel()


app = FastAPI(title="ReliefSwarm", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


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
    return {"ok": True, "llm": store.meta["llm"], "sim_minutes": store.meta["sim_minutes"]}


@app.get("/state")
def state():
    return store.snapshot()


@app.post("/chat")
async def chat(body: ChatIn):
    reply = await swarm.handle_chat(store, bus, llm, body.message)
    return {"reply": reply, "from": "Commander"}


@app.post("/scenario/incident")
async def new_incident():
    with store.lock:
        store.incident["created_at"] = now_iso()
    await bus.publish("Operator", "Commander", "INCIDENT_CREATED",
                      {"incident": store.incident},
                      "Operator created a new flood incident. Commander re-planning from current needs.")
    await bus.publish("Dispatch", "PLAN_MISSIONS", {}, "Re-planning missions for unmet needs.")
    return {"ok": True}


@app.post("/scenario/rain")
async def inject_rain():
    with store.lock:
        store.weather["injected_mm_hr"] = 75.0
        store.weather["rain_24h_mm"] = min(280.0, store.weather["rain_24h_mm"] + 25)
    # force an immediate weather evaluation so the demo chain-reaction is instant
    await bus.publish("Operator", "WeatherMonitor", "OPERATOR_INJECT",
                      {"injected_mm_hr": 75},
                      "Operator injected a heavy-rain event (75 mm/hr storm cell). "
                      "Weather agent is re-scoring hazards now.")
    weather_agent = next((t for t in _tasks), None)  # noqa: F841 (visual only)
    store.add_alert("warning", "Heavy rain injected by operator — watch for reroutes.")
    return {"ok": True}


@app.post("/scenario/road")
async def block_road(body: RoadIn):
    seg = next((s for s in store.road_segments if s["id"] == body.road_id), None)
    if not seg:
        return {"ok": False, "error": "unknown road"}
    with store.lock:
        if not any(b["name"] == seg["name"] and b["active"] for b in store.blockages):
            store.blockages.append({"id": f"B-{len(store.blockages)+1}", "name": seg["name"],
                                    "from": seg["from"], "to": seg["to"], "active": True,
                                    "reason": "Floodwater / debris over carriageway (operator report)"})
    store.add_alert("critical", f"Road blocked: {seg['name']}.")
    await bus.publish("Operator", "Commander", "ROAD_BLOCKED", {"name": seg["name"]},
                      f"Operator reports '{seg['name']}' impassable (floodwater/debris). "
                      "Commander orders an immediate route re-check.")
    return {"ok": True}


@app.post("/scenario/supplier")
async def supplier_offline(body: SupplierIn):
    sup = store.supplier(body.supplier_id)
    if not sup:
        return {"ok": False, "error": "unknown supplier"}
    with store.lock:
        sup["online"] = False
    store.add_alert("critical", f"Supplier offline: {sup['name']}.")
    await bus.publish("Operator", "Commander", "SUPPLIER_OFFLINE",
                      {"supplier_id": sup["id"], "supplier_name": sup["name"]},
                      f"{sup['name']} reported offline (power/comms failure). Commander tasks "
                      "SupplierDiscovery with re-allocating its pending missions.")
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
    await bus.publish("Operator", "Commander", "INCIDENT_CREATED",
                      {"incident": store.incident},
                      "Demo reset by operator. Commander is re-planning the flood incident from scratch.")
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
