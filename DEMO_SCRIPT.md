# ReliefSwarm — 3-Minute Demo Script

Prep: backend on `:8000`, frontend on `:3000`, dashboard open full-screen, zoom browser to 90%.
If anything hiccups: **Scenario Controls → Reset demo scenario**, wait ~10 s for vehicles to roll.

| Time | Do this (exact clicks) | Say / point at |
|---|---|---|
| 0:00 | (nothing — let it run) | "Flood in the Brahmaputra river belt. 6 shelters, 7,390 people need food, water, medicine, blankets. Watch: trucks, vans, 4×4s and a rescue boat are already rolling — nobody clicked anything. The Commander decomposed the incident, SupplierDiscovery allocated stock, Dispatch matched vehicles and routes were safety-scored." Point at map + moving vehicles + Swarm Feed scrolling. |
| 0:35 | Click a moving vehicle marker, then a red/amber shelter badge | "Every marker is live: vehicle fuel/status, shelter fulfilment per item. Left panel: needs vs fulfilled per commodity; top: people served, avg delivery time." |
| 0:50 | Right panel → expand any message's **Reasoning** | "This is the differentiator: every agent decision carries human-readable reasoning in an auditable feed. Agents aren't a black box — they're a visible team." |
| 1:05 | **Scenario Controls → Inject heavy rain (75 mm/hr)** | "Now the test: a storm cell hits the causeway sector." Wait ~8 s. |
| 1:15 | Point at Swarm Feed as messages land; then at the map | Narrate the chain as it appears: "**WeatherMonitor** crossed the hazard threshold → **Commander** ordered a full route re-check → **RoutePlanner** flagged M-4x unsafe ('82% severity zone') → **Dispatch** rerouted it via the north detour — risk 0.80 → 0.14. KPI 'Unsafe routes avoided' just ticked up. No human touched anything." |
| 1:45 | **Scenario Controls → Block Riverside Causeway** | "Second disruption: the causeway floods shut. RoutePlanner re-checks again, affected vehicles reroute around the red segment." Point at replanned KPI rising. |
| 2:05 | Commander Chat → type: `Which shelters are low on water?` → Enter | "And it's conversable. Ask the Commander anything in plain language — answers come from live data." (Optional follow-up: `Prioritise medicine for Shelter 3` — priority re-plan fires.) |
| 2:30 | Toggle **Human-in-the-loop** ON (in Scenario Controls), then **Inject heavy rain** again | "For high-risk ops, humans stay in command: reroutes now pause as Commander approval requests — an operator can veto from chat. We auto-approve logged decisions if no veto lands." |
| 2:50 | Point at KPIs + Latest SITREP (bottom right) | Close: "Faster, safer relief decisions — every one explained. With real GPS, satellite flood maps and SMS alerts for field teams, this is ready to pilot with a district disaster office." |

**If the rain inject doesn't reroute anyone** (roads already clear): block **Riverside Causeway**
instead — blockage risk (0.85 floor) always triggers reroutes. Then inject rain for the hazard zone
visual. **Reset** between rehearsals.
