export const DISASTER_TYPES = ["Flood", "Cyclone", "Earthquake", "Wildfire", "Heatwave", "Other"];

export const INCIDENT_STATUSES = ["active", "contained", "closed"];

export const PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
export const PRIORITY_WEIGHT = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

export const INVENTORY_CATEGORIES = ["Water", "Food", "Medical", "Shelter", "Hygiene", "Fuel"];

export const VEHICLE_TYPES = ["truck", "van", "4x4", "boat", "ambulance"];
export const VEHICLE_STATUSES = ["AVAILABLE", "ASSIGNED", "IN_TRANSIT", "MAINTENANCE"];
export const VEHICLE_SPEED_KMH = { truck: 40, van: 45, "4x4": 50, boat: 18, ambulance: 55 };

export const ORDER_STATUSES = ["PENDING", "UNDER_REVIEW", "APPROVED", "PREPARING", "FULFILLED", "REJECTED"];
export const ORDER_URGENCIES = PRIORITIES;

export const MISSION_STATUSES = ["PROPOSED", "APPROVED", "REJECTED", "IN_TRANSIT_SIMULATED", "COMPLETED_SIMULATED"];

export const DATA_LABELS = {
  LIVE: "LIVE DATA",
  SIMULATED: "SIMULATED DATA",
  AI: "AI GENERATED",
  VERIFIED: "VERIFIED",
  UNVERIFIED: "UNVERIFIED",
};

export const ROUTE_LABELS = {
  CANDIDATE: "CANDIDATE ROUTE",
  DISRUPTION: "REPORTED DISRUPTION",
  UNVERIFIED: "UNVERIFIED ROAD CONDITION",
};

export const AGENT_NAMES = {
  disaster: "Disaster Intelligence Agent",
  supply: "Supply & Inventory Agent",
  fleet: "Fleet Coordination Agent",
  route: "Route Intelligence Agent",
  relief: "Relief Order Agent",
  coordinator: "Central Mission Coordinator",
};

export const DEFAULT_CENTER = { lat: 26.1445, lng: 91.7362 };
