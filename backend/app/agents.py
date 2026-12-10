"""ReliefSwarm agent swarm + vehicle simulator.

Seven cooperating agents on a shared message bus (bus.py). The chain-reaction
the demo is built around:

  WeatherMonitor HAZARD_ALERT -> Commander RECHECK_ROUTES -> RoutePlanner
  REROUTE_REQUEST -> Dispatch (+ Commander approval when HITL on)
  -> MISSION_REROUTED -> simulator follows the new polyline.

All decisions publish a human-readable `reasoning` string.
"""
from __future__ import annotations

import asyncio
import math
import re
import time

from . import logic, providers
from .bus import MessageBus
from .llm import LLMProvider
from .store import Store, now_iso

SPEEDS_KMH = {"truck": 32.0, "van": 38.0, "4x4": 42.0, "boat": 18.0}
CHUNK_UNITS = 500          # max load per mission (largest truck = 550)
REROUTE_RISK_THRESHOLD = 0.5


# --------------------------------------------------------------------------- #
# Shared route planning service (OSRM first, deterministic fallback)
# --------------------------------------------------------------------------- #
class RouteService:
    def __init__(self, store: Store):
        self.store = store

    async def plan(self, a: dict, b: dict, vehicle_type: str) -> dict:
        hazards = [dict(z) for z in self.store.hazard_zones]
        blockages = [dict(x) for x in self.store.blockages]
        if vehicle_type == "boat":
            pts = logic.interpolate_route(a, b, n=8)
            return {"points": pts, "risk_score": 0.05, "source": "water-route",
                    "eta_min": self._eta(pts, vehicle_type), "hits": []}
        candidates: list[tuple[list[dict], str]] = []
        osrm = await providers.fetch_route_osrm(a, b)
        if osrm:
            if len(osrm) > 40:  # downsample for smooth, cheap simulation
                step = math.ceil(len(osrm) / 40)
                osrm = osrm[::step] + [osrm[-1]]
            candidates.append((osrm, "osrm"))
            self.store.meta["routing"] = "osrm"
        else:
            self.store.meta["routing"] = "fallback"
        candidates.append((logic.interpolate_route(a, b, n=10), "fallback-straight"))
        candidates.append((logic.interpolate_route(a, b, n=12, bow_lat=0.035), "fallback-north-detour"))
        best, best_risk, best_src, best_hits, best_score = None, 9.9, "", [], 9.9
        for pts, src in candidates:
            risk, hits = logic.route_risk(pts, hazards, blockages)
            # a candidate crossing a critical zone is penalised beyond its raw score
            score = risk + (0.5 if logic.critical_exposure(pts, hazards) else 0.0)
            if score < best_score:
                best, best_risk, best_src, best_hits, best_score = pts, risk, src, hits, score
        return {"points": best, "risk_score": best_risk, "source": best_src,
                "eta_min": self._eta(best, vehicle_type), "hits": best_hits}

    @staticmethod
    def _eta(points, vehicle_type):
        km = logic.path_length_km(points)
        return max(1, round(km / SPEEDS_KMH.get(vehicle_type, 30) * 60))


# --------------------------------------------------------------------------- #
# Base agent: consume own queue, dispatch by message type
# --------------------------------------------------------------------------- #
class BaseAgent:
    name = "Agent"

    def __init__(self, bus: MessageBus, store: Store):
        self.bus, self.store = bus, store
        self.queue = bus.register(self.name)

    async def publish(self, to, type_, payload, reasoning):
        return await self.bus.publish(self.name, to, type_, payload, reasoning)

    async def run(self):
        while True:
            msg = await self.queue.get()
            try:
                await self.handle(msg)
            except Exception as exc:  # agents must never die silently
                await self.publish("Commander", "AGENT_ERROR",
                                   {"error": str(exc), "on": msg.get("type")},
                                   f"{self.name} hit an error handling {msg.get('type')}: {exc} (recovered)")

    async def handle(self, msg):  # pragma: no cover - overridden
        return None


