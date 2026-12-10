import { dbList } from "../services/store.js";
import { getWeather } from "../services/weather.service.js";
import { latestAgentLogs } from "../agents/orchestrator.js";
import { isLowStock } from "../services/inventory.service.js";
import { statCard, statusBadge, sourceBadges, toneBadge, emptyState, errorPanel, loadingPanel } from "../components/cards.js";
import { drawBarChart, drawDoughnutChart } from "../components/charts.js";
import { icon } from "../components/icons.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/validation.js";

function countBy(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r) || "—";
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].map(([label, value]) => ({ label, value }));
}

export async function render(el) {
  el.innerHTML = loadingPanel("Loading command center…");
  try {
    const [incidents, inventory, vehicles, orders, missions, activity, agentMap] = await Promise.all([
      dbList("incidents"),
      dbList("inventory"),
      dbList("vehicles"),
      dbList("relief_orders"),
      dbList("missions"),
      dbList("activity_logs"),
      latestAgentLogs(),
    ]);
    const activeIncidents = incidents.filter((i) => i.status === "active");
    const topIncident = activeIncidents[0] || incidents[0];
    const weather = topIncident ? await getWeather(Number(topIncident.lat), Number(topIncident.lng)) : null;
    const availableVehicles = vehicles.filter((v) => v.status === "AVAILABLE");
    const pendingOrders = orders.filter((o) => ["PENDING", "UNDER_REVIEW"].includes(o.status));
    const criticalOrders = orders.filter((o) => o.urgency === "CRITICAL" && !["FULFILLED", "REJECTED"].includes(o.status));
    const proposedMissions = missions.filter((m) => m.status === "PROPOSED");
    const lowStock = inventory.filter(isLowStock);
    const population = incidents.reduce((s, i) => s + Number(i.population_affected || 0), 0);

    const alerts = [];
    for (const item of lowStock) alerts.push({ level: "warning", text: `Low stock: ${item.item_name} — ${fmtNum(item.quantity)} ${item.unit} (reorder level ${fmtNum(item.reorder_level)}) at ${item.warehouse_name}.` });
    for (const o of criticalOrders) alerts.push({ level: "critical", text: `CRITICAL relief order awaiting action: "${o.title}" (${o.status.replaceAll("_", " ")}).` });
    for (const i of incidents.filter((x) => x.status === "active" && Number(x.severity) >= 8)) alerts.push({ level: "critical", text: `Severity ${i.severity}/10 active incident: ${i.title} — est. ${fmtNum(i.population_affected)} people affected (estimate, unverified).` });
    if (weather?.fallback) alerts.push({ level: "warning", text: "Live weather provider unavailable — weather shown is SIMULATED fallback data." });

    const agentCards = [...agentMap.values()]
      .slice(0, 6)
      .map((l) => `
        <div class="feed-item">
          <div class="feed-text"><strong>${escapeHtml(l.agent_name)}</strong> — ${escapeHtml(l.output_summary || l.status)}
            <time>${fmtDate(l.created_at)} · ${l.duration_ms ?? "—"} ms${l.llm_used ? " · LLM used" : ""}</time></div>
          ${statusBadge(l.status)}
        </div>`)
      .join("");

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h2>Command Center</h2>
          <p class="page-sub">Every value below comes from the connected database or from clearly-labelled simulated demo records. Estimates are labelled as estimates.</p>
        </div>
        <div class="page-actions">
          ${weather ? `<span class="badge ${weather.fallback ? "badge-amber" : "badge-green"}" title="Weather provider: ${escapeHtml(weather.provider)}">${escapeHtml(weather.source)} · 🌧 ${weather.current.rain_mm_hr} mm/hr</span>` : ""}
          <a class="btn btn-primary" href="#/agents">${icon("play")} Run AI Coordination</a>
        </div>
      </div>

      <section class="stat-grid" aria-label="Summary">
        ${statCard({ label: "Active incidents", value: fmtNum(activeIncidents.length), sub: `${fmtNum(incidents.length)} total records`, iconName: "alert", tone: "orange" })}
        ${statCard({ label: "Affected population (est.)", value: fmtNum(population), sub: "operator-reported estimates", iconName: "grid", tone: "cyan" })}
        ${statCard({ label: "Vehicles available", value: `${availableVehicles.length} / ${vehicles.length}`, sub: "simulated fleet tracking", iconName: "truck", tone: "green" })}
        ${statCard({ label: "Pending relief requests", value: fmtNum(pendingOrders.length), sub: `${criticalOrders.length} critical`, iconName: "clipboard", tone: criticalOrders.length ? "red" : "amber" })}
        ${statCard({ label: "Proposed missions", value: fmtNum(proposedMissions.length), sub: "awaiting human approval", iconName: "target", tone: "amber" })}
        ${statCard({ label: "Inventory lines", value: fmtNum(inventory.length), sub: `${lowStock.length} at/below reorder`, iconName: "box", tone: lowStock.length ? "red" : "green" })}
        ${statCard({ label: "Critical alerts", value: fmtNum(alerts.filter((a) => a.level === "critical").length), sub: "need coordinator attention", iconName: "shield", tone: "red" })}
        ${statCard({ label: "Weather source", value: weather?.fallback ? "Simulated" : "Open-Meteo", sub: weather ? `${weather.source} · ${fmtDate(weather.retrieved_at)}` : "—", iconName: "alert", tone: weather?.fallback ? "amber" : "green" })}
      </section>

      <section class="grid-2">
        <div class="panel">
          <h3>Incidents by disaster type</h3>
          <p class="panel-sub">Counts of incident records currently in the system.</p>
          <div id="chart-incidents"></div>
        </div>
        <div class="panel">
          <h3>Relief orders by urgency</h3>
          <p class="panel-sub">Open and closed orders combined.</p>
          <div id="chart-orders"></div>
        </div>
      </section>

      <section class="grid-2">
        <div class="panel" aria-labelledby="alerts-h">
          <h3 id="alerts-h">Critical alerts</h3>
          <p class="panel-sub">Derived live from low stock, critical orders and severe incidents — not invented.</p>
          ${alerts.length ? `<div class="alert-list">${alerts.map((a) => `<div class="alert-item alert-${a.level}">${icon("alert")}<span>${escapeHtml(a.text)}</span></div>`).join("")}</div>` : emptyState("No active alerts", "No low-stock, critical-order or severe-incident conditions detected.")}
        </div>
        <div class="panel" aria-labelledby="agents-h">
          <h3 id="agents-h">AI agent status</h3>
          <p class="panel-sub">Latest execution of each agent (from agent logs in the database).</p>
          ${agentCards ? `<div class="feed-list">${agentCards}</div>` : `${emptyState("Agents have not run yet", "Open the AI Agent Command Center and run coordination for an incident.")}
            <p style="text-align:center"><a class="btn btn-primary" href="#/agents">Go to AI Agents</a></p>`}
        </div>
      </section>

      <section class="panel" aria-labelledby="activity-h">
        <h3 id="activity-h">Recent activity</h3>
        <p class="panel-sub">Recorded in the activity log — approvals, edits and agent runs appear here.</p>
        ${activity.length ? `<div class="feed-list">${activity.slice(0, 8).map((a) => `
          <div class="feed-item"><div class="feed-text"><strong>${escapeHtml(a.action)}</strong> — ${escapeHtml(a.details || "")}
          <time>${fmtDate(a.created_at)} · ${escapeHtml(a.actor || "")}</time></div>${toneBadge(a.entity_type || "system", "slate")}</div>`).join("")}</div>`
          : emptyState("No activity yet", "Actions you take (create, approve, run agents) will be recorded here.")}
        <p class="small muted" style="margin-top:10px">Data provenance: ${incidents[0] ? sourceBadges(incidents[0].source_label || "UNVERIFIED") : toneBadge("NO RECORDS", "slate")} — labels travel with each record.</p>
      </section>`;

    drawBarChart(el.querySelector("#chart-incidents"), countBy(incidents, (i) => i.disaster_type));
    drawDoughnutChart(el.querySelector("#chart-orders"), countBy(orders, (o) => o.urgency));
  } catch (err) {
    console.error(err);
    el.innerHTML = errorPanel(err.message);
  }
}
