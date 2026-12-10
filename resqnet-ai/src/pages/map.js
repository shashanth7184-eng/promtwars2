import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { dbList, isDemoMode } from "../services/store.js";
import { getWeather } from "../services/weather.service.js";
import { sourceBadges, toneBadge, errorPanel, loadingPanel } from "../components/cards.js";
import { DATA_LABELS } from "../utils/constants.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/validation.js";

let currentMap = null;

export function unmount() {
  if (currentMap) {
    currentMap.remove();
    currentMap = null;
  }
}

function pin(cls, letter) {
  return L.divIcon({
    className: "map-pin-wrap",
    html: `<div class="map-pin pin-${cls}"><span>${letter}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 28],
    popupAnchor: [0, -26],
  });
}

const VEHICLE_LETTER = { truck: "T", van: "V", "4x4": "X", boat: "B", ambulance: "+" };

export async function render(el) {
  unmount();
  el.innerHTML = loadingPanel("Loading operations map…");
  try {
    const [incidents, zones, inventory, vehicles, missions, missionItems] = await Promise.all([
      dbList("incidents"),
      dbList("affected_zones", null),
      dbList("inventory", null),
      dbList("vehicles", null),
      dbList("missions"),
      dbList("mission_items", null),
    ]);
    const firstIncident = incidents.find((i) => i.status === "active") || incidents[0];
    const weather = firstIncident ? await getWeather(Number(firstIncident.lat), Number(firstIncident.lng)) : null;

    const warehouses = new Map();
    for (const r of inventory) {
      if (r.warehouse_lat == null || r.warehouse_lng == null) continue;
      if (!warehouses.has(r.warehouse_name)) {
        warehouses.set(r.warehouse_name, { name: r.warehouse_name, lat: Number(r.warehouse_lat), lng: Number(r.warehouse_lng), items: [] });
      }
      warehouses.get(r.warehouse_name).items.push(r);
    }
    const inventoryById = new Map(inventory.map((r) => [r.id, r]));

    el.innerHTML = `
      <div class="page-head">
        <div><h2>Live Operations Map</h2>
        <p class="page-sub">Leaflet + OpenStreetMap. ${isDemoMode() ? "Markers use <strong>SIMULATED DATA</strong> coordinates (demo mode)." : "Markers come from database records; vehicle positions are simulated unless a GPS feed is connected."} Routes are candidate straight-line estimates — never verified as safe.</p></div>
        <div class="page-actions">
          ${weather ? toneBadge(`${weather.source} · rain ${weather.current.rain_mm_hr} mm/hr`, weather.fallback ? "amber" : "green") : ""}
          <span class="badge badge-slate">Updated ${fmtDate(new Date().toISOString())}</span>
        </div>
      </div>
      <div class="panel map-shell">
        <div id="ops-map" class="ops-map" role="application" aria-label="Operations map with incident, shelter, warehouse, vehicle and mission markers"></div>
        <div class="filter-row" role="group" aria-label="Map layers">
          <label class="check-inline"><input type="checkbox" data-layer="incidents" checked> Incidents</label>
          <label class="check-inline"><input type="checkbox" data-layer="zones" checked> Relief centres / zones</label>
          <label class="check-inline"><input type="checkbox" data-layer="warehouses" checked> Warehouses</label>
          <label class="check-inline"><input type="checkbox" data-layer="vehicles" checked> Vehicles (simulated)</label>
          <label class="check-inline"><input type="checkbox" data-layer="routes" checked> Candidate routes</label>
        </div>
        <ul class="map-legend" aria-label="Map legend">
          <li><span class="swatch" style="background:#ea580c"></span>Incident</li>
          <li><span class="swatch" style="background:#059669"></span>Relief centre / affected zone</li>
          <li><span class="swatch" style="background:#2563eb"></span>Supply warehouse</li>
          <li><span class="swatch" style="background:#0891b2"></span>Vehicle (simulated position)</li>
          <li><span class="swatch" style="background:#7c3aed"></span>Proposed mission destination · dashed line = CANDIDATE ROUTE (unverified)</li>
        </ul>
        <p class="small muted">Source: ${isDemoMode() ? DATA_LABELS.SIMULATED : "Supabase records"} · Vehicle coordinates are simulated in this build — see README "Known limitations". A dashed line is a straight-line candidate, NOT a verified safe road route.</p>
        <div id="map-notes" class="stack"></div>
      </div>`;

    const mapEl = el.querySelector("#ops-map");
    const map = L.map(mapEl, { worldCopyJump: true }).setView([26.1445, 91.7362], 11);
    currentMap = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);

    const layers = {
      incidents: L.layerGroup().addTo(map),
      zones: L.layerGroup().addTo(map),
      warehouses: L.layerGroup().addTo(map),
      vehicles: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
    };
    const bounds = [];
    const addPoint = (layer, lat, lng, popup, icon) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      L.marker([lat, lng], { icon }).bindPopup(popup).addTo(layer);
      bounds.push([lat, lng]);
    };

    for (const inc of incidents) {
      addPoint(layers.incidents, Number(inc.lat), Number(inc.lng), `
        <div class="map-pop"><strong>${escapeHtml(inc.title)}</strong>
        ${escapeHtml(inc.disaster_type)} · severity ${inc.severity}/10<br>
        Est. affected: ${fmtNum(inc.population_affected)} (unverified estimate)<br>
        ${sourceBadges(inc.source_label || "UNVERIFIED")}</div>`, pin("incident", "!"));
    }
    for (const z of zones) {
      addPoint(layers.zones, Number(z.lat), Number(z.lng), `
        <div class="map-pop"><strong>${escapeHtml(z.name)}</strong>
        Population: ${fmtNum(z.population)} · Priority: ${escapeHtml(z.priority)}<br>
        Needs: ${escapeHtml(Object.entries(z.needs || {}).map(([k, v]) => `${k}: ${v}`).join(", ") || "—")}<br>
        ${toneBadge(DATA_LABELS.SIMULATED, "amber")}</div>`, pin("zone", "♥"));
    }
    for (const w of warehouses.values()) {
      const stock = w.items.map((i) => `${escapeHtml(i.item_name)}: ${fmtNum(i.quantity)} ${escapeHtml(i.unit)}`).join("<br>");
      addPoint(layers.warehouses, w.lat, w.lng, `
        <div class="map-pop"><strong>${escapeHtml(w.name)}</strong>${stock}<br>${toneBadge(DATA_LABELS.SIMULATED, "amber")}</div>`, pin("warehouse", "W"));
    }
    const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    for (const v of vehicles) {
      addPoint(layers.vehicles, Number(v.lat), Number(v.lng), `
        <div class="map-pop"><strong>${escapeHtml(v.code)} — ${escapeHtml(v.name)}</strong>
        ${escapeHtml(v.type)} · capacity ${fmtNum(v.capacity)} · fuel ${v.fuel_percent}%<br>
        Status: ${escapeHtml(v.status)} · Driver: ${escapeHtml(v.driver_name || "—")}<br>
        ${toneBadge("SIMULATED POSITION", "amber")}</div>`, pin("vehicle", VEHICLE_LETTER[v.type] || "V"));
    }

    const notes = [];
    for (const m of missions.filter((x) => ["PROPOSED", "APPROVED"].includes(x.status))) {
      if (m.lat == null || m.lng == null) {
        notes.push(`Mission "${escapeHtml(m.title)}" has no destination coordinates, so no route can be drawn.`);
        continue;
      }
      addPoint(layers.routes, Number(m.lat), Number(m.lng), `
        <div class="map-pop"><strong>${escapeHtml(m.title)}</strong>
        Status: ${escapeHtml(m.status)} · Priority: ${escapeHtml(m.priority)}<br>
        Vehicle: ${escapeHtml(vehicleById.get(m.vehicle_id)?.code || "—")}<br>
        ${escapeHtml(m.route_summary || "")}<br>${sourceBadges(m.data_labels || "UNVERIFIED")}</div>`, pin("mission", "M"));

      const firstItem = missionItems.find((i) => i.mission_id === m.id);
      const stockRow = firstItem?.inventory_id ? inventoryById.get(firstItem.inventory_id) : null;
      if (stockRow && stockRow.warehouse_lat != null) {
        L.polyline(
          [[Number(stockRow.warehouse_lat), Number(stockRow.warehouse_lng)], [Number(m.lat), Number(m.lng)]],
          { color: "#a78bfa", weight: 3, dashArray: "8 7", opacity: 0.9 },
        ).bindPopup(`<div class="map-pop"><strong>CANDIDATE ROUTE — UNVERIFIED</strong>Straight-line estimate only. Road safety is NOT verified. Verify conditions before travel.</div>`).addTo(layers.routes);
      } else {
        notes.push(`Mission "${escapeHtml(m.title)}": origin warehouse has no mapped coordinates, so only the destination is shown.`);
      }
    }

    if (bounds.length) map.fitBounds(bounds, { padding: [36, 36] });
    el.querySelector("#map-notes").innerHTML = notes.map((n) => `<p class="alert-item alert-warning">${n}</p>`).join("");

    el.querySelectorAll("[data-layer]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const layer = layers[cb.dataset.layer];
        if (cb.checked) layer.addTo(map);
        else map.removeLayer(layer);
      });
    });
  } catch (err) {
    console.error(err);
    el.innerHTML = errorPanel(err.message);
  }
}