# --------------------------------------------------------------------------- #
# Weather & Hazard Monitor
# --------------------------------------------------------------------------- #
class WeatherMonitor(BaseAgent):
    name = "WeatherMonitor"

    def __init__(self, *a):
        super().__init__(*a)
        self._alerted = False

    async def run(self):
        await self.publish("Ops", "WEATHER_MONITOR_STARTED", {},
                           "Weather agent online: polling Open-Meteo every 10s, "
                           "falling back to the built-in model if unreachable.")
        while True:
            # drain control messages (operator injections) between polls
            injected = False
            while not self.queue.empty():
                m = self.queue.get_nowait()
                if m.get("type") == "OPERATOR_INJECT":
                    injected = True
            await self._tick()
            if injected:
                await self._tick()
            await asyncio.sleep(10)

    async def _tick(self):
        st = self.store
        center = st.incident["center"]
        live = await providers.fetch_weather(center["lat"], center["lng"])
        with st.lock:
            w = st.weather
            if live:
                w.update(live)
                st.meta["weather"] = "open-meteo"
                base_rain = w["rain_mm_hr"]
            else:
                st.meta["weather"] = "simulated"
                base_rain = 6.0
            # operator-injected storm always adds on top of the observed base rain
            w["rain_mm_hr"] = base_rain + w["injected_mm_hr"]
            w["rain_24h_mm"] = min(280.0, w["rain_24h_mm"] + w["injected_mm_hr"] * 0.12)
            w["injected_mm_hr"] *= 0.82
            if w["injected_mm_hr"] < 0.5:
                w["injected_mm_hr"] = 0.0
            w["hazard_score"] = logic.hazard_score(w["rain_mm_hr"], w["rain_24h_mm"], w["wind_kmh"])
            score = w["hazard_score"]
            # primary riverbank zone tracks the score
            hz = st.hazard_zones[0]
            hz["severity"] = round(max(0.3, score), 3)
            hz["radius_km"] = round(2.6 + score * 1.8, 2)
            hz["source"] = w["source"]
            # intense rain cell appears while injected storm is active
            storm = w["injected_mm_hr"] > 8
            cell = next((z for z in st.hazard_zones if z["id"] == "HZ-2"), None)
            if storm and not cell:
                st.hazard_zones.append({
                    "id": "HZ-2", "name": "Intense rain cell — Riverside Causeway",
                    "center": {"lat": center["lat"] - 0.012, "lng": center["lng"] + 0.008},
                    "radius_km": 2.6, "severity": 0.82, "source": "operator-injected",
                    "expires_at": None})
            elif not storm and cell:
                st.hazard_zones = [z for z in st.hazard_zones if z["id"] != "HZ-2"]
        should_alert = score >= 0.5 or st.weather["injected_mm_hr"] > 25
        if should_alert and not self._alerted:
            self._alerted = True
            st.add_alert("critical", f"Heavy rain hazard near active routes (score {score:.2f}, "
                                    f"{st.weather['rain_mm_hr']:.0f} mm/hr).")
            await self.publish("Commander", "HAZARD_ALERT",
                               {"score": score, "rain_mm_hr": st.weather["rain_mm_hr"],
                                "rain_24h_mm": st.weather["rain_24h_mm"]},
                               f"Hazard score crossed threshold: {st.weather['rain_mm_hr']:.0f} mm/hr rain, "
                               f"{st.weather['rain_24h_mm']:.0f} mm/24h, wind {st.weather['wind_kmh']:.0f} km/h "
                               f"→ score {score:.2f} ({logic.severity_label(score)}). "
                               "Routes crossing the causeway sector are at risk — requesting re-check.")
        elif score < 0.35:
            self._alerted = False


