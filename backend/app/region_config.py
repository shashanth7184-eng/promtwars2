"""Single source of truth for demo geography. Change REGION_CENTER + offset
tables to move the whole scenario anywhere on Earth, then restart the backend.

Demo region: Brahmaputra river belt near Guwahati, Assam (26.14, 91.73) —
low-lying southern bank floods; shelters sit on higher northern ground.
Offsets are (dlat, dlng) in degrees (~1 deg lat ≈ 111 km).
"""

from __future__ import annotations

REGION_CENTER = (26.1445, 91.7362)
REGION_NAME = "Brahmaputra River Belt — Guwahati Sector"
ITEMS = ["food", "water", "medicine", "blankets", "fuel", "hygiene"]
ITEM_UNITS = {
    "food": "meal kits",
    "water": "litres-pack",
    "medicine": "kits",
    "blankets": "pcs",
    "fuel": "jerry cans",
    "hygiene": "kits",
}


def _pt(off: tuple[float, float]) -> dict:
    return {
        "lat": round(REGION_CENTER[0] + off[0], 6),
        "lng": round(REGION_CENTER[1] + off[1], 6),
    }


# name, offset, population, needs (units), priority (higher = served first)
SHELTERS = [
    (
        "Shelter 1 — Riverside School",
        (-0.018, -0.030),
        1250,
        {"food": 900, "water": 1400, "medicine": 60, "blankets": 500, "hygiene": 300},
        2,
    ),
    (
        "Shelter 2 — North Bank Stadium",
        (0.028, -0.012),
        2100,
        {"food": 1500, "water": 2200, "medicine": 90, "blankets": 800, "hygiene": 450},
        3,
    ),
    (
        "Shelter 3 — Ferry Ghat Community Hall",
        (-0.006, 0.022),
        780,
        {"food": 600, "water": 900, "medicine": 140, "blankets": 320, "hygiene": 180},
        1,
    ),
    (
        "Shelter 4 — Hillview Ashram",
        (0.045, 0.030),
        640,
        {"food": 450, "water": 700, "medicine": 40, "blankets": 260, "hygiene": 120},
        1,
    ),
    (
        "Shelter 5 — Railway Colony Block",
        (0.012, 0.048),
        980,
        {"food": 700, "water": 1100, "medicine": 55, "blankets": 380, "hygiene": 210},
        2,
    ),
    (
        "Shelter 6 — Market Yard Relief Camp",
        (-0.024, 0.038),
        1640,
        {"food": 1200, "water": 1800, "medicine": 75, "blankets": 650, "hygiene": 330},
        2,
    ),
]

# name, kind, offset, reliability, lead_time_min, inventory
SUPPLIERS = [
    (
        "Central Warehouse A",
        "warehouse",
        (0.032, -0.045),
        0.97,
        25,
        {"food": 6000, "water": 8000, "blankets": 3000, "hygiene": 2000},
    ),
    (
        "North Depot",
        "warehouse",
        (0.055, 0.010),
        0.93,
        40,
        {"food": 4000, "water": 5000, "blankets": 2200, "hygiene": 1200, "fuel": 300},
    ),
    ("MediStore Pharmacy", "pharmacy", (0.006, -0.020), 0.95, 20, {"medicine": 900}),
    (
        "NGO Lifeline Hub",
        "ngo",
        (-0.012, 0.055),
        0.90,
        35,
        {"food": 2500, "water": 3000, "hygiene": 1800, "blankets": 1200},
    ),
    ("PetroPoint Fuel Depot", "fuel", (0.020, 0.062), 0.88, 30, {"fuel": 1500}),
    (
        "Wholesale Mandi",
        "wholesaler",
        (-0.030, -0.005),
        0.85,
        50,
        {"food": 5000, "water": 3500, "blankets": 1500},
    ),
    (
        "District Hospital Store",
        "hospital",
        (0.038, 0.042),
        0.98,
        15,
        {"medicine": 700, "water": 1500, "hygiene": 900},
    ),
    (
        "Boat Rescue Base",
        "ngo",
        (-0.034, 0.016),
        0.92,
        45,
        {"food": 1800, "water": 2400, "medicine": 250, "blankets": 900},
    ),
]

# name, type, start offset, capacity (supply units), driver
VEHICLES = [
    ("Truck T-01", "truck", (0.032, -0.045), 550, "R. Das"),
    ("Truck T-02", "truck", (0.055, 0.010), 550, "M. Ali"),
    ("Truck T-03", "truck", (-0.030, -0.005), 500, "S. Boro"),
    ("Van V-01", "van", (0.006, -0.020), 220, "K. Priya"),
    ("Van V-02", "van", (-0.012, 0.055), 220, "J. Murmu"),
    ("Van V-03", "van", (0.038, 0.042), 200, "A. Rahman"),
    ("4x4 X-01", "4x4", (0.020, 0.062), 140, "D. Hazarika"),
    ("4x4 X-02", "4x4", (0.055, 0.010), 140, "P. Kalita"),
    ("Boat B-01", "boat", (-0.034, 0.016), 320, "Rescue Crew 4"),
    ("Truck T-04", "truck", (0.032, -0.045), 520, "N. Saikia"),
]

# Named road segments the demo can block (river-belt causeway + market road).
# elev_m / river_dist_km feed the Forecast Agent's flood-risk heuristics:
# low elevation + close to the river ≈ floods first.
ROAD_SEGMENTS = [
    {
        "id": "causeway",
        "name": "Riverside Causeway",
        "elev_m": 37.5,
        "river_dist_km": 0.4,
        "from": _pt((-0.020, -0.010)),
        "to": _pt((-0.008, 0.020)),
    },
    {
        "id": "market-rd",
        "name": "Market Yard Rd",
        "elev_m": 43.0,
        "river_dist_km": 1.2,
        "from": _pt((-0.024, 0.038)),
        "to": _pt((-0.010, 0.055)),
    },
    {
        "id": "north-bridge",
        "name": "North Bridge Approach",
        "elev_m": 52.0,
        "river_dist_km": 2.1,
        "from": _pt((0.016, 0.000)),
        "to": _pt((0.030, 0.024)),
    },
]

INITIAL_HAZARD = {
    "name": "Riverbank flood fringe (south)",
    "offset": (-0.030, 0.005),
    "radius_km": 2.6,
    "severity": 0.45,
}
