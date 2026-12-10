import { dbList, dbInsert, dbUpdate, isDemoMode, useSupabase, logActivity } from "../services/store.js";
import { getSupabaseClient } from "../services/supabase.js";
import { getWeather } from "../services/weather.service.js";
import { createMissionRecord } from "../services/mission.service.js";
import { PRIORITY_WEIGHT, DATA_LABELS } from "../utils/constants.js";
import { runDisasterAgent } from "./disaster.agent.js";
import { runSupplyAgent } from "./supply.agent.js";
import { runFleetAgent } from "./fleet.agent.js";
import { runRouteAgent } from "./route.agent.js";
import { runReliefAgent } from "./relief.agent.js";
import { runCoordinatorAgent } from "./coordinator.agent.js";

function timed(fn, ctx) {
  const t0 = performance.now();
  const result = fn(ctx);
  result.duration_ms = Math.max(1, Math.round(performance.now() - t0));
  return result;
}

function failedLog(agentKey, agentName, err) {
  return {
    agent_key: agentKey,
    agent_name: agentName,
    status: "FAILED",
    input_summary: "",
    output_summary: `Agent failed: ${err.message}`,
    output: { error: err.message },
    error: err.message,
    llm_used: false,
    duration_ms: 1,
  };
}

export async function latestAgentLogs() {
  const logs = await dbList("agent_logs");
  const byAgent = new Map();
  for (const log of logs) {
    if (!byAgent.has(log.agent_name)) byAgent.set(log.agent_name, log);
  }
  return byAgent;
}

export async function runCoordination(incidentId, actor, onStep = () => {}) {
  const actorLabel = actor?.email || actor?.id || "system";

  if (useSupabase()) {
    const sb = getSupabaseClient();
    try {
      const { data, error } = await sb.functions.invoke("coordinate-mission", { body: { incident_id: incidentId } });
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error(data?.error || "coordinate-mission returned an error response.");
      return { ...data, mode: "edge-function", fallback: false };
    } catch (err) {
      console.error("coordinate-mission Edge Function failed; falling back to local rule-based orchestration against the database.", err);
    }
  }

  const [incidents, zones, orders, orderItems, inventory, vehicles, missions, routeAssessments] = await Promise.all([
    dbList("incidents"),
    dbList("affected_zones"),
    dbList("relief_orders"),
    dbList("relief_order_items", null),
    dbList("inventory"),
    dbList("vehicles"),
    dbList("missions"),
    dbList("route_assessments"),
  ]);
  const incident = incidents.find((i) => i.id === incidentId);
  if (!incident) throw new Error("Incident not found. Select an incident first.");
  if (Number(incident.severity) < 1 || Number(incident.severity) > 10) throw new Error("Incident severity must be between 1 and 10 before coordination.");
  if (!String(incident.title || "").trim()) throw new Error("Incident has no title — fix the incident record first.");

  const weather = await getWeather(Number(incident.lat), Number(incident.lng));
  const topZone = zones
    .filter((z) => z.incident_id === incident.id)
    .sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0) || Number(b.population || 0) - Number(a.population || 0))[0] || null;

  const ctx = {
    incident, zones, orders, orderItems, inventory, vehicles, missions, routeAssessments,
    weather, topZone, neededUnits: 0,
    dataLabel: `${DATA_LABELS.AI} · ${isDemoMode() ? DATA_LABELS.SIMULATED : "Proposed from database records (unverified inputs)"} · UNVERIFIED`,
    actorLabel,
  };

  const results = {};
  const resultsList = [];
  const step = async (key, name, fn) => {
    let log;
    try {
      log = timed(fn, ctx);
    } catch (err) {
      console.error(`${name} failed:`, err);
      log = failedLog(key, name, err);
    }
    results[key] = log;
    resultsList.push(log);
    onStep({ ...log, step: resultsList.length });
    return log;
  };

  await step("disaster", "Disaster Intelligence Agent", (c) => runDisasterAgent(c));
  await step("supply", "Supply & Inventory Agent", (c) => runSupplyAgent(c));
  ctx.neededUnits = results.supply.output?.allocations?.reduce((s, a) => s + Number(a.quantity), 0) || 0;
  await step("fleet", "Fleet Coordination Agent", (c) => runFleetAgent(c));
  await step("relief", "Relief Order Agent", (c) => runReliefAgent(c));

  const firstAlloc = results.supply.output?.allocations?.[0];
  const warehouseRow = firstAlloc ? inventory.find((r) => r.id === firstAlloc.inventory_id) : null;
  const from = warehouseRow && warehouseRow.warehouse_lat != null
    ? { name: warehouseRow.warehouse_name || "Warehouse", lat: Number(warehouseRow.warehouse_lat), lng: Number(warehouseRow.warehouse_lng) }
    : { name: incident.location_name, lat: Number(incident.lat), lng: Number(incident.lng) };
  const to = topZone
    ? { name: topZone.name, lat: Number(topZone.lat), lng: Number(topZone.lng) }
    : { name: incident.location_name, lat: Number(incident.lat), lng: Number(incident.lng) };
  const recommendedVehicle = results.fleet.output?.recommended?.[0];
  ctx.routeInput = { from, to, vehicleType: recommendedVehicle?.type || "truck" };
  await step("route", "Route Intelligence Agent", (c) => runRouteAgent(c));

  ctx.results = results;
  ctx.resultsList = resultsList;
  let coordinatorLog;
  try {
    coordinatorLog = timed((c) => runCoordinatorAgent(c), ctx);
  } catch (err) {
    console.error("Central Mission Coordinator failed:", err);
    coordinatorLog = failedLog("coordinator", "Central Mission Coordinator", err);
  }
  results.coordinator = coordinatorLog;
  resultsList.push(coordinatorLog);
  onStep({ ...coordinatorLog, step: resultsList.length });

  let mission = null;
  let routeAssessment = null;
  const coordOut = coordinatorLog.output || {};
  if (coordOut.mission_proposed && coordOut.mission) {
    routeAssessment = await dbInsert("route_assessments", {
      mission_id: null,
      incident_id: incident.id,
      from_name: results.route.output.from_name,
      to_name: results.route.output.to_name,
      distance_km: results.route.output.distance_km,
      estimated_duration_min: results.route.output.estimated_duration_min,
      label: results.route.output.label,
      risk_notes: results.route.output.risk_notes.join(" "),
      source: results.route.output.source,
    });
    mission = await createMissionRecord(coordOut.mission, coordOut.mission_items_preview, actor);
    if (routeAssessment && mission) {
      try {
        await dbUpdate("route_assessments", routeAssessment.id, { mission_id: mission.id });
      } catch (err) {
        console.error("Could not link route assessment to mission:", err);
      }
    }
  }

  for (const log of resultsList) {
    await dbInsert("agent_logs", {
      mission_id: mission?.id || null,
      incident_id: incident.id,
      agent_name: log.agent_name,
      status: log.status,
      input_summary: log.input_summary || "",
      output_summary: log.output_summary || "",
      output_json: log.output || {},
      error_message: log.error || null,
      duration_ms: log.duration_ms || 1,
      llm_used: Boolean(log.llm_used),
    });
  }

  await logActivity(
    actorLabel,
    mission ? "AI coordination run — mission proposed" : "AI coordination run — no mission (see logs)",
    "incident",
    incident.id,
    mission ? mission.title : coordinatorLog.output_summary,
  );

  return {
    ok: true,
    mode: "local-orchestrator",
    fallback: useSupabase(),
    mission,
    route_assessment: routeAssessment,
    logs: resultsList,
    weather,
    summary: coordinatorLog.output_summary,
  };
}