# --------------------------------------------------------------------------- #
# Commander (orchestrator / arbitrator)
# --------------------------------------------------------------------------- #
class Commander(BaseAgent):
    name = "Commander"

    async def handle(self, msg):
        t, st = msg["type"], self.store
        if t == "INCIDENT_CREATED":
            inc = msg["payload"]["incident"]
            await self.publish("Dispatch", "PLAN_MISSIONS", {"incident_id": inc["id"]},
                               f"Incident received: {inc['title']}. Decomposing needs for "
                               f"{len(st.shelters)} shelters "
                               f"({sum(s['population'] for s in st.shelters):,} people) and tasking "
                               "SupplierDiscovery + Dispatch to build delivery missions by priority.")
            await self.publish("Comms", "SITREP_REQUEST", {},
                               "Commander requests an initial SITREP for the ops dashboard.")
        elif t == "HAZARD_ALERT":
            await self.publish("RoutePlanner", "RECHECK_ROUTES", msg["payload"],
                               "Hazard alert received. Ordering RoutePlanner to re-score every "
                               "active route against the new hazard zones immediately.")
        elif t == "ROAD_BLOCKED":
            await self.publish("RoutePlanner", "RECHECK_ROUTES", msg["payload"],
                               f"Road blocked: {msg['payload'].get('name')}. Ordering route re-check "
                               "for all active missions.")
        elif t == "SUPPLIER_OFFLINE":
            await self.publish("SupplierDiscovery", "SUPPLIER_CHECK", msg["payload"],
                               f"Supplier {msg['payload'].get('supplier_name')} went offline. "
                               "Tasking SupplierDiscovery to re-allocate affected stock.")
        elif t == "APPROVAL_REQUEST":
            proposal = msg["payload"]
            await asyncio.sleep(2.0)  # visible approval window for the demo/HITL
            with st.lock:
                veto = bool(st.meta.get("veto_next"))
                st.meta["veto_next"] = False
                st.meta["pending_approval"] = None
            if veto:
                await self.publish("Dispatch", "REROUTE_VETOED", proposal,
                                   "VETO: operator rejected this reroute. Vehicle holds position "
                                   "on the current route; Commander will re-plan manually.")
            else:
                await self.publish(
                    "Dispatch", "REROUTE_APPROVED", proposal,
                    f"APPROVED reroute for {proposal['mission_id']}: risk "
                    f"{proposal.get('old_risk', 0):.2f} → {proposal.get('new_risk', 0):.2f}, "
                    f"ETA {proposal.get('eta_min')} min. {'(HITL auto-approval window elapsed)' if st.meta.get('hitl') else 'Autonomous mode: safety reroute approved without waiting for a human.'} "
                    "Safety outweighs the delay.")
        elif t == "MISSION_DELIVERED":
            p = msg["payload"]
            await self.publish("Dispatch", "PLAN_MISSIONS", {},
                               "Delivery complete — its vehicle is idle again. "
                               "Dispatch to check for unmet needs and roll the next load.")
            if p.get("incident_status"):
                await self.publish("Comms", "SITREP_REQUEST", {},
                                   "All shelters above 80% of needs — requesting updated SITREP.")
        elif t == "FLEET_ALERT":
            await self.publish("RoutePlanner", "RECHECK_ROUTES", msg["payload"],
                               "A vehicle reports delay/stuck conditions. Re-checking its route.")


# --------------------------------------------------------------------------- #
# Supplier Discovery
# --------------------------------------------------------------------------- #
class SupplierDiscovery(BaseAgent):
    name = "SupplierDiscovery"

    async def handle(self, msg):
        if msg["type"] != "SUPPLIER_CHECK":
            return
        st, offline_id = self.store, msg["payload"]["supplier_id"]
        affected = [m for m in st.missions
                    if m["supplier_id"] == offline_id and m["status"] in ("requested", "confirmed", "dispatched")]
        await self.publish("Dispatch", "REALLOCATION_CHECK", {"supplier_id": offline_id},
                           f"Supplier offline affects {len(affected)} pending mission(s). "
                           "Dispatch will re-allocate their loads to the next-best suppliers.")
        if affected:
            st.add_alert("warning", f"Supplier offline — {len(affected)} mission(s) being re-allocated.")


