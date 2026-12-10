import { getSupabaseClient, isSupabaseConfigured } from "./supabase.js";
import { seedDemoDb } from "./demoData.js";
import { uid } from "../utils/formatters.js";

const DEMO_KEY = "resqnet_demo_v1";
const MODE_KEY = "resqnet_mode";
const SESSION_KEY = "resqnet_session";

export function getMode() {
  try {
    return localStorage.getItem(MODE_KEY) || (isSupabaseConfigured() ? "connected" : "demo");
  } catch {
    return "demo";
  }
}

export function setMode(mode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    console.error("Could not persist mode selection.");
  }
}

function storedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isDemoMode() {
  if (!isSupabaseConfigured()) return true;
  const session = storedSession();
  if (session?.mode === "demo") return true;
  return getMode() === "demo";
}

export function useSupabase() {
  return !isDemoMode() && getSupabaseClient() !== null;
}

let demoDbCache = null;

export function loadDemoDb() {
  if (demoDbCache) return demoDbCache;
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 1 && Array.isArray(parsed.incidents)) {
        demoDbCache = parsed;
        return demoDbCache;
      }
    }
  } catch (err) {
    console.error("Failed to load demo database, reseeding.", err);
  }
  demoDbCache = seedDemoDb();
  saveDemoDb();
  return demoDbCache;
}

export function saveDemoDb() {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(demoDbCache));
  } catch (err) {
    console.error("Failed to persist demo database.", err);
    throw new Error("Demo data could not be saved (browser storage unavailable or full).");
  }
}

export function resetDemoDb() {
  demoDbCache = seedDemoDb();
  saveDemoDb();
  return demoDbCache;
}

function sortRows(rows, orderBy) {
  const copy = [...rows];
  if (orderBy && copy.every((r) => r[orderBy] !== undefined)) {
    copy.sort((a, b) => String(b[orderBy]).localeCompare(String(a[orderBy])));
  }
  return copy;
}

export async function dbList(table, orderBy = "created_at") {
  if (useSupabase()) {
    const sb = getSupabaseClient();
    let q = sb.from(table).select("*");
    if (orderBy) q = q.order(orderBy, { ascending: false });
    const { data, error } = await q;
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    return data || [];
  }
  const db = loadDemoDb();
  return sortRows(db[table] || [], orderBy).map((r) => ({ ...r }));
}

export async function dbGet(table, id) {
  if (useSupabase()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(`Could not load record: ${error.message}`);
    return data;
  }
  const row = (loadDemoDb()[table] || []).find((r) => r.id === id);
  return row ? { ...row } : null;
}

export async function dbInsert(table, row) {
  if (useSupabase()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.from(table).insert(row).select("*").single();
    if (error) throw new Error(`Could not save to ${table}: ${error.message}`);
    return data;
  }
  const db = loadDemoDb();
  const now = new Date().toISOString();
  const record = { id: row.id || uid("rec"), created_at: row.created_at || now, ...row };
  if (record.updated_at === undefined && "updated_at" in record || table === "inventory" || table === "vehicles" || table === "incidents") {
    record.updated_at = now;
  }
  if (table === "incidents" && !record.source_label) record.source_label = "SIMULATED DATA";
  db[table] = db[table] || [];
  db[table].push(record);
  saveDemoDb();
  return { ...record };
}

export async function dbUpdate(table, id, patch) {
  if (useSupabase()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.from(table).update(patch).eq("id", id).select("*").single();
    if (error) throw new Error(`Could not update ${table}: ${error.message}`);
    return data;
  }
  const db = loadDemoDb();
  const rows = db[table] || [];
  const idx = rows.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error(`Record ${id} not found in ${table}.`);
  rows[idx] = { ...rows[idx], ...patch, updated_at: new Date().toISOString() };
  saveDemoDb();
  return { ...rows[idx] };
}

export async function dbRemove(table, id) {
  if (useSupabase()) {
    const sb = getSupabaseClient();
    const { error } = await sb.from(table).delete().eq("id", id);
    if (error) throw new Error(`Could not delete from ${table}: ${error.message}`);
    return true;
  }
  const db = loadDemoDb();
  const rows = db[table] || [];
  const next = rows.filter((r) => r.id !== id);
  if (next.length === rows.length) throw new Error(`Record ${id} not found in ${table}.`);
  db[table] = next;
  saveDemoDb();
  return true;
}

export async function logActivity(actor, action, entityType, entityId, details) {
  try {
    await dbInsert("activity_logs", {
      actor: actor || "system",
      action,
      entity_type: entityType || "system",
      entity_id: entityId ? String(entityId) : null,
      details: details || "",
    });
  } catch (err) {
    console.error("Activity log write failed (main operation already completed):", err);
  }
}
