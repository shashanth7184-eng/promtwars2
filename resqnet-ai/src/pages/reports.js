import { dbList, isDemoMode } from "../services/store.js";
import { drawBarChart, drawDoughnutChart, downloadCSV } from "../components/charts.js";
import { toneBadge, emptyState, errorPanel, loadingPanel } from "../components/cards.js";
import { icon } from "../components/icons.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/validation.js";
import { toastSuccess } from "../components/notifications.js";
import { normalizeNeedKey } from "../agents/supply.agent.js";

function countBy(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r) || "—";
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }));
}

function inRange(row, from, to) {
  const t = new Date(row.created_at || 0).getTime();
  if (Number.isNaN(t)) return true;
  if (from && t < new Date(from).getTime()) return false;
  if (to && t > new Date(`${to}T23:59:59`).getTime()) return false;
  return true;
}

const NEED_CATEGORY = { water: "Water", food: "Food", medicine: "Medical", blankets: "Shelter", hygiene: "Hygiene" };

export async function render(el) {
  el.innerHTML = loadingPanel("Loading reports…");
  let data = null;
  try {
    const [incidents, inventory, vehicles, orders, orderItems, missions, zones] = await Promise.all([
      dbList("incidents"),
      dbList("inventory", null),
      dbList("vehicles", null),
      dbList("relief_orders"),
      dbList("relief_order_items", null),
      dbList("missions"),
      dbList("affected_zones", null),
    ]);
    data = { incidents, inventory, vehicles, orders, orderItems, missions, zones };
  } catch (err) {
    console.error(err);
    el.innerHTML = errorPanel(err.message);
    return;
  }

  const draw = () => {
    const from = el.querySelector("#r-from")?.value || "";
    const to = el.querySelector("#r-to")?.value || "";
    const incidents = data.incidents.filter((r) => inRange(r, from, to));
    const orders = data.orders.filter((r) => inRange(r, from, to));
    const missions = data.missions.filter((r) => inRange(r, from, to));

    const demandByCategory = new Map();
    const add = (key, qty) => {
      const cat = NEED_CATEGORY[key];
      if (cat && qty > 0) demandByCategory.set(cat, (demandByCategory.get(cat) || 0) + Number(qty));
    };
    for (const z of data.zones) for (const [k, v] of Object.entries(z.needs || {})) add(normalizeNeedKey(k), v);
    for (const o of data.orders.filter((x) => !["FULFILLED", "REJECTED"].includes(x.status))) {
      for (const i of data.orderItems.filter((x) => x.order_id === o.id)) {
        add(normalizeNeedKey(i.item_name), Math.max(0, Number(i.quantity_needed) - Number(i.quantity_fulfilled || 0)));
      }
    }
    const availableByCategory = new Map();
    for (const r of data.inventory) availableByCategory.set(r.category, (availableByCategory.get(r.category) || 0) + Number(r.quantity || 0));
    const shortageRows = [...demandByCategory.entries()].map(([cat, demand]) => ({
      category: cat,
      demand,
      available: availableByCategory.get(cat) || 0,
      shortage: Math.max(0, demand - (availableByCategory.get(cat) || 0)),
    }));

    const utilization = [...availableByCategory.entries()].map(([cat, qty]) => ({ label: cat, value: qty }));
    const availableVehicles = data.vehicles.filter((v) => v.status === "AVAILABLE").length;

    el.querySelector("#report-results").innerHTML = `
      <section class="grid-2">
        <div class="panel"><h3>Incidents by type</h3><p class="panel-sub">${incidents.length} incident record(s) in range.</p><div id="rep-incidents"></div></div>
        <div class="panel"><h3>Relief requests by priority</h3><p class="panel-sub">${orders.length} order(s) in range.</p><div id="rep-orders"></div></div>
      </section>
      <section class="grid-2">
        <div class="panel"><h3>Mission statuses</h3><p class="panel-sub">${missions.length} mission(s) in range.</p><div id="rep-missions"></div></div>
        <div class="panel"><h3>Inventory utilisation (stock by category)</h3><p class="panel-sub">Units currently available per category.</p><div id="rep-inventory"></div></div>
      </section>
      <section class="grid-2">
        <div class="panel">
          <h3>Vehicle availability</h3>
          <p class="panel-sub">${availableVehicles} of ${data.vehicles.length} vehicles AVAILABLE (simulated tracking in this build).</p>
          <div id="rep-vehicles"></div>
        </div>
        <div class="panel">
          <h3>Supply shortages</h3>
          <p class="panel-sub">Shortage = max(0, demand − available) per category.</p>
          ${shortageRows.length ? `<table class="mini-table"><thead><tr><th>Category</th><th>Demand</th><th>Available</th><th>Shortage</th></tr></thead>
            <tbody>${shortageRows.map((r) => `<tr><td>${escapeHtml(r.category)}</td><td>${fmtNum(r.demand)}</td><td>${fmtNum(r.available)}</td><td>${r.shortage > 0 ? toneBadge(`${fmtNum(r.shortage)} short`, "red") : toneBadge("Covered", "green")}</td></tr>`).join("")}</tbody></table>`
            : emptyState("No demand recorded", "No zone needs or open orders to measure against stock.")}
        </div>
      </section>
      <section class="panel">
        <h3>Downloads</h3>
        <p class="panel-sub">CSV files generated in your browser from the records currently loaded (date filter applies to incidents, orders and missions).</p>
        <div class="report-actions">
          <button type="button" class="btn btn-secondary" data-csv="incidents">${icon("download")} Incidents CSV</button>
          <button type="button" class="btn btn-secondary" data-csv="orders">${icon("download")} Relief orders CSV</button>
          <button type="button" class="btn btn-secondary" data-csv="missions">${icon("download")} Missions CSV</button>
          <button type="button" class="btn btn-secondary" data-csv="inventory">${icon("download")} Inventory CSV</button>
          <button type="button" class="btn btn-secondary" data-csv="shortages">${icon("download")} Shortages CSV</button>
        </div>
        <p class="small muted" style="margin-top:10px">Generated ${fmtDate(new Date().toISOString())} · ${isDemoMode() ? "SIMULATED DATA (demo mode)" : "Connected database records"} · estimates are labelled in the source pages.</p>
      </section>`;

    drawBarChart(el.querySelector("#rep-incidents"), countBy(incidents, (i) => i.disaster_type));
    drawDoughnutChart(el.querySelector("#rep-orders"), countBy(orders, (o) => o.urgency));
    drawBarChart(el.querySelector("#rep-missions"), countBy(missions, (m) => m.status.replaceAll("_", " ")));
    drawDoughnutChart(el.querySelector("#rep-inventory"), utilization, { unit: "units" });
    drawBarChart(el.querySelector("#rep-vehicles"), countBy(data.vehicles, (v) => v.status.replaceAll("_", " ")));

    el.querySelectorAll("[data-csv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.csv;
        if (kind === "incidents") {
          downloadCSV("resqnet-incidents.csv", ["id", "title", "disaster_type", "location_name", "severity", "population_affected", "status", "source_label", "created_at"],
            incidents.map((i) => ({ ...i })));
        } else if (kind === "orders") {
          downloadCSV("resqnet-relief-orders.csv", ["id", "title", "incident_id", "zone_id", "urgency", "status", "requested_by", "created_at"], orders.map((o) => ({ ...o })));
        } else if (kind === "missions") {
          downloadCSV("resqnet-missions.csv", ["id", "title", "incident_id", "status", "priority", "vehicle_id", "destination_name", "estimated_duration_min", "data_labels", "created_at"], missions.map((m) => ({ ...m })));
        } else if (kind === "inventory") {
          downloadCSV("resqnet-inventory.csv", ["id", "item_name", "category", "quantity", "unit", "reorder_level", "warehouse_name"], data.inventory.map((r) => ({ ...r })));
        } else if (kind === "shortages") {
          downloadCSV("resqnet-shortages.csv", ["category", "demand", "available", "shortage"], shortageRows);
        }
        toastSuccess(`CSV downloaded: ${kind}.`);
      });
    });
  };

  el.innerHTML = `
    <div class="page-head">
      <div><h2>Reports &amp; Analytics</h2>
      <p class="page-sub">Computed from current records only — nothing here is invented operational output. Zero-record states say so explicitly.</p></div>
      <div class="page-actions">${toneBadge(isDemoMode() ? "SIMULATED DATA (demo mode)" : "CONNECTED RECORDS", isDemoMode() ? "amber" : "green")}</div>
    </div>
    <div class="panel">
      <div class="filter-row">
        <label class="form-field"><span>From date</span><input class="input" type="date" id="r-from"></label>
        <label class="form-field"><span>To date</span><input class="input" type="date" id="r-to"></label>
        <button type="button" class="btn btn-primary" id="r-apply">Apply filter</button>
        <button type="button" class="btn btn-secondary" id="r-clear">Clear</button>
      </div>
      <p class="small muted" style="margin-top:8px">Date filter applies to incidents, relief orders and missions (by created date). Inventory, vehicles and shortages always reflect current stock.</p>
    </div>
    <div id="report-results"></div>`;

  el.querySelector("#r-apply").addEventListener("click", draw);
  el.querySelector("#r-clear").addEventListener("click", () => {
    el.querySelector("#r-from").value = "";
    el.querySelector("#r-to").value = "";
    draw();
  });
  draw();
}