# --------------------------------------------------------------------------- #
# Safe Route Planner
# --------------------------------------------------------------------------- #
class RoutePlanner(BaseAgent):
    name = "RoutePlanner"

    def __init__(self, bus, store, routes: RouteService):
        super().__init__(bus, store)
        self.routes = routes

    async def handle(self, msg):
        if msg["type"] not in ("RECHECK_ROUTES",):
            return
        st = self.store
        active = [m for m in st.missions if m["status"] in ("dispatched", "in-transit", "confirmed")]
        checked = rerouted = 0
        for m in list(active):
            vehicle = st.vehicle(m["vehicle_id"])
            shelter = st.shelter(m["shelter_id"])
            if not vehicle or vehicle["type"] == "boat":
                continue
            checked += 1
            risk, hits = logic.route_risk(m["route"]["points"], st.hazard_zones, st.blockages)
            critical = logic.critical_exposure(m["route"]["points"], st.hazard_zones)
            if risk < REROUTE_RISK_THRESHOLD and not critical \
                    and not any("blocked" in h for h in hits):
                continue
            if critical:
                hits = hits + [f"crosses critical zone '{c}'" for c in critical]
                risk = max(risk, 0.8)
            new = await self.routes.plan({"lat": vehicle["lat"], "lng": vehicle["lng"]},
                                         {"lat": shelter["lat"], "lng": shelter["lng"]}, vehicle["type"])
            if new["risk_score"] < risk:
                rerouted += 1
                await self.publish("Dispatch", "REROUTE_REQUEST",
                                   {"mission_id": m["id"], "vehicle_id": vehicle["id"],
                                    "route": new["points"], "old_risk": risk,
                                    "new_risk": new["risk_score"], "eta_min": new["eta_min"],
                                    "hits": hits, "source": new["source"]},
                                   f"Route for {m['id']} is UNSAFE (risk {risk:.2f}: {'; '.join(hits[:2])}). "
                                   f"Planned alternative via {new['source']}: risk {new['risk_score']:.2f}, "
                                   f"ETA {new['eta_min']} min. Requesting reroute.")
        await self.publish("Commander", "ROUTES_RECHECKED",
                           {"checked": checked, "reroute_requests": rerouted},
                           f"Re-checked {checked} active route(s) against current hazards/blockages; "
                           f"{rerouted} unsafe route(s) flagged for rerouting.")


# --------------------------------------------------------------------------- #
# Fleet Tracker
# --------------------------------------------------------------------------- #
class FleetTracker(BaseAgent):
    name = "FleetTracker"

    async def handle(self, msg):
        if msg["type"] == "VEHICLE_DELAYED":
            p = msg["payload"]
            await self.publish("Commander", "FLEET_ALERT", p,
                               f"{p.get('vehicle_name')} is delayed/stuck inside a critical hazard zone. "
                               "Escalating to Commander for route intervention.")


