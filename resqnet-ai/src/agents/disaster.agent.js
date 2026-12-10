import { AGENT_NAMES, PRIORITIES } from "../utils/constants.js";
import { fmtNum } from "../utils/formatters.js";

function base(key, inputSummary) {
  return { agent_key: key, agent_name: AGENT_NAMES[key], input_summary: inputSummary, llm_used: false };
}

export function runDisasterAgent(ctx) {
  const inc = ctx.incident;
  const out = base("disaster", `${inc.disaster_type} at ${inc.location_name}; population ${fmtNum(inc.population_affected)}; weather ${ctx.weather?.current?.rain_mm_hr ?? "?"} mm/hr rain (${ctx.weather?.source || "unknown"})`);
  let score = Number(inc.severity || 5);
  if (Number(inc.population_affected) > 5000) score += 1;
  if (Number(ctx.weather?.current?.rain_mm_hr || 0) >= 20) score += 1;
  score = Math.max(1, Math.min(10, Math.round(score)));
  const priority = score >= 8 ? "CRITICAL" : score >= 6 ? "HIGH" : score >= 4 ? "MEDIUM" : "LOW";
  const zonesForIncident = ctx.zones.filter((z) => z.incident_id === inc.id);
  out.output = {
    disaster_classification: inc.disaster_type,
    severity_score_1_to_10: score,
    affected_population_estimate: Number(inc.population_affected || 0),
    affected_population_note: "Operator-reported estimate — NOT a verified count.",
    priority_level: priority,
    zones_assessed: zonesForIncident.length,
    recommended_response:
      inc.disaster_type === "Flood"
        ? "Prioritise drinking water, medicine and dry shelter supplies to lowest-lying critical zones; re-check routes before dispatch."
        : inc.disaster_type === "Cyclone"
          ? "Prioritise shelter kits, food and water; expect access disruption and verify routes before dispatch."
          : "Prioritise the critical zones below and validate needs with field reports before committing stock.",
    uncertainties: [
      "Population and severity are estimates supplied with the incident — not independently verified.",
      ...(ctx.weather?.fallback ? ["Weather data is SIMULATED fallback (live provider unavailable)."] : []),
    ],
  };
  out.output_summary = `${inc.disaster_type} severity ${score}/10 (${priority}) · est. ${fmtNum(inc.population_affected)} people · ${zonesForIncident.length} zones`;
  out.status = "SUCCESS";
  return out;
}

export { PRIORITIES };
