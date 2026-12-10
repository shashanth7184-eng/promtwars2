import { dbList } from "../services/store.js";
import { createIncident, updateIncident, deleteIncident } from "../services/incident.service.js";
import { canWrite, getSession } from "../services/auth.service.js";
import { renderDataTable } from "../components/tables.js";
import { openModal, confirmDialog, field, input, select } from "../components/modals.js";
import { statusBadge, sourceBadges, emptyState, errorPanel, loadingPanel } from "../components/cards.js";
import { DISASTER_TYPES, INCIDENT_STATUSES } from "../utils/constants.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml, latLngErrors, required } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";

let aborter = null;

function incidentForm(row = {}) {
  return `
    <div class="form-grid">
      <div class="field-span-2">${field("Incident title", input("title", { value: row.title || "", required: true, placeholder: "e.g. Brahmaputra Flood — River Belt Sector" }))}</div>
      ${field("Disaster type", select("disaster_type", DISASTER_TYPES, row.disaster_type || "Flood"))}
      ${field("Status", select("status", INCIDENT_STATUSES, row.status || "active"))}
      <div class="field-span-2">${field("Location name", input("location_name", { value: row.location_name || "", required: true, placeholder: "City / sector name" }))}</div>
      ${field("Latitude (-90..90)", input("lat", { value: row.lat ?? "", type: "number", step: "0.0001", required: true }))}
      ${field("Longitude (-180..180)", input("lng", { value: row.lng ?? "", type: "number", step: "0.0001", required: true }))}
      ${field("Severity (1-10)", input("severity", { value: row.severity ?? 5, type: "number", min: 1, max: 10, required: true }))}
      ${field("Population affected (estimate)", input("population_affected", { value: row.population_affected ?? 0, type: "number", min: 0, required: true }))}
      <div class="field-span-2">${field("Description", `<textarea class="input" name="description" placeholder="What happened? Estimates must be labelled as estimates.">${escapeHtml(row.description || "")}</textarea>`)}</div>
    </div>
    <p class="small muted">New records are labelled UNVERIFIED by default. Severity and population are operator estimates — the Disaster Agent treats them as such.</p>`;
}

function validate(data) {
  const errors = [];
  const r = required(data.title, "Title");
  if (r) errors.push(r);
  errors.push(...latLngErrors(data.lat, data.lng));
  const sev = Number(data.severity);
  if (!Number.isInteger(sev) || sev < 1 || sev > 10) errors.push("Severity must be a whole number between 1 and 10.");
  const pop = Number(data.population_affected);
  if (!Number.isFinite(pop) || pop < 0) errors.push("Population affected must be 0 or more.");
  if (errors.length) throw new Error(errors.join(" "));
  return {
    title: String(data.title).trim(),
    disaster_type: data.disaster_type,
    status: data.status,
    location_name: String(data.location_name || "").trim(),
    lat: Number(data.lat), lng: Number(data.lng),
    severity: sev, population_affected: Math.round(pop),
    description: String(data.description || "").trim(),
  };
}

