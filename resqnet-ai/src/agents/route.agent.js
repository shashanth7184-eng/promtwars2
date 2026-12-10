import { AGENT_NAMES, ROUTE_LABELS, VEHICLE_SPEED_KMH } from "../utils/constants.js";
import { haversineKm } from "../utils/formatters.js";

export function runRouteAgent(ctx) {
  const { from, to, vehicleType } = ctx.routeInput;
  const out = {
    agent_key: "route",
    agent_name: AGENT_NAMES.route,
    llm_used: false,
    input_summary: `${from.name} → ${to.name} by ${vehicleType || "truck"}`,
  };
  const distance = haversineKm(from, to);
  const speed = VEHICLE_SPEED_KMH[vehicleType] || 40;
  const duration = Math.round((distance / speed) * 60);

  const notes = [];
  const rain = Number(ctx.weather?.current?.rain_mm_hr || 0);
  if (rain >= 20) notes.push(`Heavy rain right now (${rain} mm/hr, ${ctx.weather?.source || "unknown source"}) — road conditions unverified.`);
  else if (rain >= 5) notes.push(`Rain in the area (${rain} mm/hr, ${ctx.weather?.source || "unknown source"}) — check for local flooding before travel.`);
  const disruptions = (ctx.routeAssessments || []).filter(
    (r) => r.incident_id === ctx.incident.id && String(r.label || "").includes("DISRUPTION"),
  );
  for (const d of disruptions) notes.push(`REPORTED DISRUPTION (recorded assessment): ${d.risk_notes || d.label}`);
  if (String(ctx.incident.description || "").toLowerCase().includes("waterlogged")) {
    notes.push("Incident report mentions waterlogged roads — treat low-lying segments as unverified.");
  }
  if (!notes.length) notes.push("No verified live traffic or road-closure feed is connected; road conditions are unverified.");

  out.output = {
    from_name: from.name,
    to_name: to.name,
    distance_km: +distance.toFixed(1),
    estimated_duration_min: duration,
    duration_method: "Straight-line (haversine) distance ÷ nominal vehicle speed. NOT live routing/traffic.",
    label: disruptions.length ? `${ROUTE_LABELS.CANDIDATE} · ${ROUTE_LABELS.DISRUPTION} · ${ROUTE_LABELS.UNVERIFIED}` : `${ROUTE_LABELS.CANDIDATE} · ${ROUTE_LABELS.UNVERIFIED}`,
    road_safety_verified: false,
    risk_notes: notes,
    source: ctx.weather?.fallback ? "SIMULATED DATA (fallback weather) + straight-line estimate" : "Straight-line estimate; no verified road feed connected",
  };
  out.output_summary = `${out.output.distance_km} km straight-line · ~${duration} min (${vehicleType}) · ${out.output.label}`;
  out.status = "SUCCESS";
  return out;
}
