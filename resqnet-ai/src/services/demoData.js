const C = { lat: 26.1445, lng: 91.7362 };
const p = (dlat, dlng) => ({ lat: +(C.lat + dlat).toFixed(6), lng: +(C.lng + dlng).toFixed(6) });
const now = () => new Date().toISOString();
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();

export function seedDemoDb() {
  const incidents = [
    {
      id: "inc-1", title: "Brahmaputra Flood — River Belt Sector", disaster_type: "Flood",
      location_name: "Brahmaputra River Belt — Guwahati Sector", ...p(0, 0),
      severity: 8, population_affected: 7390,
      description: "River breached embankment near southern bank. Six relief shelters opened; roads near causeway waterlogged. (Simulated scenario data.)",
      status: "active", source_label: "SIMULATED DATA", created_by: "demo-coordinator", created_at: hoursAgo(26), updated_at: hoursAgo(2),
    },
    {
      id: "inc-2", title: "Cyclone Wind Damage — Eastern Blocks", disaster_type: "Cyclone",
      location_name: "Eastern Blocks", ...p(0.055, 0.12),
      severity: 6, population_affected: 3200,
      description: "Cyclonic winds damaged roofs and power lines across eastern blocks. (Simulated scenario data.)",
      status: "active", source_label: "SIMULATED DATA", created_by: "demo-coordinator", created_at: hoursAgo(50), updated_at: hoursAgo(9),
    },
    {
      id: "inc-3", title: "Urban Waterlogging — City Centre", disaster_type: "Flood",
      location_name: "City Centre Market District", ...p(-0.02, -0.04),
      severity: 5, population_affected: 1800,
      description: "Intense rainfall flooded low-lying market streets. Water receding. (Simulated scenario data.)",
      status: "contained", source_label: "SIMULATED DATA", created_by: "demo-coordinator", created_at: hoursAgo(90), updated_at: hoursAgo(30),
    },
  ];

  const affected_zones = [
    { id: "zone-1", incident_id: "inc-1", name: "Shelter 3 — Ferry Ghat Community Hall", ...p(-0.006, 0.022), population: 780, needs: { medicine: 140, water: 900, food: 600 }, priority: "CRITICAL", created_at: hoursAgo(25) },
    { id: "zone-2", incident_id: "inc-1", name: "Shelter 1 — Riverside School", ...p(-0.018, -0.03), population: 1250, needs: { water: 1400, food: 900, blankets: 500 }, priority: "HIGH", created_at: hoursAgo(25) },
    { id: "zone-3", incident_id: "inc-1", name: "Shelter 6 — Market Yard Relief Camp", ...p(-0.024, 0.038), population: 1640, needs: { water: 1800, food: 1200, hygiene: 330 }, priority: "HIGH", created_at: hoursAgo(24) },
    { id: "zone-4", incident_id: "inc-1", name: "Shelter 2 — North Bank Stadium", ...p(0.028, -0.012), population: 2100, needs: { water: 2200, food: 1500 }, priority: "MEDIUM", created_at: hoursAgo(24) },
    { id: "zone-5", incident_id: "inc-2", name: "East Block Relief Camp", ...p(0.05, 0.115), population: 1400, needs: { blankets: 700, food: 1000, water: 1200 }, priority: "HIGH", created_at: hoursAgo(49) },
    { id: "zone-6", incident_id: "inc-3", name: "Market District Collection Point", ...p(-0.022, -0.038), population: 640, needs: { hygiene: 300, water: 600 }, priority: "MEDIUM", created_at: hoursAgo(89) },
  ];

  const WH_A = { warehouse_name: "Central Warehouse A", warehouse_lat: p(0.032, -0.045).lat, warehouse_lng: p(0.032, -0.045).lng };
  const WH_B = { warehouse_name: "North Depot", warehouse_lat: p(0.055, 0.01).lat, warehouse_lng: p(0.055, 0.01).lng };
  const WH_C = { warehouse_name: "District Hospital Store", warehouse_lat: p(0.038, 0.042).lat, warehouse_lng: p(0.038, 0.042).lng };

  const inventory = [
    { id: "inv-1", item_name: "Drinking Water", category: "Water", quantity: 5600, unit: "litres", reorder_level: 1500, ...WH_A, updated_at: hoursAgo(3), created_at: hoursAgo(200) },
    { id: "inv-2", item_name: "Food Packets", category: "Food", quantity: 4200, unit: "packets", reorder_level: 1200, ...WH_A, updated_at: hoursAgo(3), created_at: hoursAgo(200) },
    { id: "inv-3", item_name: "Blankets", category: "Shelter", quantity: 2100, unit: "pcs", reorder_level: 800, ...WH_A, updated_at: hoursAgo(5), created_at: hoursAgo(200) },
    { id: "inv-4", item_name: "Hygiene Kits", category: "Hygiene", quantity: 640, unit: "kits", reorder_level: 900, ...WH_A, updated_at: hoursAgo(5), created_at: hoursAgo(200) },
    { id: "inv-5", item_name: "Water (North Depot)", category: "Water", quantity: 3800, unit: "litres", reorder_level: 1000, ...WH_B, updated_at: hoursAgo(8), created_at: hoursAgo(200) },
    { id: "inv-6", item_name: "Food Packets (North)", category: "Food", quantity: 900, unit: "packets", reorder_level: 1000, ...WH_B, updated_at: hoursAgo(8), created_at: hoursAgo(200) },
    { id: "inv-7", item_name: "Medical Kits", category: "Medical", quantity: 640, unit: "kits", reorder_level: 250, ...WH_C, updated_at: hoursAgo(1), created_at: hoursAgo(200) },
    { id: "inv-8", item_name: "First-Aid Supplies", category: "Medical", quantity: 180, unit: "kits", reorder_level: 300, ...WH_C, updated_at: hoursAgo(1), created_at: hoursAgo(200) },
    { id: "inv-9", item_name: "Fuel (Diesel)", category: "Fuel", quantity: 1500, unit: "litres", reorder_level: 400, ...WH_B, updated_at: hoursAgo(8), created_at: hoursAgo(200) },
  ];

  const vehicles = [
    { id: "veh-1", code: "TRK-01", name: "Truck T-01", type: "truck", capacity: 550, fuel_percent: 72, status: "AVAILABLE", driver_name: "R. Das", ...WH_A, updated_at: hoursAgo(2), created_at: hoursAgo(200) },
    { id: "veh-2", code: "TRK-02", name: "Truck T-02", type: "truck", capacity: 550, fuel_percent: 68, status: "AVAILABLE", driver_name: "M. Ali", ...WH_B, updated_at: hoursAgo(2), created_at: hoursAgo(200) },
    { id: "veh-3", code: "VAN-01", name: "Van V-01", type: "van", capacity: 220, fuel_percent: 84, status: "ASSIGNED", driver_name: "K. Priya", ...p(0.02, 0.03), updated_at: hoursAgo(1), created_at: hoursAgo(200) },
    { id: "veh-4", code: "VAN-02", name: "Van V-02", type: "van", capacity: 220, fuel_percent: 77, status: "AVAILABLE", driver_name: "J. Murmu", ...WH_C, updated_at: hoursAgo(2), created_at: hoursAgo(200) },
    { id: "veh-5", code: "BOAT-01", name: "Boat B-01", type: "boat", capacity: 320, fuel_percent: 91, status: "AVAILABLE", driver_name: "Rescue Crew 4", ...p(-0.034, 0.016), updated_at: hoursAgo(4), created_at: hoursAgo(200) },
    { id: "veh-6", code: "TRK-03", name: "Truck T-03", type: "truck", capacity: 500, fuel_percent: 40, status: "MAINTENANCE", driver_name: "S. Boro", ...p(-0.015, 0.01), updated_at: hoursAgo(30), created_at: hoursAgo(200) },
  ];

  const vehicle_locations = vehicles.map((v, i) => ({
    id: `vloc-${i + 1}`, vehicle_id: v.id, lat: v.lat, lng: v.lng, recorded_at: hoursAgo(1),
  }));

  const relief_orders = [
    { id: "ord-1", incident_id: "inc-1", zone_id: "zone-1", requested_by: "Ferry Ghat shelter manager", title: "Urgent medicine + water for Shelter 3", urgency: "CRITICAL", status: "PENDING", description: "Medicine stock exhausted; drinking water below reserve.", created_at: hoursAgo(4), updated_at: hoursAgo(4) },
    { id: "ord-2", incident_id: "inc-1", zone_id: "zone-2", requested_by: "Riverside School warden", title: "Water and blankets — Shelter 1", urgency: "HIGH", status: "UNDER_REVIEW", description: "Families sleeping on floors; blankets requested.", created_at: hoursAgo(9), updated_at: hoursAgo(2) },
    { id: "ord-3", incident_id: "inc-1", zone_id: "zone-3", requested_by: "Market Yard camp coordinator", title: "Food packets replenishment", urgency: "HIGH", status: "APPROVED", description: "Evening meal stock for 1,640 people.", created_at: hoursAgo(14), updated_at: hoursAgo(6) },
    { id: "ord-4", incident_id: "inc-2", zone_id: "zone-5", requested_by: "East Block sarpanch", title: "Blankets + food for cyclone camp", urgency: "MEDIUM", status: "PREPARING", description: "Roof damage; families moved to camp.", created_at: hoursAgo(20), updated_at: hoursAgo(7) },
    { id: "ord-5", incident_id: "inc-1", zone_id: "zone-4", requested_by: "Stadium manager", title: "Hygiene kits for North Bank shelter", urgency: "LOW", status: "PENDING", description: "Routine hygiene replenishment.", created_at: hoursAgo(2), updated_at: hoursAgo(2) },
  ];

  const relief_order_items = [
    { id: "oi-1", order_id: "ord-1", item_name: "Medicine", quantity_needed: 140, quantity_fulfilled: 0 },
    { id: "oi-2", order_id: "ord-1", item_name: "Water", quantity_needed: 900, quantity_fulfilled: 0 },
    { id: "oi-3", order_id: "ord-2", item_name: "Water", quantity_needed: 1400, quantity_fulfilled: 200 },
    { id: "oi-4", order_id: "ord-2", item_name: "Blankets", quantity_needed: 500, quantity_fulfilled: 0 },
    { id: "oi-5", order_id: "ord-3", item_name: "Food", quantity_needed: 1200, quantity_fulfilled: 0 },
    { id: "oi-6", order_id: "ord-4", item_name: "Blankets", quantity_needed: 700, quantity_fulfilled: 300 },
    { id: "oi-7", order_id: "ord-4", item_name: "Food", quantity_needed: 1000, quantity_fulfilled: 400 },
    { id: "oi-8", order_id: "ord-5", item_name: "Hygiene", quantity_needed: 330, quantity_fulfilled: 0 },
  ];

  const route_assessments = [
    {
      id: "rte-1", mission_id: null, incident_id: "inc-1",
      from_name: "Central Warehouse A", to_name: "Shelter 3 — Ferry Ghat Community Hall (zone-1)",
      distance_km: 9.4, estimated_duration_min: 24, label: "CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION",
      risk_notes: "Simulated estimate only. Causeway reported waterlogged in scenario data — verify before travel. Not a guarantee of safety.",
      source: "SIMULATED DATA (demo seed)", created_at: hoursAgo(20),
    },
    {
      id: "rte-2", mission_id: null, incident_id: "inc-1",
      from_name: "District Hospital Store", to_name: "Shelter 3 — Ferry Ghat Community Hall (zone-1)",
      distance_km: 4.8, estimated_duration_min: 14, label: "CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION",
      risk_notes: "Simulated estimate only. No verified live traffic data connected.",
      source: "SIMULATED DATA (demo seed)", created_at: hoursAgo(20),
    },
  ];

  return {
    version: 1,
    incidents, affected_zones, inventory, vehicles, vehicle_locations,
    relief_orders, relief_order_items, missions: [], mission_items: [],
    agent_logs: [], route_assessments, mission_approvals: [],
    activity_logs: [
      { id: "act-1", actor: "demo-coordinator", action: "Demo workspace seeded", entity_type: "system", entity_id: "inc-1", details: "Simulated demo data loaded (labelled SIMULATED DATA).", created_at: hoursAgo(26) },
    ],
    profiles: [],
  };
}
