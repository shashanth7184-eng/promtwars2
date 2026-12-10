import { AGENT_NAMES } from "../utils/constants.js";
import { fmtNum } from "../utils/formatters.js";

const ACTIVE = ["PROPOSED", "APPROVED"];

export function runFleetAgent(ctx) {
  const out = {
    agent_key: "fleet",
    agent_name: AGENT_NAMES.fleet,
    llm_used: false,
    input_summary: `${ctx.vehicles.length} vehicles; need to carry ~${fmtNum(ctx.neededUnits || 0)} units`,
  };
  const busy = new Set(ctx.missions.filter((m) => m.vehicle_id && ACTIVE.includes(m.status)).map((m) => m.vehicle_id));
  const needed = Number(ctx.neededUnits || 0);

  const scored = ctx.vehicles.map((v) => {
    let reason = null;
    if (v.status === "MAINTENANCE") reason = "in MAINTENANCE";
    else if (busy.has(v.id)) reason = "already committed to an active proposed/approved mission";
    else if (v.status === "ASSIGNED" || v.status === "IN_TRANSIT") reason = `status ${v.status} (simulated tracking)`;
    const capacityFit = needed === 0 ? 0.5 : Math.min(1, Number(v.capacity || 0) / needed);
    const fuelFit = Number(v.fuel_percent || 0) / 100;
    const score = reason ? -1 : +(capacityFit * 0.65 + fuelFit * 0.35).toFixed(2);
    return {
      vehicle_id: v.id,
      code: v.code,
      name: v.name,
      type: v.type,
      capacity: Number(v.capacity || 0),
      fuel_percent: Number(v.fuel_percent || 0),
      status: v.status,
      driver_name: v.driver_name || "",
      score,
      can_carry_full_load: Number(v.capacity || 0) >= needed,
      excluded_reason: reason,
    };
  });

  const recommended = scored.filter((s) => s.score >= 0).sort((a, b) => b.score - a.score);
  const excluded = scored.filter((s) => s.score < 0);
  out.output = {
    recommended,
    excluded,
    note: recommended.length
      ? "Top recommendation is by capacity fit + fuel. A vehicle is never double-allocated to two active missions."
      : "No vehicle is currently available. Register or free a vehicle, then re-run coordination.",
  };
  out.output_summary = recommended.length
    ? `Recommended: ${recommended[0].code} ${recommended[0].name} (score ${recommended[0].score})${recommended[0].can_carry_full_load ? "" : " — partial load"} · ${excluded.length} excluded`
    : `No available vehicle (${excluded.length} excluded)`;
  out.status = recommended.length ? "SUCCESS" : "FALLBACK";
  if (!recommended.length) out.error = "No AVAILABLE vehicle free for allocation.";
  return out;
}