# --------------------------------------------------------------------------- #
# Order & Dispatch Coordinator
# --------------------------------------------------------------------------- #
class Dispatch(BaseAgent):
    name = "Dispatch"

    def __init__(self, bus, store, routes: RouteService):
        super().__init__(bus, store)
        self.routes = routes

    async def handle(self, msg):
        t = msg["type"]
        if t == "PLAN_MISSIONS":
            await self._plan_missions()
        elif t == "REROUTE_REQUEST":
            await self._handle_reroute_request(msg["payload"])
        elif t == "REROUTE_APPROVED":
            mission = self.store.mission(msg["payload"]["mission_id"])
            if mission:
                await self._apply_reroute(mission, msg["payload"])
        elif t == "REROUTE_VETOED":
            m = self.store.mission(msg["payload"]["mission_id"])
            if m:
                m["reroute_vetoed"] = True
            self.store.add_alert("warning", f"Reroute for {msg['payload']['mission_id']} vetoed by operator.")
        elif t == "REALLOCATION_CHECK":
            await self._reallocate(msg["payload"]["supplier_id"])

    # -- initial planning ----------------------------------------------------
    async def _plan_missions(self):
        st = self.store
        shelters = sorted(st.shelters, key=lambda s: -s["priority"])
        created = []
        for shelter in shelters:
            unmet = logic.unmet_needs(shelter)
            # subtract supplies already in transit so re-plans never double-order
            for m in st.missions:
                if m["shelter_id"] == shelter["id"] and m["status"] not in ("delivered", "failed"):
                    for it, q in m["items"].items():
                        unmet[it] = max(0, unmet.get(it, 0) - q)
            unmet = {k: v for k, v in unmet.items() if v > 0}
            if not unmet:
                continue
            allocations, unmet_left = logic.allocate_inventory(
                unmet, [dict(s) for s in st.suppliers], shelter, st.reserved_stock())
            for alloc in allocations:
                supplier = st.supplier(alloc["supplier_id"])
                remaining = dict(alloc["items"])
                is_boat_run = supplier["name"] == "Boat Rescue Base"
                while remaining:
                    idle_caps = [v["capacity"] for v in st.vehicles
                                 if v["status"] == "idle"
                                 and ((v["type"] == "boat") == is_boat_run)]
                    if not idle_caps:
                        await self.publish("FleetTracker", "NO_VEHICLE", {"shelter": shelter["name"]},
                                           f"All suitable vehicles are deployed — remaining needs for "
                                           f"{shelter['name']} will be picked up as vehicles free up.")
                        break
                    chunk, remaining = self._chunk(remaining, max(idle_caps))
                    mission = await self._create_mission(shelter, supplier, chunk)
                    if mission:
                        created.append(mission)
            if unmet_left:
                st.add_alert("critical", f"Unmet need at {shelter['name']}: {unmet_left} — no supplier stock left.")
        if created:
            await self.publish("SupplierDiscovery", "ALLOCATION_DONE", {"missions": len(created)},
                               f"Dispatch created {len(created)} mission(s) across "
                               f"{len({m['supplier_id'] for m in created})} supplier(s), matched to idle vehicles "
                               "by capacity, proximity and fuel. Vehicles are rolling.")

    @staticmethod
    def _chunk(items: dict, cap: int):
        chunk, rest, room = {}, {}, cap
        for it, q in items.items():
            take = min(q, room)
            if take > 0:
                chunk[it] = take
                room -= take
            if q - take > 0:
                rest[it] = q - take
        return chunk, rest

    async def _create_mission(self, shelter, supplier, items):
        st = self.store
        total = sum(items.values())
        vtype = "boat" if supplier["kind"] == "ngo" and supplier["name"] == "Boat Rescue Base" else None
        vehicle = logic.match_vehicle(total, supplier, st.vehicles, vtype)
        if vehicle is None:
            await self.publish("FleetTracker", "NO_VEHICLE", {"shelter": shelter["name"]},
                               f"No idle vehicle can carry {total} units for {shelter['name']} yet — queued.")
            return None
        # commit inventory
        for it, q in items.items():
            supplier["inventory"][it] = max(0, supplier["inventory"].get(it, 0) - q)
        leg1, leg2 = await asyncio.gather(
            self.routes.plan({"lat": vehicle["lat"], "lng": vehicle["lng"]}, supplier, vehicle["type"]),
            self.routes.plan(supplier, shelter, vehicle["type"]))
        points = leg1["points"] + leg2["points"][1:]
        risk = max(leg1["risk_score"], leg2["risk_score"])
        mission = {
            "id": st.next_mission_id(), "shelter_id": shelter["id"], "shelter_name": shelter["name"],
            "supplier_id": supplier["id"], "supplier_name": supplier["name"],
            "vehicle_id": vehicle["id"], "vehicle_name": vehicle["name"], "vehicle_type": vehicle["type"],
            "items": dict(items), "status": "dispatched",
            "route": {"points": points, "risk_score": risk, "source": f"{leg1['source']}+{leg2['source']}",
                      "eta_min": leg1["eta_min"] + leg2["eta_min"]},
            "dist_along_km": 0.0, "route_length_km": logic.path_length_km(points),
            "created_sim_min": st.meta["sim_minutes"], "delivered_after_min": None,
            "created_at": now_iso(),
        }
        st.missions.append(mission)
        vehicle["status"] = "en-route"
        await self.publish("FleetTracker", "VEHICLE_DISPATCHED",
                           {"mission_id": mission["id"], "vehicle": vehicle["name"]},
                           f"{vehicle['name']} ({vehicle['type']}, cap {vehicle['capacity']}) dispatched: "
                           f"{total} units from {supplier['name']} → {shelter['name']}, "
                           f"route risk {risk:.2f}, ETA ~{mission['route']['eta_min']} min.")
        return mission

    # -- rerouting -------------------------------------------------------------
    async def _handle_reroute_request(self, p):
        st = self.store
        mission = st.mission(p["mission_id"])
        if not mission or mission.get("reroute_vetoed"):
            return
        if st.meta.get("hitl"):
            st.meta["pending_approval"] = p["mission_id"]
            st.add_alert("warning", f"Approval needed: reroute {p['mission_id']} "
                                    f"(risk {p['old_risk']:.2f} → {p['new_risk']:.2f}).")
            await self.publish("Commander", "APPROVAL_REQUEST", p,
                               f"HITL mode: reroute proposal for {p['mission_id']} awaiting approval "
                               f"(risk {p['old_risk']:.2f} → {p['new_risk']:.2f}). Auto-approves in 2s "
                               "unless you type 'veto reroute' in chat.")
        else:
            await self._apply_reroute(mission, p)

    async def _apply_reroute(self, mission, p):
        st = self.store
        vehicle = st.vehicle(mission["vehicle_id"])
        points = p["route"]
        mission["route"] = {"points": points, "risk_score": p["new_risk"],
                            "source": p.get("source", "reroute"), "eta_min": p["eta_min"]}
        mission["dist_along_km"] = 0.0
        mission["route_length_km"] = logic.path_length_km(points)
        mission["status"] = "in-transit"
        if vehicle and vehicle["status"] == "stuck":
            vehicle["status"] = "en-route"
        st.meta["routes_replanned"] += 1
        st.meta["unsafe_avoided"] += 1
        await self.publish("RoutePlanner", "MISSION_REROUTED",
                           {"mission_id": mission["id"]},
                           f"{mission['id']} rerouted: risk {p['old_risk']:.2f} → {p['new_risk']:.2f}, "
                           f"new ETA {p['eta_min']} min via {p.get('source', 'detour')}. "
                           "Vehicle now following the safe route.")

    # -- supplier offline reallocation -----------------------------------------
    async def _reallocate(self, offline_id):
        st = self.store
        affected = [m for m in st.missions if m["supplier_id"] == offline_id
                    and m["status"] in ("requested", "confirmed", "dispatched")]
        for m in affected:
            shelter = st.shelter(m["shelter_id"])
            allocations, unmet = logic.allocate_inventory(
                m["items"], [dict(s) for s in st.suppliers if s["id"] != offline_id],
                shelter, st.reserved_stock())
            if not allocations:
                m["status"] = "failed"
                st.add_alert("critical", f"{m['id']} failed: supplier offline and no alternate stock.")
                continue
            # restore old supplier stock, deduct from the new supplier
            old = st.supplier(offline_id)
            for it, q in m["items"].items():
                old["inventory"][it] = old["inventory"].get(it, 0) + q
            new_sup = st.supplier(allocations[0]["supplier_id"])
            for it, q in allocations[0]["items"].items():
                new_sup["inventory"][it] = max(0, new_sup["inventory"].get(it, 0) - q)
            m["supplier_id"], m["supplier_name"] = new_sup["id"], new_sup["name"]
            await self.publish("RoutePlanner", "ROUTE_REPLAN_AFTER_REALLOCATION", {"mission_id": m["id"]},
                               f"{m['id']} re-allocated to {new_sup['name']} after supplier outage; "
                               "RoutePlanner will re-check its path.")


