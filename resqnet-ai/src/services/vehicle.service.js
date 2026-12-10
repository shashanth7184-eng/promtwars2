import { dbList, dbInsert, dbUpdate, dbRemove, logActivity } from "./store.js";

export const listVehicles = () => dbList("vehicles");
export const listMissions = () => dbList("missions");

const ACTIVE_MISSION_STATES = ["PROPOSED", "APPROVED"];

function normalize(data) {
  return {
    ...data,
    capacity: Number(data.capacity || 0),
    fuel_percent: Number(data.fuel_percent || 0),
    lat: Number(data.lat),
    lng: Number(data.lng),
  };
}

export async function createVehicle(data, actor) {
  const row = await dbInsert("vehicles", normalize(data));
  await logActivity(actor, "Vehicle registered", "vehicle", row.id, `${row.code} ${row.name}`);
  return row;
}

export async function updateVehicle(id, data, actor) {
  const row = await dbUpdate("vehicles", id, normalize(data));
  await logActivity(actor, "Vehicle updated", "vehicle", id, `${row.code} → ${row.status}`);
  return row;
}

export async function deleteVehicle(id, actor) {
  const missions = await listMissions();
  if (missions.some((m) => m.vehicle_id === id && ACTIVE_MISSION_STATES.includes(m.status))) {
    throw new Error("This vehicle is on an active proposed/approved mission. Reject or complete that mission first.");
  }
  await dbRemove("vehicles", id);
  await logActivity(actor, "Vehicle removed", "vehicle", id, "");
}

export async function assignVehicleToMission(vehicleId, missionId, actor) {
  const missions = await listMissions();
  const clash = missions.find((m) => m.id !== missionId && m.vehicle_id === vehicleId && ACTIVE_MISSION_STATES.includes(m.status));
  if (clash) throw new Error(`Vehicle is already committed to mission ${clash.title || clash.id}. One vehicle cannot serve two active missions.`);
  const mission = missions.find((m) => m.id === missionId);
  if (!mission) throw new Error("Mission not found.");
  if (!ACTIVE_MISSION_STATES.includes(mission.status)) throw new Error("Only PROPOSED or APPROVED missions can take a vehicle.");
  const updated = await dbUpdate("missions", missionId, { vehicle_id: vehicleId });
  await logActivity(actor, "Vehicle assigned to proposed mission", "mission", missionId, `vehicle=${vehicleId}`);
  return updated;
}
