import type { State } from "./types";

/** Bundled snapshot used only if the backend is unreachable, so the dashboard
 * still renders a realistic scene (with an obvious "offline" badge). */
const C = { lat: 26.1445, lng: 91.7362 };
const p = (dlat: number, dlng: number) => ({ lat: C.lat + dlat, lng: C.lng + dlng });

export const MOCK_STATE: State = {
  incident: { id: "INC-1", title: "Brahmaputra Flood — River Belt Sector", type: "flood", status: "active", center: C, region_name: "Brahmaputra River Belt — Guwahati Sector", created_at: new Date().toISOString() },
  shelters: [
    { id: "S-1", name: "Shelter 1 — Riverside School", ...p(-0.018, -0.03), population: 1250, needs: { food: 900, water: 1400, medicine: 60, blankets: 500, hygiene: 300 }, delivered: { food: 620, water: 840, medicine: 40, blankets: 300, hygiene: 150 }, priority: 2 },
    { id: "S-2", name: "Shelter 2 — North Bank Stadium", ...p(0.028, -0.012), population: 2100, needs: { food: 1500, water: 2200, medicine: 90, blankets: 800, hygiene: 450 }, delivered: { food: 1500, water: 2200, medicine: 90, blankets: 800, hygiene: 450 }, priority: 3 },
    { id: "S-3", name: "Shelter 3 — Ferry Ghat Community Hall", ...p(-0.006, 0.022), population: 780, needs: { food: 600, water: 900, medicine: 140, blankets: 320, hygiene: 180 }, delivered: { food: 120, water: 200, medicine: 30, blankets: 60, hygiene: 40 }, priority: 1 },
    { id: "S-4", name: "Shelter 4 — Hillview Ashram", ...p(0.045, 0.03), population: 640, needs: { food: 450, water: 700, medicine: 40, blankets: 260, hygiene: 120 }, delivered: { food: 300, water: 420, medicine: 25, blankets: 140, hygiene: 70 }, priority: 1 },
    { id: "S-5", name: "Shelter 5 — Railway Colony Block", ...p(0.012, 0.048), population: 980, needs: { food: 700, water: 1100, medicine: 55, blankets: 380, hygiene: 210 }, delivered: { food: 700, water: 980, medicine: 55, blankets: 380, hygiene: 210 }, priority: 2 },
    { id: "S-6", name: "Shelter 6 — Market Yard Relief Camp", ...p(-0.024, 0.038), population: 1640, needs: { food: 1200, water: 1800, medicine: 75, blankets: 650, hygiene: 330 }, delivered: { food: 540, water: 700, medicine: 35, blankets: 260, hygiene: 140 }, priority: 2 },
  ],
  suppliers: [
    { id: "SUP-1", name: "Central Warehouse A", kind: "warehouse", ...p(0.032, -0.045), reliability: 0.97, lead_time_min: 25, online: true, inventory: { food: 4200, water: 5600, blankets: 2100, hygiene: 1400 } },
    { id: "SUP-2", name: "North Depot", kind: "warehouse", ...p(0.055, 0.01), reliability: 0.93, lead_time_min: 40, online: true, inventory: { food: 3000, water: 3800, blankets: 1600, hygiene: 800, fuel: 300 } },
    { id: "SUP-3", name: "MediStore Pharmacy", kind: "pharmacy", ...p(0.006, -0.02), reliability: 0.95, lead_time_min: 20, online: true, inventory: { medicine: 640 } },
    { id: "SUP-4", name: "NGO Lifeline Hub", kind: "ngo", ...p(-0.012, 0.055), reliability: 0.9, lead_time_min: 35, online: true, inventory: { food: 1800, water: 2100, hygiene: 1200, blankets: 800 } },
    { id: "SUP-5", name: "PetroPoint Fuel Depot", kind: "fuel", ...p(0.02, 0.062), reliability: 0.88, lead_time_min: 30, online: true, inventory: { fuel: 1500 } },
    { id: "SUP-6", name: "Wholesale Mandi", kind: "wholesaler", ...p(-0.03, -0.005), reliability: 0.85, lead_time_min: 50, online: true, inventory: { food: 3600, water: 2400, blankets: 1000 } },
    { id: "SUP-7", name: "District Hospital Store", kind: "hospital", ...p(0.038, 0.042), reliability: 0.98, lead_time_min: 15, online: true, inventory: { medicine: 520, water: 1100, hygiene: 640 } },
    { id: "SUP-8", name: "Boat Rescue Base", kind: "ngo", ...p(-0.034, 0.016), reliability: 0.92, lead_time_min: 45, online: true, inventory: { food: 1200, water: 1600, medicine: 180, blankets: 600 } },
  ],
  vehicles: [
    { id: "V-1", name: "Truck T-01", type: "truck", capacity: 550, ...p(0.01, -0.02), fuel: 66, status: "en-route", driver: "R. Das" },
    { id: "V-2", name: "Truck T-02", type: "truck", capacity: 550, ...p(0.04, 0.02), fuel: 71, status: "en-route", driver: "M. Ali" },
    { id: "V-3", name: "Truck T-03", type: "truck", capacity: 500, ...p(-0.015, 0.01), fuel: 58, status: "en-route", driver: "S. Boro" },
    { id: "V-4", name: "Van V-01", type: "van", capacity: 220, ...p(0.02, 0.03), fuel: 80, status: "idle", driver: "K. Priya" },
    { id: "V-5", name: "Van V-02", type: "van", capacity: 220, ...p(-0.008, 0.04), fuel: 74, status: "en-route", driver: "J. Murmu" },
    { id: "V-6", name: "Van V-03", type: "van", capacity: 200, ...p(0.03, 0.045), fuel: 83, status: "idle", driver: "A. Rahman" },
    { id: "V-7", name: "4x4 X-01", type: "4x4", capacity: 140, ...p(0.015, 0.05), fuel: 88, status: "en-route", driver: "D. Hazarika" },
    { id: "V-8", name: "4x4 X-02", type: "4x4", capacity: 140, ...p(0.05, 0.005), fuel: 69, status: "idle", driver: "P. Kalita" },
    { id: "V-9", name: "Boat B-01", type: "boat", capacity: 320, ...p(-0.03, 0.02), fuel: 95, status: "en-route", driver: "Rescue Crew 4" },
    { id: "V-10", name: "Truck T-04", type: "truck", capacity: 520, ...p(0.0, -0.035), fuel: 62, status: "en-route", driver: "N. Saikia" },
  ],
  missions: [
    { id: "M-8", shelter_id: "S-1", shelter_name: "Shelter 1 — Riverside School", supplier_id: "SUP-1", supplier_name: "Central Warehouse A", vehicle_id: "V-1", vehicle_name: "Truck T-01", vehicle_type: "truck", items: { food: 280, water: 300 }, status: "in-transit", route: { points: [p(0.032, -0.045), p(0.005, -0.04), p(-0.01, -0.033), p(-0.018, -0.03)], risk_score: 0.14, source: "osrm", eta_min: 22 }, dist_along_km: 2.1, route_length_km: 4.4, created_sim_min: 40, delivered_after_min: null },
    { id: "M-9", shelter_id: "S-3", shelter_name: "Shelter 3 — Ferry Ghat Community Hall", supplier_id: "SUP-7", supplier_name: "District Hospital Store", vehicle_id: "V-5", vehicle_name: "Van V-02", vehicle_type: "van", items: { medicine: 80, water: 140 }, status: "in-transit", route: { points: [p(0.038, 0.042), p(0.015, 0.035), p(-0.006, 0.022)], risk_score: 0.31, source: "osrm", eta_min: 18 }, dist_along_km: 1.6, route_length_km: 5.1, created_sim_min: 44, delivered_after_min: null },
    { id: "M-10", shelter_id: "S-6", shelter_name: "Shelter 6 — Market Yard Relief Camp", supplier_id: "SUP-8", supplier_name: "Boat Rescue Base", vehicle_id: "V-9", vehicle_name: "Boat B-01", vehicle_type: "boat", items: { food: 200, water: 120 }, status: "in-transit", route: { points: [p(-0.034, 0.016), p(-0.03, 0.028), p(-0.024, 0.038)], risk_score: 0.05, source: "water-route", eta_min: 26 }, dist_along_km: 1.2, route_length_km: 3.0, created_sim_min: 48, delivered_after_min: null },
  ],
  hazard_zones: [
    { id: "HZ-1", name: "Riverbank flood fringe (south)", center: p(-0.03, 0.005), radius_km: 2.6, severity: 0.45, source: "simulated-model" },
  ],
  blockages: [],
  road_segments: [
    { id: "causeway", name: "Riverside Causeway", from: p(-0.02, -0.01), to: p(-0.008, 0.02) },
    { id: "market-rd", name: "Market Yard Rd", from: p(-0.024, 0.038), to: p(-0.01, 0.055) },
    { id: "north-bridge", name: "North Bridge Approach", from: p(0.016, 0), to: p(0.03, 0.024) },
  ],
  messages: [
    { id: "MSG-1", from_agent: "System", to_agent: "Commander", type: "INCIDENT_CREATED", payload: {}, reasoning: "New flood incident opened by the ops desk. Commander is taking charge of the swarm.", created_at: new Date().toISOString(), sim_minutes: 0 },
    { id: "MSG-2", from_agent: "Commander", to_agent: "Dispatch", type: "PLAN_MISSIONS", payload: {}, reasoning: "Incident received: Brahmaputra Flood — River Belt Sector. Decomposing needs for 6 shelters (7,390 people) and tasking SupplierDiscovery + Dispatch.", created_at: new Date().toISOString(), sim_minutes: 0 },
    { id: "MSG-3", from_agent: "Dispatch", to_agent: "FleetTracker", type: "VEHICLE_DISPATCHED", payload: {}, reasoning: "Truck T-01 (truck, cap 550) dispatched: 580 units from Central Warehouse A → Shelter 1, route risk 0.14, ETA ~22 min.", created_at: new Date().toISOString(), sim_minutes: 2 },
  ],
  alerts: [{ id: "A-1", level: "warning", message: "Riverbank flood fringe active in the south sector — southern routes being scored with extra caution.", created_at: new Date().toISOString() }],
  sitreps: [{ created_at: new Date().toISOString(), body: "Relief ops under way: 12,310/18,410 units delivered\nWeather: 6 mm/hr rain, hazard score 0.12 (simulated-model). 3 missions active.\n• Lowest coverage: Shelter 3 — Ferry Ghat Community Hall (medicine 30/140)\n• People with ≥80% needs met: 3,080/7,390" }],
  forecast: [],
  sms_log: [
    { channel: "WhatsApp", to: "R. Das", body: "Dispatch M-8: load 580 units at Central Warehouse A → Shelter 1. ETA ~22 min, route risk 0.14.", created_at: new Date().toISOString(), sim_minutes: 12 },
    { channel: "SMS", to: "Shelter 2 — North Bank Stadium manager", body: "✅ M-6 delivered: 550 food, 400 water by Truck T-02. Thank you — stay safe.", created_at: new Date().toISOString(), sim_minutes: 30 },
  ],
  crowd_reports: [],
  weather: { rain_mm_hr: 6, rain_24h_mm: 38, wind_kmh: 18, hazard_score: 0.125, source: "simulated-model", updated_at: new Date().toISOString(), forecast_hours: [{ t: "+1h", rain_mm: 6 }, { t: "+2h", rain_mm: 5 }, { t: "+3h", rain_mm: 4 }, { t: "+4h", rain_mm: 3 }] },
  items_progress: [
    { item: "food", needed: 5350, delivered: 3780, pct: 70.7 },
    { item: "water", needed: 8100, delivered: 5320, pct: 65.7 },
    { item: "medicine", needed: 460, delivered: 270, pct: 58.7 },
    { item: "blankets", needed: 2910, delivered: 2120, pct: 72.9 },
    { item: "hygiene", needed: 1590, delivered: 820, pct: 51.6 },
  ],
  kpis: { people_served: 3080, population_total: 7390, supplies_delivered: 12310, supplies_needed: 18410, missions_delivered: 7, missions_active: 3, avg_delivery_min: 46, routes_replanned: 0, unsafe_avoided: 0 },
  meta: { llm: "mock", weather: "simulated", routing: "fallback", hitl: false, sim_speed: 6, sim_minutes: 52, routes_replanned: 0, unsafe_avoided: 0, pending_approval: null, pending_details: null },
};