export async function render(el, ctx) {
  aborter?.abort();
  aborter = new AbortController();
  const signal = aborter.signal;
  el.innerHTML = loadingPanel("Loading incidents…");
  const session = getSession();
  const writable = canWrite(session);
  let incidents = [];
  let zones = [];

  const load = async () => {
    incidents = await dbList("incidents");
    zones = await dbList("affected_zones", null);
  };

  const draw = () => {
    const statusF = el.querySelector("#f-status")?.value || "all";
    const typeF = el.querySelector("#f-type")?.value || "all";
    const rows = incidents.filter((i) =>
      (statusF === "all" || i.status === statusF) && (typeF === "all" || i.disaster_type === typeF));
    renderDataTable(el.querySelector("#table-host"), {
      columns: [
        { key: "title", label: "Incident", render: (r) => `<strong>${escapeHtml(r.title)}</strong><br><span class="small muted">${escapeHtml(r.location_name || "")}</span>` },
        { key: "disaster_type", label: "Type" },
        { key: "severity", label: "Severity", render: (r) => statusBadge(Number(r.severity) >= 8 ? "CRITICAL" : Number(r.severity) >= 6 ? "HIGH" : "MEDIUM") + ` ${r.severity}/10` },
        { key: "population_affected", label: "Population (est.)", render: (r) => fmtNum(r.population_affected) },
        { key: "status", label: "Status", render: (r) => statusBadge(r.status) },
        { key: "source_label", label: "Provenance", render: (r) => sourceBadges(r.source_label || "UNVERIFIED") },
        {
          key: "actions", label: "Actions", sortable: false,
          render: (r) => `<div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-row-action="view" data-row-id="${r.id}">View</button>
            ${writable ? `<button type="button" class="btn btn-secondary btn-sm" data-row-action="edit" data-row-id="${r.id}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-row-action="delete" data-row-id="${r.id}">Delete</button>` : ""}
          </div>`,
          searchValue: (r) => `${r.title} ${r.location_name} ${r.disaster_type}`,
        },
      ],
      rows,
      searchPlaceholder: "Search incidents…",
      emptyTitle: "No incidents found",
      emptyMessage: "Create an incident or clear the filters.",
    });
  };

  const refresh = async () => {
    await load();
    draw();
  };

  try {
    await load();
    el.innerHTML = `
      <div class="page-head">
        <div><h2>Disaster Management</h2>
        <p class="page-sub">Create and maintain incidents. Population and severity are estimates — downstream agents label them as such.</p></div>
        <div class="page-actions">${writable ? `<button type="button" class="btn btn-primary" id="btn-new">+ New incident</button>` : `<span class="badge badge-amber">Viewer role — read only</span>`}</div>
      </div>
      <div class="panel">
        <div class="filter-row" style="margin-bottom:14px">
          <label class="form-field"><span>Status</span><select class="input" id="f-status"><option value="all">All statuses</option>${INCIDENT_STATUSES.map((s) => `<option>${s}</option>`).join("")}</select></label>
          <label class="form-field"><span>Disaster type</span><select class="input" id="f-type"><option value="all">All types</option>${DISASTER_TYPES.map((s) => `<option>${s}</option>`).join("")}</select></label>
        </div>
        <div id="table-host"></div>
      </div>`;
    el.querySelector("#f-status").addEventListener("change", draw);
    el.querySelector("#f-type").addEventListener("change", draw);

    el.querySelector("#btn-new")?.addEventListener("click", () => {
      openModal({
        title: "Create incident",
        bodyHTML: incidentForm(),
        submitLabel: "Create incident",
        onSubmit: async (data) => {
          const row = await createIncident({ ...validate(data), source_label: "UNVERIFIED" }, session.user.email);
          toastSuccess(`Incident created: ${row.title}`);
          await refresh();
        },
      });
    });

    document.addEventListener("resqnet:row-action", async (e) => {
      if (!el.isConnected) return;
      const { action, id } = e.detail;
      const row = incidents.find((i) => i.id === id);
      if (!row) return;
      try {
        if (action === "view") {
          const rzones = zones.filter((z) => z.incident_id === id);
          openModal({
            title: row.title, size: "modal-wide",
            bodyHTML: `
              <dl class="detail-grid">
                <dt>Type</dt><dd>${escapeHtml(row.disaster_type)}</dd>
                <dt>Location</dt><dd>${escapeHtml(row.location_name)} (${row.lat}, ${row.lng})</dd>
                <dt>Severity</dt><dd>${row.severity}/10 (operator estimate)</dd>
                <dt>Population</dt><dd>${fmtNum(row.population_affected)} affected (estimate — unverified)</dd>
                <dt>Status</dt><dd>${statusBadge(row.status)}</dd>
                <dt>Provenance</dt><dd>${sourceBadges(row.source_label || "UNVERIFIED")}</dd>
                <dt>Created</dt><dd>${fmtDate(row.created_at)}</dd>
              </dl>
              <p>${escapeHtml(row.description || "No description.")}</p>
              <h3 style="font-size:15px;margin-top:6px">Affected zones (${rzones.length})</h3>
              ${rzones.length ? `<table class="mini-table"><thead><tr><th>Zone</th><th>Population</th><th>Priority</th><th>Needs</th></tr></thead>
                <tbody>${rzones.map((z) => `<tr><td>${escapeHtml(z.name)}</td><td>${fmtNum(z.population)}</td><td>${statusBadge(z.priority)}</td><td>${escapeHtml(Object.entries(z.needs || {}).map(([k, v]) => `${k}: ${v}`).join(", ") || "—")}</td></tr>`).join("")}</tbody></table>`
                : `<p class="muted">No affected zones recorded for this incident yet.</p>`}`,
            onSubmit: null,
          });
        } else if (action === "edit") {
          openModal({
            title: "Edit incident",
            bodyHTML: incidentForm(row),
            submitLabel: "Save changes",
            onSubmit: async (data) => {
              await updateIncident(id, validate(data), session.user.email);
              toastSuccess("Incident updated.");
              await refresh();
            },
          });
        } else if (action === "delete") {
          const ok = await confirmDialog("Delete incident", `Delete "${row.title}"? Its zones, orders and missions will be removed by the database cascade. This cannot be undone.`, "Delete");
          if (!ok) return;
          await deleteIncident(id, session.user.email);
          toastSuccess("Incident deleted.");
          await refresh();
        }
      } catch (err) {
        console.error(err);
        toastError(err.message);
      }
    }, { signal });

    draw();
    ctx?.notifyReady?.();
  } catch (err) {
    console.error(err);
    el.innerHTML = errorPanel(err.message);
  }
}
