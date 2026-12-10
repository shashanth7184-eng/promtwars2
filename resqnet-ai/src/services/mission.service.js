import { dbList, dbInsert, loadDemoDb, saveDemoDb, useSupabase, logActivity } from "./store.js";
import { getSupabaseClient } from "./supabase.js";

export const listMissions = () => dbList("missions");
export const listMissionItems = () => dbList("mission_items", null);
export const listApprovals = () => dbList("mission_approvals");

export async function createMissionRecord(mission, items, actor) {
  const row = await dbInsert("missions", mission);
  for (const item of items) {
    await dbInsert("mission_items", { mission_id: row.id, ...item });
  }
  await logActivity(actor?.email || actor?.id || "system", "Proposed mission created", "mission", row.id, row.title);
  return row;
}

export async function decideMission(missionId, decision, note, actor) {
  const actorLabel = actor?.email || actor?.id || "unknown";
  const actorId = actor?.id || actorLabel;

  if (useSupabase()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.rpc("approve_mission", {
      p_mission_id: missionId,
      p_decision: decision,
      p_note: note || "",
    });
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data[0] : data;
  }

  const db = loadDemoDb();
  const mission = (db.missions || []).find((m) => m.id === missionId);
  if (!mission) throw new Error("Mission not found in demo data.");
  if (mission.status !== "PROPOSED") throw new Error(`Mission is ${mission.status}; only PROPOSED missions can be approved or rejected.`);

  const items = (db.mission_items || []).filter((i) => i.mission_id === missionId);
  const now = new Date().toISOString();

  if (decision === "APPROVED") {
    const vehicle = mission.vehicle_id ? (db.vehicles || []).find((v) => v.id === mission.vehicle_id) : null;
    if (mission.vehicle_id && !vehicle) throw new Error("The recommended vehicle no longer exists. Re-run AI coordination.");
    if (vehicle) {
      const clash = (db.missions || []).find((m) => m.id !== missionId && m.vehicle_id === vehicle.id && m.status === "APPROVED");
      if (clash) throw new Error(`Vehicle ${vehicle.code || vehicle.name} is already committed to approved mission "${clash.title}".`);
      if (vehicle.status === "MAINTENANCE") throw new Error(`Vehicle ${vehicle.code || vehicle.name} is in MAINTENANCE and cannot be approved.`);
    }
    const shortages = [];
    for (const item of items) {
      if (!item.inventory_id) continue;
      const stock = (db.inventory || []).find((r) => r.id === item.inventory_id);
      if (!stock) {
        shortages.push(`${item.item_name}: linked stock record missing`);
      } else if (Number(item.quantity) > Number(stock.quantity)) {
        shortages.push(`${item.item_name}: need ${item.quantity}, only ${stock.quantity} available`);
      }
    }
    if (shortages.length) {
      throw new Error(`Cannot approve — insufficient stock (nothing was deducted): ${shortages.join("; ")}.`);
    }
    for (const item of items) {
      if (!item.inventory_id) continue;
      const stock = db.inventory.find((r) => r.id === item.inventory_id);
      stock.quantity = Number(stock.quantity) - Number(item.quantity);
      stock.updated_at = now;
    }
    if (vehicle) {
      vehicle.status = "ASSIGNED";
      vehicle.updated_at = now;
      db.vehicle_locations = db.vehicle_locations || [];
      db.vehicle_locations.push({ id: `vloc-${Date.now().toString(36)}`, vehicle_id: vehicle.id, lat: vehicle.lat, lng: vehicle.lng, recorded_at: now });
    }
    mission.status = "APPROVED";
  } else if (decision === "REJECTED") {
    mission.status = "REJECTED";
  } else {
    throw new Error(`Unknown decision: ${decision}`);
  }

  mission.approved_by = actorLabel;
  mission.approved_at = now;
  db.mission_approvals = db.mission_approvals || [];
  db.mission_approvals.push({ id: `appr-${Date.now().toString(36)}`, mission_id: missionId, decided_by: actorId, decision, note: note || "", created_at: now });
  db.activity_logs = db.activity_logs || [];
  db.activity_logs.push({
    id: `act-${Date.now().toString(36)}`, actor: actorLabel,
    action: decision === "APPROVED" ? "Mission approved (stock committed, approval recorded)" : "Mission rejected",
    entity_type: "mission", entity_id: missionId,
    details: `${mission.title}${note ? ` — ${note}` : ""}`, created_at: now,
  });
  saveDemoDb();
  return { ...mission };
}
