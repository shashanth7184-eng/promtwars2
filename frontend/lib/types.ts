export interface LatLng { lat: number; lng: number }

export interface Shelter extends LatLng {
  id: string; name: string; population: number;
  needs: Record<string, number>; delivered: Record<string, number>; priority: number;
}

export interface Supplier extends LatLng {
  id: string; name: string; kind: string; reliability: number;
  lead_time_min: number; online: boolean; inventory: Record<string, number>;
}

export interface Vehicle extends LatLng {
  id: string; name: string; type: string; capacity: number;
  fuel: number; status: string; driver: string;
}

export interface Route { points: LatLng[]; risk_score: number; source: string; eta_min: number }

export interface Assignment {
  score: number;
  breakdown: Record<string, number>;
  confidence: number;
  alternatives: { vehicle: string; score: number | null; reason: string }[];
}

export interface Mission {
  id: string; shelter_id: string; shelter_name: string;
  supplier_id: string; supplier_name: string;
  vehicle_id: string; vehicle_name: string; vehicle_type: string;
  items: Record<string, number>; status: string;
  route: Route; dist_along_km: number; route_length_km: number;
  created_sim_min: number; delivered_after_min: number | null;
  assignment?: Assignment;
}

export interface HazardZone { id: string; name: string; center: LatLng; radius_km: number; severity: number; source: string }
export interface Blockage { id: string; name: string; from: LatLng; to: LatLng; active: boolean; reason: string }
export interface RoadSegment { id: string; name: string; from: LatLng; to: LatLng }

export interface AgentMessage {
  id: string; from_agent: string; to_agent: string | null; type: string;
  payload: Record<string, unknown>; reasoning: string; created_at: string; sim_minutes: number;
}

export interface Alert { id: string; level: string; message: string; created_at: string }
export interface Sitrep { created_at: string; body: string }

export interface ForecastHorizon {
  horizon_h: number;
  segments: { id: string; name: string; risk: number; label: string }[];
  zones: HazardZone[];
  generated_at: string;
}

export interface SmsEntry { channel: string; to: string; body: string; created_at: string; sim_minutes: number }

export interface ApprovalDetails {
  kind: "reroute" | "large-order";
  mission_id: string;
  title: string;
  detail: string;
  confidence: number;
  alternatives?: string[];
}

export interface CrowdReport { type: string; message: string; created_at: string }

export interface State {
  incident: { id: string; title: string; type: string; status: string; center: LatLng; region_name: string; created_at: string };
  shelters: Shelter[]; suppliers: Supplier[]; vehicles: Vehicle[]; missions: Mission[];
  hazard_zones: HazardZone[]; blockages: Blockage[]; road_segments: RoadSegment[];
  messages: AgentMessage[]; alerts: Alert[]; sitreps: Sitrep[];
  forecast: ForecastHorizon[];
  sms_log: SmsEntry[];
  crowd_reports: CrowdReport[];
  weather: { rain_mm_hr: number; rain_24h_mm: number; wind_kmh: number; hazard_score: number; source: string; updated_at?: string; forecast_hours?: { t: string; rain_mm: number }[] };
  items_progress: { item: string; needed: number; delivered: number; pct: number }[];
  kpis: {
    people_served: number; population_total: number; supplies_delivered: number; supplies_needed: number;
    missions_delivered: number; missions_active: number; avg_delivery_min: number | null;
    routes_replanned: number; unsafe_avoided: number;
  };
  meta: { llm: string; weather: string; routing: string; hitl: boolean; sim_speed: number; sim_minutes: number; routes_replanned: number; unsafe_avoided: number; pending_approval: string | null; pending_details?: ApprovalDetails | null };
}
