import { dbList, dbGet, dbInsert, dbUpdate, dbRemove, logActivity, isDemoMode, loadDemoDb, saveDemoDb } from "./store.js";

export const listIncidents = () => dbList("incidents");
export const getIncident = (id) => dbGet("incidents", id);

export async function createIncident(data, actor) {
  const row = await dbInsert("incidents", { ...data, severity: Number(data.severity), population_affected: Number(data.population_affected || 0), lat: Number(data.lat), lng: Number(data.lng) });
  await logActivity(actor, "Incident created", "incident", row.id, row.title);
  return row;
}

export async function updateIncident(id, data, actor) {
  const row = await dbUpdate("incidents", id, { ...data, severity: Number(data.severity), population_affected: Number(data.population_affected || 0), lat: Number(data.lat), lng: Number(data.lng) });
  await logActivity(actor, "Incident updated", "incident", id, row.title);
  return row;
}

export async function deleteIncident(id, actor) {
  await dbRemove("incidents", id);
  if (isDemoMode()) {
    const db = loadDemoDb();
    const zoneIds = new Set((db.affected_zones || []).filter((z) => z.incident_id === id).map((z) => z.id));
    const orderIds = new Set((db.relief_orders || []).filter((o) => o.incident_id === id).map((o) => o.id));
    const missionIds = new Set((db.missions || []).filter((m) => m.incident_id === id).map((m) => m.id));
    db.affected_zones = (db.affected_zones || []).filter((z) => z.incident_id !== id);
    db.relief_orders = (db.relief_orders || []).filter((o) => o.incident_id !== id);
    db.relief_order_items = (db.relief_order_items || []).filter((i) => !orderIds.has(i.order_id));
    db.missions = (db.missions || []).filter((m) => m.incident_id !== id);
    db.mission_items = (db.mission_items || []).filter((i) => !missionIds.has(i.mission_id));
    db.mission_approvals = (db.mission_approvals || []).filter((a) => !missionIds.has(a.mission_id));
    db.route_assessments = (db.route_assessments || []).filter((r) => r.incident_id !== id);
    db.agent_logs = (db.agent_logs || []).filter((l) => l.incident_id !== id);
    saveDemoDb();
    void zoneIds;
  }
  await logActivity(actor, "Incident deleted", "incident", id, "");
}
