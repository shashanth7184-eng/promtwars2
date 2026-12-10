# ReliefSwarm — AI Emergency Response & Supply Coordination

> **Also in this repo: [`resqnet-ai/`](resqnet-ai/README.md)** — RESQNET AI, a second complete build of the same mission (PROMPTWARS × NIAT_ANNAMACHARYA spec): vanilla JS + Vite frontend, Supabase (Postgres/Auth/RLS/Edge Functions), six specialised agents + central coordinator, 10 pages, human-approved missions with transactional stock commitment, and a zero-setup simulated demo mode. Start there for the Supabase-native build: `cd resqnet-ai && npm install && npm run dev`. The ReliefSwarm app below (Next.js + FastAPI live swarm simulator) is unchanged and independently runnable.

A swarm of **7 specialised AI agents** that autonomously monitors weather, fleet, suppliers and
road safety, then plans and executes flood-relief deliveries — visible live on a command-center
dashboard. Built for hackathon demo: runs with **zero API keys** (deterministic mock LLM, simulated
weather fallback, straight-line routing fallback) and degrades gracefully instead of breaking.

![stack](https://img.shields.io/badge/Next.js%2014-000000) ![stack](https://img.shields.io/badge/FastAPI-009688) ![stack](https://img.shields.io/badge/Gemini%20%2F%20mock%20LLM-purple) ![stack](https://img.shields.io/badge/Supabase-ready-3ECF8E)

## The demo in 30 seconds

1. Start backend + frontend (below). The swarm immediately plans missions for 6 flood shelters
   and vehicles start rolling — no clicks needed.
2. Dashboard → **Scenario Controls → Inject heavy rain**. Watch the Swarm Feed: Weather Agent
   alerts → Commander orders a route re-check → Route Planner flags unsafe routes → Dispatch
   reroutes vehicles → KPIs tick up. That chain-reaction is the product.
3. Ask the Commander in chat: *"Which shelters are low on water?"*

## Architecture

See **[ARCHITECTURE.md](ARCHITECTURE.md)** (Mermaid diagrams, agent table, data flow).

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router) + TypeScript + Tailwind, Leaflet/OpenStreetMap |
| Backend | Python FastAPI, custom asyncio agent orchestrator (no heavy frameworks) |
| Agents | Commander · WeatherMonitor · FleetTracker · SupplierDiscovery · RoutePlanner · Dispatch · Comms |
| LLM | Google Gemini REST via provider abstraction; deterministic mock when no key (Pydantic-validated outputs) |
| Weather | Open-Meteo (free, no key) with built-in model fallback |
| Routing | OSRM public demo server with straight-line/detour fallback |
| Database | Supabase schema + seed in `supabase/`; backend ships a schema-identical in-memory store so the demo needs no setup |

## Setup (< 5 minutes)

```bash
# 1 — backend (Python 3.10+)
cd backend
pip install -r requirements.txt
uvicorn app.main:app --port 8000        # http://localhost:8000/health

# 2 — frontend (Node 18+), in a second terminal
cd frontend
npm install
npm run dev                             # http://localhost:3000
```

**Or both at once:** `npm install && npm run dev` from the repo root (uses `concurrently`).
**Or Docker:** `docker compose up --build`.

Optional `.env` (copy `.env.example`): set `GEMINI_API_KEY` to enable real Gemini reasoning for
SITREPs/chat — everything else works without keys. `NEXT_PUBLIC_API_URL` defaults to
`http://localhost:8000`.

## Run the tests

```bash
cd backend && python -m pytest tests -q   # route-risk, allocation, vehicle-matching logic
```

## Demo scenario & region switching

Seeded region: Brahmaputra river belt near Guwahati (26.1445, 91.7362) — 6 shelters,
8 suppliers, 10 vehicles (trucks/vans/4×4/boat), 3 blockable road segments, 1 flood-fringe hazard.
**To move the demo anywhere:** edit only `backend/app/region_config.py` (centre + offset tables),
restart the backend. The map, agents and KPIs follow automatically.

Scenario Controls (dashboard drawer): create/re-plan incident · inject heavy rain · block any of
3 roads · take any supplier offline · simulation speed 1–30 sim-min/sec · human-in-the-loop toggle ·
reset demo. Every action flows through the agent message bus and is logged with reasoning in the
Swarm Feed.

## Key behaviours

- **Autonomy loop:** agents plan, dispatch, deliver, then automatically re-plan remaining needs
  as vehicles free up — until shelters are ≥80% supplied. Humans supervise via HITL approvals,
  chat orders (`Prioritise medicine for Shelter 3`, `veto reroute`) and overrides.
- **Conflict arbitration:** stock already promised to a mission is reserved; the Commander logs
  arbitration decisions in the feed.
- **Graceful degradation:** LLM/weather/routing failures fall back locally and surface as a
  **Degraded** badge in the header (frontend shows bundled demo data if the backend is down).
- **Structured outputs:** LLM calls are Pydantic-validated (`SitrepOut`, `ChatOut`) with mock retry.

## Assumptions (deliberate demo choices)

- Vehicles are **simulated** along planned routes; `FleetTracker` consumes position ticks through
  the same message shape a GPS feed would use, so real trackers plug in without agent changes.
- The in-memory store mirrors `supabase/schema.sql` table-for-table; the dashboard polls
  `GET /state` (~1.5 s). Wiring Supabase Realtime later only replaces the transport — Realtime is
  enabled on `vehicles, missions, hazard_zones, alerts, agent_messages` in the schema.
- OSRM uses the public demo server (fine for demos; self-host for production). Gemini calls go
  straight to the REST API — swap providers in `backend/app/llm.py` (`LLMProvider`).
- One-command dev assumes `uvicorn` on PATH (or use the two-terminal setup above).

## Docs

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — diagrams, agents, chain-reaction sequence
- **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** — exact 3-minute judges' script, button by button
- **[PITCH.md](PITCH.md)** — problem, innovation, impact, roadmap
- `supabase/schema.sql` / `supabase/seed.sql` — Postgres schema + demo seed

## Repo layout

```
frontend/   Next.js dashboard (map, Swarm Feed, scenario controls, chat)
backend/    FastAPI + 7 agents + simulator + tests (app/, tests/)
supabase/   Postgres schema + seed (Realtime-enabled tables)
docs in root: ARCHITECTURE.md · DEMO_SCRIPT.md · PITCH.md
```