# --------------------------------------------------------------------------- #
# Needs Assessment / Communication
# --------------------------------------------------------------------------- #
def build_facts(store: Store) -> dict:
    snap = store.snapshot()
    low = []
    for sh in snap["shelters"]:
        worst = min((sh["delivered"].get(it, 0) / max(1, q) for it, q in sh["needs"].items()), default=1)
        if worst < 0.3:
            item = min(sh["needs"], key=lambda it: sh["delivered"].get(it, 0) / max(1, sh["needs"][it]))
            low.append(f"{sh['name']} ({item} {sh['delivered'].get(item, 0)}/{sh['needs'][item]})")
    return {"kpis": snap["kpis"], "weather": snap["weather"], "low_shelters": low,
            "active_missions": [m["id"] for m in snap["missions"]
                                if m["status"] not in ("delivered", "failed")]}


class Comms(BaseAgent):
    name = "Comms"

    def __init__(self, bus, store, llm: LLMProvider):
        super().__init__(bus, store)
        self.llm = llm

    async def handle(self, msg):
        if msg["type"] != "SITREP_REQUEST":
            return
        facts = build_facts(self.store)
        out = await self.llm.sitrep(facts)
        body = f"{out.headline}\n{out.summary}\n" + "\n".join(f"• {h}" for h in out.highlights)
        with self.store.lock:
            self.store.sitreps.insert(0, {"created_at": now_iso(), "body": body})
            self.store.sitreps = self.store.sitreps[:10]
        await self.publish("Commander", "SITREP_CREATED", {"headline": out.headline},
                           f"SITREP generated ({self.llm.mode} mode): {out.headline}")


