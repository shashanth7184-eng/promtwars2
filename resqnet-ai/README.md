# RESQNET AI — Autonomous Emergency Response & Supply Chain Logistics Swarm

**Hackathon:** PROMPTWARS × NIAT_ANNAMACHARYA
**One-liner:** Six specialised AI agents + a central coordinator turn a disaster incident, live inventory, fleet and relief orders into a *proposed* mission — and a human approval (server-side, transactional) is the only moment stock is committed.

> ⚠️ **Honest labelling, everywhere:** every record carries a provenance label — `LIVE DATA`, `SIMULATED DATA`, `AI GENERATED`, `VERIFIED`, `UNVERIFIED`. RESQNET AI never presents simulated data as live, never claims a route is safe because an algorithm picked it, and **never dispatches a real-world vehicle**. Mission approval is a coordination-system decision only.

---

## What it does

1. An operator records a disaster incident (type, location, severity 1–10, affected population), relief-centre zones with needs, warehouse inventory, vehicles and relief orders.
2. **RUN AI COORDINATION** executes six agents in sequence (see below), showing a real execution timeline with durations, structured JSON outputs and per-agent logs stored in the database.
3. The coordinator combines their outputs into one **PROPOSED** mission: destination zone, stock-capped supplies, best-fit vehicle, candidate route (straight-line estimate, explicitly unverified).
4. A coordinator/admin **approves or rejects** it in Mission Control. Approval runs the `approve_mission()` Postgres RPC: it re-validates the vehicle and *all* stock, deducts inventory, holds the vehicle and writes the audit trail — all in one transaction, or not at all.

## The six agents

| Agent | Responsibility | Key output |
|---|---|---|
| 1. Disaster Intelligence | Classify disaster, severity 1–10, population estimate, priority | Severity score + recommended response (estimates labelled as estimates) |
| 2. Supply & Inventory | Demand from zones + open orders vs. stock | `shortage = max(0, required − available)`; allocations **capped at available stock** |
| 3. Fleet Coordination | Rank free vehicles (capacity fit + fuel); exclude committed/maintenance | Recommendation + exclusion reasons; no double-allocation |
| 4. Route Intelligence | Straight-line distance/duration estimate; flag reported disruptions | `CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION` — never a safety claim |
| 5. Relief Order | Validate orders, prioritise by urgency, check stock cover | Prioritised list; invalid orders flagged, not hidden |
| 6. Central Mission Coordinator | Combine 1–5 into one proposed mission; list missing resources | PROPOSED mission (approval required) or an explicit "no mission" with reasons |

Each agent returns structured JSON with `input_summary`, `output`, `output_summary`, measured `duration_ms`, `status` (`SUCCESS`/`FALLBACK`/`FAILED`) and `llm_used`. If an agent fails, its error is displayed and a clearly-labelled fallback is used — failures are never silently shown as success.

**AI honesty:** with a `GEMINI_API_KEY` Supabase secret set, the Edge Functions can ask Gemini for a summary/enrichment (`llm_used: true`, labelled `AI GENERATED`). Without it — or if Gemini fails — deterministic rule-based algorithms run and the UI/logs say **RULE-BASED FALLBACK**. The frontend never holds any AI key.

## Two modes

| | Demo mode (default, zero setup) | Connected mode (Supabase) |
|---|---|---|
| Data | Realistic simulated seed data in browser storage, labelled `SIMULATED DATA` | Supabase Postgres (14 tables, RLS) |
| Auth | Local demo accounts (coordinator/viewer), labelled demo-only | Supabase Auth; roles in `profiles` (`viewer`→`coordinator`→`admin`), server-enforced |
| Agents | Local orchestrator (`src/agents/orchestrator.js`) | `coordinate-mission` Edge Function (falls back to local orchestrator against DB records, labelled, if the function errors) |
| Weather | Open-Meteo live fetch with labelled simulated fallback | `weather` Edge Function (same behaviour server-side) |
| Approval | Same transactional rules replicated in the demo store | `approve_mission()` RPC (the real enforcement point) |

