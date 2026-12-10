# ReliefSwarm — Architecture

AI-powered emergency response coordination: a swarm of specialised agents continuously
monitors weather, fleet, suppliers and routes, and autonomously plans + executes relief
deliveries during floods. Humans supervise, override, and approve high-risk actions.

## System diagram

```mermaid
flowchart TB
    subgraph FE["Frontend — Next.js (frontend/)"]
        MAP["Live Leaflet map<br/>shelters · suppliers · vehicles<br/>hazard zones · routes"]
        DASH["Command dashboard<br/>KPIs · needs bars · missions"]
        FEED["Swarm Feed<br/>agent messages + reasoning"]
        CTRL["Scenario controls + chat"]
    end

    subgraph BE["Backend — FastAPI (backend/)"]
        API["REST API<br/>/state /chat /scenario/*"]
        BUS{{"Message bus<br/>asyncio queues + agent_messages log"}}
        CMD["Commander Agent<br/>decompose · arbitrate · approve"]
        WEA["Weather & Hazard<br/>Open-Meteo / mock model"]
        SUP["Supplier Discovery<br/>inventory ranking"]
        RTE["Safe Route Planner<br/>OSRM / fallback + risk scoring"]
        FLT["Fleet Tracker"]
        DIS["Order & Dispatch<br/>orders → missions"]
        COM["Needs / Comms<br/>SITREPs + Q&A"]
        SIM["Vehicle simulator<br/>moves vehicles along routes"]
        LLM["LLM provider<br/>Gemini API → mock fallback"]
    end

    DB[("Supabase Postgres<br/>+ Realtime<br/>(schema in supabase/)")]
    EXT["Open-Meteo API<br/>OSRM routing<br/>Gemini API"]

    MAP & DASH & FEED & CTRL -->|"poll /state · POST actions"| API
    API --> BUS
    BUS <--> CMD
    CMD --> WEA & SUP & RTE & DIS & COM
    WEA -->|"HAZARD_ALERT"| BUS
    RTE -->|"REROUTE_REQUEST"| BUS
    DIS -->|"MISSION_REROUTED"| BUS
    CMD -->|"approve / override"| BUS
    FLT <--> SIM
    SIM -->|"position ticks"| FLT
    WEA -.-> EXT
    RTE -.-> EXT
    CMD & COM -.-> LLM -.-> EXT
    BE -.->|"optional persistence<br/>(in-memory store mirrors schema)"| DB
```

## The chain-reaction (key demo moment)

```mermaid
sequenceDiagram
    participant Op as Operator
    participant W as Weather Agent
    participant R as Route Planner
    participant D as Dispatch
    participant C as Commander
    Op->>W: Inject heavy rain (Scenario Controls)
    W->>W: Hazard score ↑ → new hazard zone + alert
    W-->>R: HAZARD_ALERT (zone near Route B)
    R->>R: Re-check active routes vs zone
    R-->>D: REROUTE_REQUEST (Mission M-4 unsafe, alt route +22 min, risk 0.12)
    D->>D: Re-assign vehicle / new polyline
    D-->>C: REROUTE_PROPOSAL (approval needed if HITL on)
    C-->>D: APPROVED (logged reasoning)
    D-->>Op: Vehicle rerouted — visible on map + Swarm Feed
```

## Agents

| Agent | Role | Tools / inputs | Structured outputs |
|---|---|---|---|
| Commander | Decomposes incident into needs, assigns tasks, arbitrates conflicts (same vehicle/stock), approves high-risk reroutes, declares completion | Bus events, all agent reports, operator chat | `MissionPlan`, approvals with reasoning |
| Weather & Hazard Monitor | Polls Open-Meteo 1×/30s (fallback: built-in weather model), computes hazard score, publishes GeoJSON hazard zones, alerts on thresholds | Open-Meteo forecast API, injected rain events | `HazardZone`, `Alert` |
| Fleet Tracker | Vehicle registry: position, capacity, fuel, status (idle/en-route/delayed/stuck). Simulated today, GPS-ready interface | Simulator ticks / external GPS feed | `VehicleState` |
| Supplier Discovery | Ranks suppliers by stock, distance, reliability, lead time; partial fulfilment across suppliers | Inventory store | `Allocation` (supplier → items) |
| Safe Route Planner | Candidate routes (OSRM or straight-line fallback), rejects/penalises segments inside hazards/blockages, returns best route + ETA + risk + alternatives | Routing API, hazard zones, blockages | `RoutePlan` |
| Order & Dispatch Coordinator | Creates orders, matches vehicles (capacity/proximity/fuel), tracks requested→confirmed→dispatched→in-transit→delivered/rerouted/failed | Suppliers, fleet, routes | `Order`, `Mission` |
| Needs Assessment / Comms | SITREPs and plain-language answers over live data ("Which shelters are low on water?") | Store snapshot, LLM (mock fallback) | `Sitrep`, chat replies |

Every agent message carries a human-readable `reasoning` string and is persisted to
`agent_messages` + streamed to the dashboard Swarm Feed.

## Data flow

1. **Incident** created (dashboard or seed) → Commander decomposes into per-shelter needs.
2. Supplier Discovery allocates stock; Route Planner scores safe routes; Dispatch matches
   vehicles and creates missions; Simulator moves vehicles along route polylines.
3. Weather loop + simulator tick continuously; any hazard/blockage event re-enters the bus
   and triggers re-planning without human clicks.
4. Dashboard polls `GET /state` every ~1.5s (Supabase Realtime replaces polling when
   Supabase is wired — same payload shape).

## Degraded modes (never hard-fail a demo)

| Failure | Fallback | UI signal |
|---|---|---|
| No `GEMINI_API_KEY` / Gemini error | Deterministic mock LLM (templates over live data) | `llm: mock` badge |
| Open-Meteo unreachable | Built-in weather model + injected events | `weather: simulated` badge |
| OSRM unreachable | Straight-line + waypoint routes around hazards | `routing: fallback` badge |
| Backend unreachable | Bundled demo snapshot in frontend | `offline demo data` badge |
| Supabase not configured | In-memory store seeded from `region_config.py` (schema-identical) | — |

## Region switching

All demo geography lives in **one file**: `backend/app/region_config.py` (centre, shelters,
suppliers, vehicles, unsafe road segments). Change coordinates there → restart backend →
new region. SQL equivalents: `supabase/schema.sql` + `supabase/seed.sql`.

## Human-in-the-loop

Toggle in the dashboard. ON: reroutes of in-transit missions and supplier-offline
re-allocations wait for Commander approval (auto-approved with logged reasoning unless the
operator clicks *Veto* in the Swarm Feed within the approval window — for demo simplicity,
approval requests appear as alerts; operator can also force-approve/veto via chat commands
like `approve reroute` / `veto reroute`).
