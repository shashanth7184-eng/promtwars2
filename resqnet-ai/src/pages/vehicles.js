import { dbList } from "../services/store.js";
import { createVehicle, updateVehicle, deleteVehicle, assignVehicleToMission } from "../services/vehicle.service.js";
import { canWrite, getSession } from "../services/auth.service.js";
import { renderDataTable } from "../components/tables.js";
import { openModal, confirmDialog, field, input, select } from "../components/modals.js";
import { statusBadge, toneBadge, errorPanel, loadingPanel } from "../components/cards.js";
import { VEHICLE_TYPES, VEHICLE_STATUSES } from "../utils/constants.js";
import { fmtNum } from "../utils/formatters.js";
import { escapeHtml, latLngErrors, required } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";

let aborter = null;

function vehicleForm(row = {}) {
  return `
    <div class="form-grid">
      ${field("Code (unique)", input("code", { value: row.code || "", required: true, placeholder: "TRK-04" }))}
      ${field("Name", input("name", { value: row.name || "", required: true, placeholder: "Truck T-04" }))}
      ${field("Type", select("type", VEHICLE_TYPES, row.type || "truck"))}
      ${field("Status", select("status", VEHICLE_STATUSES, row.status || "AVAILABLE"))}
      ${field("Capacity (units)", input("capacity", { value: row.capacity ?? 200, type: "number", min: 1, required: true }))}
      ${field("Fuel % (0-100)", input("fuel_percent", { value: row.fuel_percent ?? 80, type: "number", min: 0, max: 100, required: true }))}
      ${field("Driver name", input("driver_name", { value: row.driver_name || "" }))}
      ${field("Label", `<input class="input" value="Vehicle locations are SIMULATED unless a GPS feed is connected." disabled>`)}
      ${field("Latitude (-90..90)", input("lat", { value: row.lat ?? 26.1445, type: "number", step: "0.0001", required: true }))}
      ${field("Longitude (-180..180)", input("lng", { value: row.lng ?? 91.7362, type: "number", step: "0.0001", required: true }))}
    </div>`;
}

function validate(data) {
  const errors = [];
  errors.push(required(data.code, "Code"), required(data.name, "Vehicle name"));
  errors.push(...latLngErrors(data.lat, data.lng));
  const cap = Number(data.capacity);
  if (!Number.isInteger(cap) || cap <= 0) errors.push("Capacity must be a whole number above 0.");
  const fuel = Number(data.fuel_percent);
  if (!Number.isFinite(fuel) || fuel < 0 || fuel > 100) errors.push("Fuel must be between 0 and 100.");
  if (errors.filter(Boolean).length) throw new Error(errors.filter(Boolean).join(" "));
  return {
    code: String(data.code).trim().toUpperCase(),
    name: String(data.name).trim(),
    type: data.type,
    status: data.status,
    capacity: cap,
    fuel_percent: Math.round(fuel),
    driver_name: String(data.driver_name || "").trim(),
    lat: Number(data.lat), lng: Number(data.lng),
  };
}