Switching is automatic: if `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are empty, the app runs in demo mode. The top bar always shows which mode you are in.

## Pages

- **Login / Register** — Supabase Auth or demo access; password rules (≥8 chars, letter + number); protected routes; session persistence.
- **Command Center** — summary cards, incidents-by-type and orders-by-urgency charts, derived critical alerts, latest agent status, activity feed.
- **Disasters** — full incident CRUD (delete cascades), severity/population validation, zone details.
- **Supply Inventory** — CRUD with search/category filter/low-stock toggle; live category demand & shortage columns; non-negative stock enforced in DB and UI.
- **Fleet** — vehicle CRUD, fuel bars, simulated positions, "Assign to mission" with double-allocation checks.
- **Relief Orders** — create with dynamic item rows, urgency/status filters, review modal that progresses status.
- **Operations Map** — Leaflet + OpenStreetMap: incidents, relief centres, warehouses, vehicles, proposed missions and dashed candidate routes; layer toggles and legend; data source + update time shown.
- **AI Agent Command Center** — all six agents with responsibility, last execution, input/output summaries, duration, errors; **RUN AI COORDINATION** with a real per-agent timeline and a link to the proposed mission.
- **Mission Control** — review/approve/reject with audit trail; approval commits stock transactionally.
- **Reports & Analytics** — incidents by type, orders by priority, mission statuses, vehicle availability, inventory utilisation, shortages; date-range filter; working CSV downloads. All computed from current records — no invented analytics.

## Technology stack

- **Frontend:** HTML5/CSS3/vanilla JavaScript (ES modules), Vite, Leaflet + OpenStreetMap, hand-rolled canvas charts (small bundle, no chart dependency).
- **Backend:** Supabase (PostgreSQL, Auth, RLS, Realtime-ready schema, Edge Functions in Deno/TypeScript).
- **AI:** Gemini via Edge Function when configured; deterministic rule-based fallback otherwise.
- **Weather:** Open-Meteo via the `weather` Edge Function (or directly in demo mode) with timeouts and labelled simulated fallback.
- **Deploy:** GitHub → Vercel (`vercel.json` included).

## Quick start (demo mode — works immediately)

```bash
cd resqnet-ai
npm install
npm run dev        # http://localhost:5173
```

Sign in with **Demo Access**, or `coordinator@resqnet.demo` / `Demo1234` (coordinator) and `viewer@resqnet.demo` / `Demo1234` (viewer, read-only). Then: AI Agents → **RUN AI COORDINATION** → Mission Control → Approve.

Production build: `npm run build` → `dist/`.

## Supabase setup (connected mode)

> Creating these SQL files does **not** create a database. You must create a Supabase project and run the migration yourself — steps below.

1. **Create the project** at [supabase.com](https://supabase.com) → New project. Note the project URL and anon key: *Project Settings → API*.
2. **Run the schema:** open *SQL Editor → New query*, paste all of [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql), and run it. This creates all 14 tables (`profiles`, `incidents`, `affected_zones`, `inventory`, `vehicles`, `vehicle_locations`, `relief_orders`, `relief_order_items`, `missions`, `mission_items`, `agent_logs`, `route_assessments`, `mission_approvals`, `activity_logs`), indexes, RLS policies, the `approve_mission()` RPC, the new-user profile trigger, and labelled **SIMULATED** seed data (3 incidents, 6 zones, 9 inventory lines, 6 vehicles, 5 relief orders, 2 route assessments). It is safe to re-run (seed uses `ON CONFLICT DO NOTHING`).
3. **Promote your account:** register in the app once (creates a `viewer` profile), then in SQL Editor run:
   ```sql
   update public.profiles set role = 'coordinator'
   where email = 'you@example.org';   -- or 'admin' for full control
   ```
   Roles can only be changed by an admin (trigger-enforced); they are never accepted from the client.
4. **(Optional) Public demo reads:** the migration adds anon *read-only* policies on incidents/zones/inventory/vehicles for public situational awareness. To make the deployment fully private, drop those four policies (`incidents_select_anon_demo`, `zones_select_anon_demo`, `inventory_select_anon_demo`, `vehicles_select_anon_demo`).
5. **Deploy Edge Functions** (Supabase CLI, run from this folder):
   ```bash
   supabase link --project-ref <YOUR_PROJECT_REF>
   supabase functions deploy coordinate-mission ai-agent weather
   supabase secrets set GEMINI_API_KEY=<your-gemini-key>   # optional; enables LLM summaries
   ```
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_ANON_KEY` are auto-injected into functions — never put the service-role key in frontend code or `VITE_*` variables.
6. **Configure the frontend:** copy `.env.example` to `.env.local` and set:
   ```
   VITE_SUPABASE_URL=https://<project>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon public key>
   ```
   Restart `npm run dev`. The top bar should read **CONNECTED · SUPABASE**.

**Local Supabase (alternative):** `supabase start` then `supabase db reset` applies `config.toml` + migrations locally; use the local URL/anon key from `supabase status` in `.env.local`.

### Security model (connected mode)

