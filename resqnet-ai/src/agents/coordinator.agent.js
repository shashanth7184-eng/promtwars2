import { AGENT_NAMES } from "../utils/constants.js";
import { fmtNum } from "../utils/formatters.js";

const NEED_ORDER = { medicine: 0, water: 1, food: 2, blankets: 3, hygiene: 4 };

export function runCoordinatorAgent(ctx) {
  const { disaster, supply, fleet, route, relief } = ctx.results;
  const vehicle = fleet.output.recommended[0] || null;
  const allocations = [...supply.output.allocations].sort(
    (a, b) => (NEED_ORDER[a.need_key] ?? 9) - (NEED_ORDER[b.need_key] ?? 9),
  );

  const out = {
    agent_key: "coordinator",
    agent_name: AGENT_NAMES.coordinator,
    llm_used: false,
    input_summary: `Combined outputs of 5 specialist agents for incident "${ctx.incident.title}"`,
  };

  const problems = [];
  if (!allocations.length) problems.push("no stock-backed allocations (demand empty or inventory exhausted)");
  if (!vehicle) problems.push("no available vehicle");

  if (problems.length) {
    out.output = {
      mission_proposed: false,
      missing_resources: problems,
      failed_or_fallback_agents: ctx.resultsList.filter((r) => r.status !== "SUCCESS").map((r) => `${r.agent_name}: ${r.status}`),
      next_actions: [
        "Restock critical items or register/free a vehicle, then re-run AI coordination.",
        "Review the agent logs below — failures are shown, never hidden.",
      ],
    };
    out.output_summary = `No mission proposed — ${problems.join("; ")}`;
    out.status = "FALLBACK";
    out.error = problems.join("; ");
    return out;
  }

  const capacity = Number(vehicle.capacity || 0);
  const items = [];
  let used = 0;
  let deferred = 0;
  for (const a of allocations) {
    const room = capacity - used;
    if (room <= 0) {
      deferred += Number(a.quantity);
      continue;
    }
    const take = Math.min(Number(a.quantity), room);
    items.push({ inventory_id: a.inventory_id, item_name: a.item_name, quantity: take });
    used += take;
    deferred += Number(a.quantity) - take;
  }

  const zone = ctx.topZone;
  const mission = {
    title: `Proposed relief mission — ${zone ? zone.name : ctx.incident.location_name}`,
    incident_id: ctx.incident.id,
    zone_id: zone?.id || null,
    status: "PROPOSED",
    priority: disaster.output.priority_level,
    vehicle_id: vehicle.vehicle_id,
    destination_name: zone ? zone.name : ctx.incident.location_name,
    lat: zone ? Number(zone.lat) : Number(ctx.incident.lat),
    lng: zone ? Number(zone.lng) : Number(ctx.incident.lng),
    route_summary: `${route.output.from_name} → ${route.output.to_name}: ${route.output.distance_km} km straight-line estimate, ~${route.output.estimated_duration_min} min (${vehicle.type}). ${route.output.label}. Duration/road safety NOT verified.`,
    estimated_duration_min: route.output.estimated_duration_min,
    data_labels: ctx.dataLabel,
    created_by: ctx.actorLabel,
  };

  out.output = {
    mission_proposed: true,
    mission,
    mission_items_preview: items,
    vehicle: { code: vehicle.code, name: vehicle.name, score: vehicle.score, can_carry_full_load: vehicle.can_carry_full_load },
    units_planned: used,
    units_deferred_capacity: deferred,
    units_shortage_unfulfilled: supply.output.total_shortage_units,
    missing_resources: [
      ...(supply.output.total_shortage_units > 0 ? [`${fmtNum(supply.output.total_shortage_units)} units of demand cannot be met from current stock`] : []),
      ...(deferred > 0 ? [`${fmtNum(deferred)} allocated units exceed ${vehicle.code} capacity (${capacity}) — needs a second trip or larger vehicle`] : []),
      ...relief.output.prioritized.filter((p) => p.units_remaining > p.stock_coverable_units).map((p) => `Order "${p.title}" cannot be fully covered from stock`),
    ],
    approval_required: true,
    note: "PROPOSAL ONLY. No stock is deducted and no vehicle is dispatched until a coordinator approves this mission.",
  };
  out.output_summary = `Proposed ${vehicle.code} mission to ${mission.destination_name} · ${used} units planned · approval required`;
  out.status = "SUCCESS";
  return out;
}