# --------------------------------------------------------------------------- #
# Simulator: moves vehicles along mission routes in accelerated sim-time
# --------------------------------------------------------------------------- #
class Simulator:
    def __init__(self, bus: MessageBus, store: Store):
        self.bus, self.store = bus, store

    async def run(self):
        while True:
            await asyncio.sleep(1.0)
            await self._tick()

    async def _tick(self):
        st = self.store
        with st.lock:
            st.meta["sim_minutes"] += st.meta["sim_speed"]
            tick_min = st.meta["sim_speed"]
        for m in list(st.missions):
            if m["status"] not in ("dispatched", "in-transit"):
                continue
            vehicle = st.vehicle(m["vehicle_id"])
            if not vehicle:
                continue
            # stuck inside a critical hazard?
            stuck_zone = next((z for z in st.hazard_zones if z["severity"] >= 0.8
                               and logic.haversine_km(vehicle, z["center"]) <= z["radius_km"]), None)
            if stuck_zone and vehicle["type"] != "boat":
                if vehicle["status"] != "stuck":
                    vehicle["status"] = "stuck"
                    st.add_alert("critical", f"{vehicle['name']} is stuck in floodwater near "
                                             f"{stuck_zone['name']} — awaiting reroute.")
                    asyncio.create_task(self.bus.publish(
                        "FleetTracker", "VEHICLE_DELAYED",
                        {"vehicle_name": vehicle["name"], "mission_id": m["id"]},
                        f"{vehicle['name']} entered critical hazard zone '{stuck_zone['name']}' "
                        "(severity ≥0.8) and is holding position."))
                continue
            if vehicle["status"] == "stuck":
                vehicle["status"] = "en-route"
            speed = SPEEDS_KMH.get(vehicle["type"], 30)
            m["dist_along_km"] += speed * tick_min / 60.0
            pos = self._position_at(m["route"]["points"], m["dist_along_km"])
            vehicle["lat"], vehicle["lng"] = pos["lat"], pos["lng"]
            vehicle["fuel"] = max(5.0, vehicle["fuel"] - speed * tick_min / 60.0 * 0.6)
            if m["dist_along_km"] + 0.05 >= m["route_length_km"]:
                await self._deliver(m)

    @staticmethod
    def _position_at(points, dist_km):
        acc = 0.0
        for i in range(len(points) - 1):
            seg = logic.haversine_km(points[i], points[i + 1])
            if acc + seg >= dist_km and seg > 0:
                t = (dist_km - acc) / seg
                return {"lat": points[i]["lat"] + (points[i + 1]["lat"] - points[i]["lat"]) * t,
                        "lng": points[i]["lng"] + (points[i + 1]["lng"] - points[i]["lng"]) * t}
            acc += seg
        return points[-1]

    async def _deliver(self, m):
        st = self.store
        shelter = st.shelter(m["shelter_id"])
        vehicle = st.vehicle(m["vehicle_id"])
        for it, q in m["items"].items():
            shelter["delivered"][it] = shelter["delivered"].get(it, 0) + q
        m["status"] = "delivered"
        m["delivered_after_min"] = st.meta["sim_minutes"] - m["created_sim_min"]
        if vehicle:
            vehicle["status"] = "idle"
        covered = all(shelter["delivered"].get(it, 0) >= q * 0.8 for it, q in shelter["needs"].items())
        st.add_alert("info", f"{m['id']} delivered to {shelter['name']} "
                             f"({sum(m['items'].values())} units, {m['delivered_after_min']} sim-min).")
        await self.bus.publish("Simulator", "Commander", "MISSION_DELIVERED",
                               {"mission_id": m["id"], "shelter": shelter["name"],
                                "incident_status": "contained" if covered else None},
                               f"{m['id']} delivered {m['items']} to {shelter['name']} by "
                               f"{m['vehicle_name']} in {m['delivered_after_min']} sim-minutes. "
                               f"Shelter now {'≥80% supplied' if covered else 'still awaiting more supplies'}.")


