"""In-memory store mirroring the Supabase schema (supabase/schema.sql).

Chosen so the demo runs with zero setup. Swap Store internals for Supabase
queries later — the snapshot payload shape is identical either way.
"""

from __future__ import annotations

import copy
import itertools
import threading
from datetime import UTC, datetime

from . import logic
from . import region_config as rc


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


class Store:
    def __init__(self):
        # RLock: reset() re-acquires internally when called under the lock
        self.lock = threading.RLock()
        self.reset()

    def reset(self):
        with self.lock:
            self._seq = itertools.count(1)
            self.incident = {
                "id": "INC-1",
                "title": "Brahmaputra Flood — River Belt Sector",
                "type": "flood",
                "status": "active",
                "center": {"lat": rc.REGION_CENTER[0], "lng": rc.REGION_CENTER[1]},
                "region_name": rc.REGION_NAME,
                "created_at": now_iso(),
            }
            self.shelters = []
            for i, (name, off, pop, needs, prio) in enumerate(rc.SHELTERS, 1):
                p = {
                    "lat": rc.REGION_CENTER[0] + off[0],
                    "lng": rc.REGION_CENTER[1] + off[1],
                }
                self.shelters.append(
                    {
                        "id": f"S-{i}",
                        "name": name,
                        **p,
                        "population": pop,
                        "needs": dict(needs),
                        "delivered": {k: 0 for k in needs},
                        "priority": prio,
                    }
                )
            self.suppliers = []
            for i, (name, kind, off, rel, lead, inv) in enumerate(rc.SUPPLIERS, 1):
                p = {
                    "lat": rc.REGION_CENTER[0] + off[0],
                    "lng": rc.REGION_CENTER[1] + off[1],
                }
                self.suppliers.append(
                    {
                        "id": f"SUP-{i}",
                        "name": name,
                        "kind": kind,
                        **p,
                        "reliability": rel,
                        "lead_time_min": lead,
                        "online": True,
                        "inventory": dict(inv),
                    }
                )
            self.vehicles = []
            for i, (name, typ, off, cap, driver) in enumerate(rc.VEHICLES, 1):
                p = {
                    "lat": rc.REGION_CENTER[0] + off[0],
                    "lng": rc.REGION_CENTER[1] + off[1],
                }
                self.vehicles.append(
                    {
                        "id": f"V-{i}",
                        "name": name,
                        "type": typ,
                        "capacity": cap,
                        **p,
                        "fuel": 92.0 - i * 1.7,
                        "status": "idle",
                        "driver": driver,
                    }
                )
            hz = rc.INITIAL_HAZARD
            self.hazard_zones = [
                {
                    "id": "HZ-1",
                    "name": hz["name"],
                    "center": {
                        "lat": rc.REGION_CENTER[0] + hz["offset"][0],
                        "lng": rc.REGION_CENTER[1] + hz["offset"][1],
                    },
                    "radius_km": hz["radius_km"],
                    "severity": hz["severity"],
                    "source": "simulated-model",
                    "expires_at": None,
                }
            ]
            self.blockages: list[dict] = []
            self.road_segments = copy.deepcopy(rc.ROAD_SEGMENTS)
            self.missions: list[dict] = []
            self.messages: list[dict] = []
            self.alerts: list[dict] = []
            self.sitreps: list[dict] = []
            self.weather = {
                "rain_mm_hr": 6.0,
                "rain_24h_mm": 38.0,
                "wind_kmh": 18.0,
                "injected_mm_hr": 0.0,
                "source": "simulated-model",
                "hazard_score": 0.0,
                "updated_at": now_iso(),
                "forecast_hours": [],
            }
            self.weather["hazard_score"] = logic.hazard_score(6.0, 38.0, 18.0)
            self.forecast: list[dict] = []  # Forecast Agent horizons (+2/+4/+6h)
            self.crowd_reports: list[dict] = []  # field/crowd submissions
            self.sms_log: list[dict] = []  # simulated SMS/WhatsApp alerts
            self.meta = {
                "llm": "mock",
                "weather": "simulated",
                "routing": "fallback",
                "hitl": False,
                "sim_speed": 6,
                "sim_minutes": 0,
                "routes_replanned": 0,
                "unsafe_avoided": 0,
                "pending_approval": None,
                "pending_details": None,
                "forecast_alerts": 0,
            }
            self._mission_seq = itertools.count(1)

    # -- helpers ------------------------------------------------------------
    def next_mission_id(self) -> str:
        return f"M-{next(self._mission_seq)}"

    def shelter(self, sid):
        return next((s for s in self.shelters if s["id"] == sid), None)

    def supplier(self, sid):
        return next((s for s in self.suppliers if s["id"] == sid), None)

    def vehicle(self, vid):
        return next((v for v in self.vehicles if v["id"] == vid), None)

    def mission(self, mid):
        return next((m for m in self.missions if m["id"] == mid), None)

    def add_sms(self, channel: str, to: str, body: str):
        """Simulated SMS/WhatsApp alert (field comms layer)."""
        self.sms_log.insert(
            0,
            {
                "channel": channel,
                "to": to,
                "body": body,
                "created_at": now_iso(),
                "sim_minutes": self.meta["sim_minutes"],
            },
        )
        self.sms_log = self.sms_log[:30]

    def add_alert(self, level: str, message: str):
        self.alerts.insert(
            0,
            {
                "id": f"A-{len(self.alerts)+1}",
                "level": level,
                "message": message,
                "created_at": now_iso(),
            },
        )
        self.alerts = self.alerts[:40]

    def reserved_stock(self) -> dict:
        """Stock promised to non-delivered missions (Commander arbitration)."""
        reserved: dict[tuple[str, str], int] = {}
        for m in self.missions:
            if m["status"] in ("delivered", "failed"):
                continue
            for item, qty in m["items"].items():
                key = (m["supplier_id"], item)
                reserved[key] = reserved.get(key, 0) + qty
        return reserved

    # -- snapshot for the dashboard ------------------------------------------
    def snapshot(self, limit: int = 80) -> dict:
        with self.lock:
            needs_total: dict[str, int] = {}
            delivered_total: dict[str, int] = {}
            for sh in self.shelters:
                for it, q in sh["needs"].items():
                    needs_total[it] = needs_total.get(it, 0) + q
                for it, q in sh["delivered"].items():
                    delivered_total[it] = delivered_total.get(it, 0) + q
            items_progress = [
                {
                    "item": it,
                    "needed": needs_total.get(it, 0),
                    "delivered": delivered_total.get(it, 0),
                    "pct": round(
                        100
                        * delivered_total.get(it, 0)
                        / max(1, needs_total.get(it, 0)),
                        1,
                    ),
                }
                for it in rc.ITEMS
                if needs_total.get(it, 0) > 0
            ]
            delivered_mins = [
                m["delivered_after_min"]
                for m in self.missions
                if m["status"] == "delivered"
                and m.get("delivered_after_min") is not None
            ]
            people_served = sum(
                sh["population"]
                for sh in self.shelters
                if all(
                    sh["delivered"].get(it, 0) >= q * 0.8
                    for it, q in sh["needs"].items()
                )
            )
            kpis = {
                "people_served": people_served,
                "population_total": sum(s["population"] for s in self.shelters),
                "supplies_delivered": sum(delivered_total.values()),
                "supplies_needed": sum(needs_total.values()),
                "missions_delivered": sum(
                    1 for m in self.missions if m["status"] == "delivered"
                ),
                "missions_active": sum(
                    1
                    for m in self.missions
                    if m["status"] not in ("delivered", "failed")
                ),
                "avg_delivery_min": (
                    round(sum(delivered_mins) / len(delivered_mins), 1)
                    if delivered_mins
                    else None
                ),
                "routes_replanned": self.meta["routes_replanned"],
                "unsafe_avoided": self.meta["unsafe_avoided"],
            }
            return copy.deepcopy(
                {
                    "incident": self.incident,
                    "shelters": self.shelters,
                    "suppliers": [
                        {k: v for k, v in s.items() if k != "inventory"}
                        | {"inventory": s["inventory"]}
                        for s in self.suppliers
                    ],
                    "vehicles": self.vehicles,
                    "missions": self.missions,
                    "hazard_zones": self.hazard_zones,
                    "blockages": self.blockages,
                    "road_segments": self.road_segments,
                    "messages": self.messages[-limit:],
                    "alerts": self.alerts[:15],
                    "sitreps": self.sitreps[:5],
                    "weather": {
                        k: self.weather[k]
                        for k in (
                            "rain_mm_hr",
                            "rain_24h_mm",
                            "wind_kmh",
                            "hazard_score",
                            "source",
                            "updated_at",
                            "forecast_hours",
                        )
                    },
                    "forecast": self.forecast,
                    "crowd_reports": self.crowd_reports[:15],
                    "sms_log": self.sms_log[:20],
                    "items_progress": items_progress,
                    "kpis": kpis,
                    "meta": self.meta,
                }
            )
