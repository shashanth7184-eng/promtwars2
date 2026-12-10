import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const PRIORITY_WEIGHT = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
const SPEEDS = { truck: 40, van: 45, "4x4": 50, boat: 18, ambulance: 55 };

function haversineKm(a, b) {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function needKey(raw) {
  const v = String(raw || "").toLowerCase();
  if (v.includes("water")) return "water";
  if (v.includes("food") || v.includes("packet")) return "food";
  if (v.includes("medic") || v.includes("medical") || v.includes("first")) return "medicine";
  if (v.includes("blanket")) return "blankets";
  if (v.includes("hygiene")) return "hygiene";
  return null;
}

const NEED_MATCH = {
  water: ["water"],
  food: ["food"],
  medicine: ["medical", "first-aid", "medicine"],
  blankets: ["blanket"],
  hygiene: ["hygiene"],
};

function matchRows(inventory, key) {
  const terms = NEED_MATCH[key] || [];
  return inventory.filter((r) => terms.some((t) => String(r.item_name || "").toLowerCase().includes(t)));
}

async function geminiSummary(apiKey, payload) {
  if (!apiKey) return { llm_used: false, note: "GEMINI_API_KEY secret not configured — deterministic rule-based agents used." };
  try {
    const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.0-flash";
    const prompt = `In 3 sentences, summarise this proposed relief mission for a coordinator. Do not claim dispatch or safety. JSON input: ${JSON.stringify(payload)}`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3 },
        }),
      },
    );
    if (!res.ok) throw new Error(`Gemini responded ${res.status}`);
    const j = await res.json();
    const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    return { llm_used: true, summary: text, source: "AI GENERATED (Gemini via Edge Function)" };
  } catch (err) {
    return { llm_used: false, error: err.message, note: "Gemini unavailable — deterministic result returned unchanged." };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "Method not allowed. Use POST with {incident_id}." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !serviceKey) {
    return json(500, { ok: false, error: "Server misconfigured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY secrets missing." });
  }

  let body;
  try {
    body = await req.json();
  } catch (err) {
    return json(400, { ok: false, error: `Invalid JSON body: ${err.message}` });
  }
  const incidentId = body.incident_id;
  if (!incidentId) return json(400, { ok: false, error: "incident_id is required." });

  const authHeader = req.headers.get("Authorization") || "";
  const userClient = createClient(supabaseUrl, anonKey || serviceKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json(401, { ok: false, error: "Authentication required. Sign in with a coordinator/admin account." });
  }
  const user = userData.user;

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: profile } = await admin.from("profiles").select("role,email").eq("id", user.id).maybeSingle();
  const role = profile?.role || "viewer";
  if (role !== "admin" && role !== "coordinator") {
    return json(403, { ok: false, error: `Role "${role}" cannot run coordination. Minimum role: coordinator.` });
  }
  const actorLabel = profile?.email || user.email || user.id;

  const t0 = Date.now();
  const logs = [];
  const runAgent = (agentName, fn) => {
    const start = performance.now();
    try {
      const r = fn();
      const log = { agent_name: agentName, status: r.status || "SUCCESS", duration_ms: Math.max(1, Math.round(performance.now() - start)), llm_used: false, ...r };
      logs.push(log);
      return log;
    } catch (err) {
      const log = {
        agent_name: agentName, status: "FAILED", duration_ms: Math.max(1, Math.round(performance.now() - start)),
        llm_used: false, input_summary: "", output_summary: `Agent failed: ${err.message}`, output_json: { error: err.message }, error_message: err.message,
      };
      logs.push(log);
      return log;
    }
  };

  try {
    const [incRes, zoneRes, invRes, vehRes, ordRes, itemRes, misRes] = await Promise.all([
      admin.from("incidents").select("*").eq("id", incidentId).maybeSingle(),
      admin.from("affected_zones").select("*").eq("incident_id", incidentId),
      admin.from("inventory").select("*"),
      admin.from("vehicles").select("*"),
      admin.from("relief_orders").select("*").eq("incident_id", incidentId),
      admin.from("relief_order_items").select("*, relief_orders!inner(incident_id)"),
      admin.from("missions").select("id,vehicle_id,status").in("status", ["PROPOSED", "APPROVED"]),
    ]);
    if (incRes.error) throw new Error(`Loading incident failed: ${incRes.error.message}`);
    const incident = incRes.data;
    if (!incident) return json(404, { ok: false, error: "Incident not found." });
    if (!String(incident.title || "").trim()) return json(400, { ok: false, error: "Incident has no title — fix it before coordination." });

    const zones = zoneRes.data || [];
    const inventory = invRes.data || [];
    const vehicles = vehRes.data || [];
    const orders = ordRes.data || [];
    const orderItems = (itemRes.data || []).filter((i) => i.relief_orders?.incident_id === incidentId);
    const missions = misRes.data || [];

    const topZone = [...zones].sort((a, b) =>
      (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0) || Number(b.population || 0) - Number(a.population || 0)
    )[0] || null;

    const disasterLog = runAgent("Disaster Intelligence Agent", () => {
      let score = Number(incident.severity || 5);
      if (Number(incident.population_affected) > 5000) score += 1;
      score = Math.max(1, Math.min(10, score));
      const priority = score >= 8 ? "CRITICAL" : score >= 6 ? "HIGH" : score >= 4 ? "MEDIUM" : "LOW";
      return {
        status: "SUCCESS",
        input_summary: `${incident.disaster_type} at ${incident.location_name}; population ${incident.population_affected}`,
        output_summary: `${incident.disaster_type} severity ${score}/10 (${priority})`,
        output_json: {
          disaster_classification: incident.disaster_type, severity_score_1_to_10: score,
          affected_population_estimate: Number(incident.population_affected || 0),
          affected_population_note: "Operator-reported estimate — NOT a verified count.",
          priority_level: priority, zones_assessed: zones.length,
        },
      };
    });

    const supplyLog = runAgent("Supply & Inventory Agent", () => {
      const demand = new Map();
      const add = (k, q) => {
        if (!k || !(q > 0)) return;
        demand.set(k, (demand.get(k) || 0) + Number(q));
      };
      for (const z of zones) for (const [k, q] of Object.entries(z.needs || {})) add(needKey(k), q);
      for (const o of orders.filter((x) => !["FULFILLED", "REJECTED"].includes(x.status))) {
        for (const i of orderItems.filter((x) => x.order_id === o.id)) {
          add(needKey(i.item_name), Math.max(0, Number(i.quantity_needed) - Number(i.quantity_fulfilled || 0)));
        }
      }
      const remaining = new Map(inventory.map((r) => [r.id, Number(r.quantity || 0)]));
      const items = [];
      const allocations = [];
      let totalShortage = 0;
      for (const [key, required] of demand.entries()) {
        const matched = matchRows(inventory, key);
        const available = matched.reduce((s, r) => s + Number(r.quantity || 0), 0);
        const shortage = Math.max(0, required - available);
        totalShortage += shortage;
        items.push({ need_key: key, required, available, shortage });
        let left = required;
        for (const row of matched) {
          if (left <= 0) break;
          const take = Math.min(remaining.get(row.id) || 0, left);
          if (take > 0) {
            allocations.push({ need_key: key, item_name: row.item_name, inventory_id: row.id, quantity: take });
            remaining.set(row.id, (remaining.get(row.id) || 0) - take);
            left -= take;
          }
        }
      }
      return {
        status: "SUCCESS",
        input_summary: `${inventory.length} inventory records; demand from ${zones.length} zones and open orders`,
        output_summary: `${items.length} supply lines · shortage ${totalShortage} units · ${allocations.length} allocation lines`,
        output_json: { items, allocations, total_shortage_units: totalShortage },
      };
    });

    const neededUnits = (supplyLog.output_json?.allocations || []).reduce((s, a) => s + Number(a.quantity), 0);
    const busy = new Set(missions.filter((m) => m.vehicle_id).map((m) => m.vehicle_id));
    const fleetLog = runAgent("Fleet Coordination Agent", () => {
      const scored = vehicles.map((v) => {
        let reason = null;
        if (v.status === "MAINTENANCE") reason = "in MAINTENANCE";
        else if (busy.has(v.id)) reason = "already on an active mission";
        else if (v.status !== "AVAILABLE") reason = `status ${v.status}`;
        const fit = neededUnits === 0 ? 0.5 : Math.min(1, Number(v.capacity || 0) / neededUnits);
        const score = reason ? -1 : +(fit * 0.65 + (Number(v.fuel_percent || 0) / 100) * 0.35).toFixed(2);
        return { vehicle_id: v.id, code: v.code, name: v.name, type: v.type, capacity: Number(v.capacity || 0), score, excluded_reason: reason };
      });
      const recommended = scored.filter((s) => s.score >= 0).sort((a, b) => b.score - a.score);
      return {
        status: recommended.length ? "SUCCESS" : "FALLBACK",
        error_message: recommended.length ? null : "No AVAILABLE vehicle free for allocation.",
        input_summary: `${vehicles.length} vehicles; need ~${neededUnits} units`,
        output_summary: recommended.length ? `Recommended ${recommended[0].code} (score ${recommended[0].score})` : "No available vehicle",
        output_json: { recommended, excluded: scored.filter((s) => s.score < 0) },
      };
    });

    const reliefLog = runAgent("Relief Order Agent", () => {
      const sorted = [...orders].sort((a, b) => (PRIORITY_WEIGHT[b.urgency] || 0) - (PRIORITY_WEIGHT[a.urgency] || 0));
      const invalid = sorted.filter((o) => !orderItems.some((i) => i.order_id === o.id));
      return {
        status: "SUCCESS",
        input_summary: `${orders.length} relief orders for incident`,
        output_summary: `${sorted.length} orders prioritised by urgency · ${invalid.length} without items`,
        output_json: { prioritized: sorted.map((o) => ({ order_id: o.id, title: o.title, urgency: o.urgency, status: o.status })), invalid_orders: invalid.map((o) => o.id) },
      };
    });

    const recommendedVehicle = fleetLog.output_json?.recommended?.[0] || null;
    const firstAlloc = supplyLog.output_json?.allocations?.[0];
    const whRow = firstAlloc ? inventory.find((r) => r.id === firstAlloc.inventory_id) : null;
    const from = whRow && whRow.warehouse_lat != null
      ? { name: whRow.warehouse_name || "Warehouse", lat: Number(whRow.warehouse_lat), lng: Number(whRow.warehouse_lng) }
      : { name: incident.location_name, lat: Number(incident.lat), lng: Number(incident.lng) };
    const to = topZone
      ? { name: topZone.name, lat: Number(topZone.lat), lng: Number(topZone.lng) }
      : { name: incident.location_name, lat: Number(incident.lat), lng: Number(incident.lng) };

    const routeLog = runAgent("Route Intelligence Agent", () => {
      const distance = haversineKm(from, to);
      const duration = Math.round((distance / (SPEEDS[recommendedVehicle?.type] || 40)) * 60);
      return {
        status: "SUCCESS",
        input_summary: `${from.name} → ${to.name}`,
        output_summary: `${distance.toFixed(1)} km straight-line · ~${duration} min · CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION`,
        output_json: {
          from_name: from.name, to_name: to.name, distance_km: +distance.toFixed(1),
          estimated_duration_min: duration, label: "CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION",
          road_safety_verified: false,
          risk_notes: "Straight-line estimate only. No verified live traffic/road feed is connected; verify conditions before travel.",
          source: "Edge Function straight-line estimate",
        },
      };
    });

    const coordinatorLog = runAgent("Central Mission Coordinator", () => {
      const allocations = supplyLog.output_json?.allocations || [];
      if (!allocations.length || !recommendedVehicle) {
        return {
          status: "FALLBACK",
          error_message: !allocations.length ? "No stock-backed allocations." : "No available vehicle.",
          input_summary: "Combined specialist outputs",
          output_summary: "No mission proposed — missing resources (see agent_logs output_json).",
          output_json: { mission_proposed: false, missing: [!allocations.length && "allocations", !recommendedVehicle && "vehicle"].filter(Boolean) },
        };
      }
      const capacity = Number(recommendedVehicle.capacity || 0);
      let used = 0;
      const items = [];
      for (const a of allocations) {
        const room = capacity - used;
        if (room <= 0) break;
        const take = Math.min(Number(a.quantity), room);
        items.push({ inventory_id: a.inventory_id, item_name: a.item_name, quantity: take });
        used += take;
      }
      const mission = {
        title: `Proposed relief mission — ${to.name}`,
        incident_id: incident.id,
        zone_id: topZone?.id || null,
        status: "PROPOSED",
        priority: disasterLog.output_json.priority_level,
        vehicle_id: recommendedVehicle.vehicle_id,
        destination_name: to.name,
        lat: to.lat, lng: to.lng,
        route_summary: `${routeLog.output_json.from_name} → ${routeLog.output_json.to_name}: ${routeLog.output_json.distance_km} km straight-line, ~${routeLog.output_json.estimated_duration_min} min. CANDIDATE ROUTE — road safety NOT verified.`,
        estimated_duration_min: routeLog.output_json.estimated_duration_min,
        data_labels: "AI GENERATED · UNVERIFIED (proposal only)",
        created_by: actorLabel,
      };
      return {
        status: "SUCCESS",
        input_summary: "Combined specialist outputs",
        output_summary: `Proposed ${recommendedVehicle.code} mission · ${used} units · approval required`,
        output_json: { mission_proposed: true, mission, mission_items_preview: items, units_planned: used, llm_summary_pending: true },
      };
    });

    let mission = null;
    let routeAssessment = null;
    const coord = coordinatorLog.output_json || {};
    if (coord.mission_proposed) {
      const { data: ra, error: raErr } = await admin.from("route_assessments").insert({
        incident_id: incident.id,
        from_name: routeLog.output_json.from_name,
        to_name: routeLog.output_json.to_name,
        distance_km: routeLog.output_json.distance_km,
        estimated_duration_min: routeLog.output_json.estimated_duration_min,
        label: routeLog.output_json.label,
        risk_notes: routeLog.output_json.risk_notes,
        source: routeLog.output_json.source,
      }).select("*").single();
      if (raErr) throw new Error(`Saving route assessment failed: ${raErr.message}`);
      routeAssessment = ra;

      const { data: m, error: mErr } = await admin.from("missions").insert(coord.mission).select("*").single();
      if (mErr) throw new Error(`Saving proposed mission failed: ${mErr.message}`);
      mission = m;
      const { error: miErr } = await admin.from("mission_items").insert(
        coord.mission_items_preview.map((i) => ({ mission_id: m.id, ...i })),
      );
      if (miErr) throw new Error(`Saving mission items failed: ${miErr.message}`);
      await admin.from("route_assessments").update({ mission_id: m.id }).eq("id", ra.id);
    }

    const gemini = await geminiSummary(Deno.env.get("GEMINI_API_KEY") || "", {
      mission_title: coord.mission?.title || null,
      units: coord.units_planned || 0,
      shortage: supplyLog.output_json?.total_shortage_units || 0,
    });
    coordinatorLog.output_json = { ...coordinatorLog.output_json, llm_summary: gemini };
    coordinatorLog.llm_used = Boolean(gemini.llm_used);

    for (const log of logs) {
      const { error: logErr } = await admin.from("agent_logs").insert({
        mission_id: mission?.id || null,
        incident_id: incident.id,
        agent_name: log.agent_name,
        status: log.status,
        input_summary: log.input_summary || "",
        output_summary: log.output_summary || "",
        output_json: log.output_json || {},
        error_message: log.error_message || null,
        duration_ms: log.duration_ms || 1,
        llm_used: Boolean(log.llm_used),
      });
      if (logErr) console.error(`coordinate-mission: agent_log insert failed for ${log.agent_name}:`, logErr.message);
    }

    await admin.from("activity_logs").insert({
      actor: actorLabel,
      action: mission ? "AI coordination run — mission proposed (Edge Function)" : "AI coordination run — no mission (Edge Function)",
      entity_type: "incident",
      entity_id: String(incident.id),
      details: coordinatorLog.output_summary,
    });

    return json(200, {
      ok: true,
      mission,
      route_assessment: routeAssessment,
      logs: logs.map((l) => ({ agent_name: l.agent_name, status: l.status, output_summary: l.output_summary, duration_ms: l.duration_ms, llm_used: l.llm_used })),
      summary: coordinatorLog.output_summary,
      duration_ms_total: Date.now() - t0,
    });
  } catch (err) {
    console.error("coordinate-mission failed:", err);
    return json(500, { ok: false, error: err.message });
  }
});
