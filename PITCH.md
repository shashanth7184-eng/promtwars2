# ReliefSwarm — Pitch

## The problem

When floods hit, relief fails on **coordination**, not intent: road crews don't know which
bridges are under water, warehouses don't know which shelter runs out of medicine first, drivers
commit to routes that are already impassable, and every update travels by phone call and rumour.
Conditions change hourly; decisions lag by hours. Delayed water and medicine are measured in lives.

## The solution

ReliefSwarm is a **multi-agent command layer** for disaster logistics. Seven specialised AI agents
run continuously — sensing weather hazards, tracking the fleet, discovering supplier stock,
scoring route safety, dispatching vehicles, and writing situation reports — while a **Commander
agent** decomposes incidents, arbitrates conflicts (two missions, one truck) and approves risky
moves. Humans supervise from a command-center dashboard: they can approve/veto high-risk actions,
issue plain-language orders in chat, and inject reality (rain, road closures, supplier outages)
to test the swarm.

## Innovation: the swarm, visibly collaborating

Most "AI for disaster response" demos are a single chatbot over a map. ReliefSwarm's agents
**talk to each other over a message bus** and every decision is logged with human-readable
reasoning in a live Swarm Feed. The signature moment: inject a storm → Weather Agent raises a
hazard alert → Commander orders a re-check → Route Planner condemns a route → Dispatch reroutes
the truck → KPI "unsafe routes avoided" increments — in seconds, with a full audit trail. It's
the difference between an AI assistant and an AI *operations team*.

## Impact

- **Speed:** re-planning that takes a control room 30+ minutes of phone calls happens in seconds,
  continuously — not once, but on every weather tick.
- **Safety:** routes are scored against live hazard zones and blockages before wheels roll;
  vehicles hold position instead of entering floodwater (critical-zone rule).
- **Equity:** allocation rankings balance distance, reliability, lead time and shelter priority,
  and unmet needs stay visible instead of becoming invisible.
- **Trust:** auditable reasoning + human-in-the-loop mode keep accountable humans in charge of
  consequential calls.

## Scalability

- **Geography:** the entire scenario is one config file — point it at any district, port the
  offsets, done. Supabase schema is production-shaped from day one (Realtime on the hot tables).
- **Feeds:** FleetTracker already consumes position ticks in GPS-message shape; Open-Meteo/OSRM
  are keyless public APIs with local fallbacks; the LLM sits behind a provider interface
  (Gemini today, any model tomorrow) with a deterministic offline mode for field conditions.
- **Load:** stateless FastAPI + in-memory/asyncio bus scales to a single-district ops room today;
  the message-log design maps directly onto queue-backed multi-instance deployment.

## Future work

- **Real-world feeds:** GPS trackers/IoT vehicle sensors, river-gauge telemetry, satellite flood
  extent maps (Sentinel-1) replacing modelled hazard circles with observed inundation.
- **Field comms:** SMS/WhatsApp alerts for drivers and shelter coordinators when their route or
  stock status changes; multilingual voice updates for low-connectivity teams.
- **Government integration:** APIs into state disaster-management portals and IMD/CWC feeds;
  alignment with NDMA-style incident taxonomies (SITREP format already mirrors it).
- **Hardening:** auth/roles per district, offline-first sync for field tablets, routing against
  surveyed road networks (self-hosted OSRM/OpenRouteService), and simulation-based training mode
  so district teams can rehearse floods before the monsoon.

**ReliefSwarm: many agents, one mission — supplies that arrive, on routes that survive.**