export async function render(el, ctx) {
  aborter?.abort();
  aborter = new AbortController();
  const signal = aborter.signal;
  el.innerHTML = loadingPanel("Loading fleet…");
  const session = getSession();
  const writable = canWrite(session);
  let vehicles = [];
  let missions = [];

  const load = async () => {
    vehicles = await dbList("vehicles");
    missions = await dbList("missions");
  };

  const missionFor = (vehicleId) => missions.find((m) => m.vehicle_id === vehicleId && ["PROPOSED", "APPROVED"].includes(m.status));

  const draw = () => {
    const statusF = el.querySelector("#f-status")?.value || "all";
    const typeF = el.querySelector("#f-type")?.value || "all";
    const rows = vehicles.filter((v) => (statusF === "all" || v.status === statusF) && (typeF === "all" || v.type === typeF));
    renderDataTable(el.querySelector("#table-host"), {
      columns: [
        { key: "code", label: "Code", render: (r) => `<strong>${escapeHtml(r.code)}</strong><br><span class="small muted">${escapeHtml(r.name)}</span>` },
        { key: "type", label: "Type", render: (r) => toneBadge(r.type, "cyan") },
        { key: "capacity", label: "Capacity", render: (r) => `${fmtNum(r.capacity)} units` },
        { key: "fuel_percent", label: "Fuel", render: (r) => `<span class="fuel-bar ${Number(r.fuel_percent) < 30 ? "low" : ""}"><span style="width:${Number(r.fuel_percent)}%"></span></span>${r.fuel_percent}%` },
        { key: "driver_name", label: "Driver" },
        { key: "status", label: "Status", render: (r) => statusBadge(r.status) + (r.status === "IN_TRANSIT" ? ` ${toneBadge("SIMULATED", "amber")}` : "") },
        { key: "mission", label: "Mission", render: (r) => { const m = missionFor(r.id); return m ? `<span class="truncate" title="${escapeHtml(m.title)}">${escapeHtml(m.title)} (${m.status})</span>` : `<span class="muted">—</span>`; } },
        {
          key: "actions", label: "Actions", sortable: false,
          render: (r) => writable ? `<div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-row-action="assign" data-row-id="${r.id}">Assign…</button>
            <button type="button" class="btn btn-secondary btn-sm" data-row-action="edit" data-row-id="${r.id}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-row-action="delete" data-row-id="${r.id}">Delete</button>
          </div>` : `<span class="small muted">Read only</span>`,
          searchValue: (r) => `${r.code} ${r.name} ${r.driver_name} ${r.type}`,
        },
      ],
      rows,
      searchPlaceholder: "Search vehicles…",
      emptyTitle: "No vehicles found",
      emptyMessage: "Register a vehicle or clear the filters.",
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
        <div><h2>Vehicle Fleet</h2>
        <p class="page-sub">Positions are <strong>simulated</strong> unless a GPS feed is connected. A vehicle can head only one active proposed/approved mission — the Fleet Agent and approval RPC both enforce this.</p></div>
        <div class="page-actions">${writable ? `<button type="button" class="btn btn-primary" id="btn-new">+ Register vehicle</button>` : `<span class="badge badge-amber">Viewer role — read only</span>`}</div>
      </div>
      <div class="panel">
        <div class="filter-row" style="margin-bottom:14px">
          <label class="form-field"><span>Status</span><select class="input" id="f-status"><option value="all">All statuses</option>${VEHICLE_STATUSES.map((s) => `<option>${s}</option>`).join("")}</select></label>
          <label class="form-field"><span>Type</span><select class="input" id="f-type"><option value="all">All types</option>${VEHICLE_TYPES.map((s) => `<option>${s}</option>`).join("")}</select></label>
        </div>
        <div id="table-host"></div>
      </div>`;
    el.querySelector("#f-status").addEventListener("change", draw);
    el.querySelector("#f-type").addEventListener("change", draw);

    el.querySelector("#btn-new")?.addEventListener("click", () => {
      openModal({
        title: "Register vehicle",
        bodyHTML: vehicleForm(),
        submitLabel: "Register",
        onSubmit: async (data) => {
          const row = await createVehicle(validate(data), session.user.email);
          toastSuccess(`Registered ${row.code} ${row.name}.`);
          await refresh();
        },
      });
    });

    document.addEventListener("resqnet:row-action", async (e) => {
      if (!el.isConnected) return;
      const { action, id } = e.detail;
      const row = vehicles.find((v) => v.id === id);
      if (!row) return;
      try {
        if (action === "edit") {
          openModal({
            title: `Edit ${row.code}`,
            bodyHTML: vehicleForm(row),
            submitLabel: "Save changes",
            onSubmit: async (data) => {
              await updateVehicle(id, validate(data), session.user.email);
              toastSuccess("Vehicle updated.");
              await refresh();
            },
          });
        } else if (action === "delete") {
          const ok = await confirmDialog("Delete vehicle", `Delete ${row.code} ${row.name}?`, "Delete");
          if (!ok) return;
          await deleteVehicle(id, session.user.email);
          toastSuccess("Vehicle deleted.");
          await refresh();
        } else if (action === "assign") {
          const candidates = missions.filter((m) => ["PROPOSED", "APPROVED"].includes(m.status));
          if (!candidates.length) {
            toastError("No proposed/approved missions exist yet. Run AI Coordination (Agents page) to generate one first.");
            return;
          }
          const busyMission = missionFor(id);
          openModal({
            title: `Assign ${row.code} to a mission`,
            bodyHTML: `
              <p class="muted" style="font-size:14px">${busyMission ? `This vehicle is currently on: <strong>${escapeHtml(busyMission.title)}</strong>. Assigning it elsewhere inside this modal will be rejected if that mission is still active.` : "Choose a proposed mission. Assignment records the recommendation only — stock and dispatch still require approval in Mission Control."}</p>
              ${field("Mission", select("mission_id", candidates.map((m) => ({ value: m.id, label: `${m.title} — ${m.status}` })), busyMission?.id || candidates[0].id))}`,
            submitLabel: "Assign vehicle",
            onSubmit: async (data) => {
              await assignVehicleToMission(id, data.mission_id, session.user.email);
              toastSuccess(`${row.code} assigned to the selected mission (proposal stage).`);
              await refresh();
            },
          });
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