- RLS enabled on every table. Reads: authenticated (plus the optional anon demo reads above). Writes: `coordinator`/`admin` only; deletes: `admin` only. Viewers are read-only everywhere.
- `mission_approvals` has **no insert policy** — only the `SECURITY DEFINER` `approve_mission()` RPC (role-checked, status-checked) can write it.
- Approval re-validates vehicle state/commitment and every stock line *inside the transaction*; any shortage rolls everything back with a specific error.
- A partial unique index guarantees one vehicle heads at most one `PROPOSED`/`APPROVED` mission.
- Stock `quantity >= 0`, order fulfilment constraints, severity 1–10, FK cascades — enforced by check constraints, not just forms.
- No secret keys in frontend JS. Gemini/service-role keys live only as Supabase function secrets.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Vercel / `.env.local` | Supabase project URL (public) |
| `VITE_SUPABASE_ANON_KEY` | Vercel / `.env.local` | Supabase anon key (public, RLS-protected) |
| `GEMINI_API_KEY` | Supabase secrets only | Enables Gemini summaries; unset ⇒ rule-based fallback |
| `GEMINI_MODEL` | Supabase secrets (optional) | Defaults to `gemini-2.0-flash` |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto-injected in functions | Server-side DB access for Edge Functions — **never expose** |

## Deployment (GitHub → Vercel)

1. Push the repo to GitHub (this app lives in the `resqnet-ai/` folder of the PROMPTWARS workspace; deploy that folder as the Vercel root directory).
2. Vercel → Import repo → set **Root Directory** to `resqnet-ai`, framework preset **Vite** (auto-detected).
3. Add env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in Vercel project settings.
4. Deploy. `vercel.json` adds SPA rewrites and asset caching. Hash routing (`#/agents`, …) works on any static host.

## Testing performed

- `npm install` + `npm run build` — **passes** (Vite production build, ~496 kB JS / 139 kB gzip incl. Leaflet + Supabase client).
- Dev server smoke test — `GET /`, `/src/main.js`, `/assets/logo.svg` all HTTP 200.
- Headless agent tests (Node, seed data): disaster scoring, shortage math `max(0, required−available)`, allocation-never-exceeds-stock for every inventory row, fleet exclusion of maintenance/assigned vehicles, route output never claims verified safety, relief-order validation, coordinator produces a `PROPOSED` mission within vehicle capacity, and fleet `FALLBACK` (with error) when no vehicle exists — **all pass**.
- Not executed in this environment (no credentials/browser automation available): live Supabase click-through of connected mode, and real-browser console checks. Connected mode degrades gracefully: if the `coordinate-mission` function fails, the app falls back to the local orchestrator against DB records and says so in the UI and logs.
- The sibling **ReliefSwarm** app in this workspace (separate Next.js + FastAPI codebase) also builds cleanly and its backend suite passes (`29 passed`, ruff/mypy clean) — see the workspace root README.

## Known limitations (honest list)

- **Vehicle positions are simulated.** There is no GPS feed; `vehicle_locations` records where the system *believes* a vehicle is, and `IN_TRANSIT` is a simulation label.
- **Routes are straight-line estimates**, not road routing or live traffic. Road safety is never verified by this app.
- **Weather** is live Open-Meteo when reachable; otherwise explicitly simulated fallback values.
- **Demo mode** stores data in `localStorage` — clearing browser storage (or *Reset demo data*) reseeds it. Demo auth hashes are a teaching-grade djb2, not real password security; real auth is Supabase Auth in connected mode.
- **Gemini is optional enrichment** (coordinator summary). Core coordination is deterministic algorithms, identical in demo and connected modes, so the demo never depends on a paid/external AI service.
- **Realtime** subscriptions are not wired into the UI (polling-free demo is intentionally simple); the schema enables Realtime-friendly tables if you extend it.
- Approving a mission records a coordination decision — it does **not** dispatch anyone or anything in the real world.

## Project structure

```
resqnet-ai/
├── index.html · vite.config.js · vercel.json · .env.example
├── public/assets/logo.svg
├── src/
│   ├── main.js · router.js
│   ├── styles/        main.css · dashboard.css · responsive.css
│   ├── components/    sidebar · navbar · cards · tables · charts · modals · notifications · icons
│   ├── pages/         login · dashboard · incidents · inventory · vehicles ·
│   │                  relief-orders · map · agents · missions · reports
│   ├── services/      supabase · store (data layer) · demoData (seed)
│   │                  auth · incident · inventory · vehicle · order · mission · weather
│   ├── agents/        disaster · supply · fleet · route · relief · coordinator · orchestrator
│   └── utils/         constants · validation · formatters
└── supabase/
    ├── config.toml
    ├── migrations/001_initial_schema.sql   (14 tables, RLS, RPC, seed)
    └── functions/   coordinate-mission/ · ai-agent/ · weather/
```

The data layer (`src/services/store.js`) is the single seam between modes: identical service APIs read/write either Supabase (PostgREST + RPC) or the labelled simulated demo store, so every page works in both modes.