# --------------------------------------------------------------------------- #
# Chat: Commander natural-language interface (rule-based core + LLM polish)
# --------------------------------------------------------------------------- #
async def handle_chat(store: Store, bus: MessageBus, llm: LLMProvider, text: str) -> str:
    st = store
    low_text = text.lower()
    facts = build_facts(st)

    m = re.search(r"(priorit\w+|focus on).*?(medicine|food|water|blankets|fuel|hygiene).*?shelter\s*(\d)", low_text)
    if m:
        item, num = m.group(2), int(m.group(3))
        sh = next((s for s in st.shelters if s["name"].startswith(f"Shelter {num}")), None)
        if sh:
            sh["priority"] = 99
            await bus.publish("Commander", "OPERATOR_ORDER", {"shelter": sh["name"], "item": item},
                              f"Operator order: prioritise {item} for {sh['name']}. "
                              "Commander re-ranks pending missions so this shelter is served next.")
            await bus.publish("Dispatch", "PLAN_MISSIONS", {},
                              "Re-planning with updated shelter priorities.")
            reply = (f"Done — {sh['name']} is now top priority for {item}. Dispatch is re-planning; "
                     "watch the Swarm Feed for new missions.")
            return await llm.chat(text, facts, reply)

    if "veto" in low_text:
        with st.lock:
            st.meta["veto_next"] = True
        reply = "Veto armed: the next reroute proposal will be rejected. The vehicle will hold on its current route."
        return await llm.chat(text, facts, reply)

    if "approve" in low_text:
        reply = "Approval noted. Pending safety reroutes are approved by the Commander (logged in the Swarm Feed)."
        return await llm.chat(text, facts, reply)

    if "low on water" in low_text or "running low" in low_text or "which shelter" in low_text:
        lines = []
        for sh in st.shelters:
            unmet = logic.unmet_needs(sh)
            if unmet:
                lines.append(f"{sh['name']}: still needs " +
                             ", ".join(f"{q} {it}" for it, q in sorted(unmet.items(), key=lambda kv: -kv[1])[:3]))
        reply = ("Shelters still short:\n" + ("\n".join(lines) if lines else "None — all needs met.")) \
            if lines else "All shelters have their needs met. Outstanding work is only in transit."
        return await llm.chat(text, facts, reply)

    if "sitrep" in low_text or "summary" in low_text or "status" in low_text:
        out = await llm.sitrep(facts)
        await bus.publish("Comms", "SITREP_CREATED", {"headline": out.headline},
                          f"SITREP on request ({llm.mode}): {out.headline}")
        with st.lock:
            body = f"{out.headline}\n{out.summary}\n" + "\n".join(f"• {h}" for h in out.highlights)
            st.sitreps.insert(0, {"created_at": now_iso(), "body": body})
        return f"{out.headline} — {out.summary}"

    k = facts["kpis"]
    reply = (f"Status: {k['supplies_delivered']}/{k['supplies_needed']} supply units delivered, "
             f"{k['missions_active']} missions active, {k['routes_replanned']} routes re-planned, "
             f"{k['unsafe_avoided']} unsafe routes avoided. Try asking: \"Which shelters are low on water?\" "
             "or \"Prioritise medicine for Shelter 3\".")
    return await llm.chat(text, facts, reply)


def build_swarm(store: Store):
    """Instantiate bus + agents + simulator. Returns (bus, tasks list)."""
    bus = MessageBus(store)
    routes = RouteService(store)
    llm = LLMProvider()
    store.meta["llm"] = llm.mode
    agents = [
        Commander(bus, store),
        WeatherMonitor(bus, store),
        FleetTracker(bus, store),
        SupplierDiscovery(bus, store),
        RoutePlanner(bus, store, routes),
        Dispatch(bus, store, routes),
        Comms(bus, store, llm),
    ]
    return bus, routes, llm, agents, Simulator(bus, store)
