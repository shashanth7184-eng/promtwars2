import { dbList } from "../services/store.js";
import { decideMission } from "../services/mission.service.js";
import { canApprove, getSession } from "../services/auth.service.js";
import { renderDataTable } from "../components/tables.js";
import { openModal, field } from "../components/modals.js";
import { statusBadge, sourceBadges, toneBadge, errorPanel, loadingPanel } from "../components/cards.js";
import { MISSION_STATUSES } from "../utils/constants.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";

let aborter = null;

export async function render(el, ctx) {
  aborter?.abort();
  aborter = new AbortController();
  const signal = aborter.signal;
  el.innerHTML = loadingPanel("Loading missions…");
  const session = getSession();
  const approver = canApprove(session);
  let missions = [];
  let items = [];
  let vehicles = [];
  let approvals = [];
  let incidents = [];

  const load = async () => {
    [missions, items, vehicles, approvals, incidents] = await Promise.all([
      dbList("missions"),
      dbList("mission_items", null),
      dbList("vehicles", null),
      dbList("mission_approvals", null),
      dbList("incidents", null),
    ]);
  };

  const vehicleOf = (id) => vehicles.find((v) => v.id === id);
  const itemsOf = (id) => items.filter((i) => i.mission_id === id);
  const unitsOf = (id) => itemsOf(id).reduce((s, i) => s + Number(i.quantity || 0), 0);

  const draw = () => {
    const statusF = el.querySelector("#f-status")?.value || "all";
    const rows = missions.filter((m) => statusF === "all" || m.status === statusF);
    renderDataTable(el.querySelector("#table-host"), {
      columns: [
        { key: "title", label: "Mission", render: (m) => `<strong>${escapeHtml(m.title)}</strong><br><span class="small muted">${escapeHtml(incidents.find((i) => i.id === m.incident_id)?.title || "—")}</span>` },
        { key: "destination_name", label: "Destination" },
        { key: "priority", label: "Priority", render: (m) => statusBadge(m.priority) },
        { key: "vehicle_id", label: "Vehicle", render: (m) => { const v = vehicleOf(m.vehicle_id); return v ? `${escapeHtml(v.code)}<br><span class="small muted">${escapeHtml(v.name)}</span>` : `<span class="muted">—</span>`; } },
        { key: "units", label: "Supplies", render: (m) => `${fmtNum(unitsOf(m.id))} units<br><span class="small muted">${itemsOf(m.id).length} lines</span>` },
        { key: "estimated_duration_min", label: "Est. duration", render: (m) => m.estimated_duration_min != null ? `~${m.estimated_duration_min} min<br><span class="small muted">straight-line est.</span>` : "—" },
        { key: "status", label: "Approval status", render: (m) => statusBadge(m.status) },
        { key: "data_labels", label: "Provenance", render: (m) => sourceBadges(m.data_labels || "UNVERIFIED") },
        {
          key: "actions", label: "Actions", sortable: false,
          render: (m) => `<div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-row-action="view" data-row-id="${m.id}">Review</button>
            ${m.status === "PROPOSED" && approver ? `
              <button type="button" class="btn btn-success btn-sm" data-row-action="approve" data-row-id="${m.id}">Approve</button>
              <button type="button" class="btn btn-danger btn-sm" data-row-action="reject" data-row-id="${m.id}">Reject</button>` : ""}
          </div>`,
          searchValue: (m) => `${m.title} ${m.destination_name}`,
        },
      ],
      rows,
      searchPlaceholder: "Search missions…",
      emptyTitle: "No missions found",
      emptyMessage: "Run AI Coordination (Agents page) to generate a proposed mission, or clear the filters.",
    });
  };

  const refresh = async () => {
    await load();
    draw();
  };

  const openDecision = (mission, decision) => {
    const its = itemsOf(mission.id);
    const v = vehicleOf(mission.vehicle_id);
    openModal({
      title: decision === "APPROVED" ? "Approve mission" : "Reject mission",
      bodyHTML: `
        <p>${decision === "APPROVED"
          ? `Approving <strong>${escapeHtml(mission.title)}</strong> will <strong>commit stock deductions now</strong>${v ? ` and hold vehicle <strong>${escapeHtml(v.code)}</strong>` : ""}. This is a coordination-system approval only — it does <strong>not</strong> dispatch any real-world vehicle.`
          : `Rejecting <strong>${escapeHtml(mission.title)}</strong> frees the recommended vehicle and commits no stock. The proposal and this decision stay in the audit log.`}</p>
        <table class="mini-table"><thead><tr><th>Item</th><th>Quantity</th></tr></thead>
          <tbody>${its.map((i) => `<tr><td>${escapeHtml(i.item_name)}</td><td>${fmtNum(i.quantity)}</td></tr>`).join("") || `<tr><td colspan="2">No items.</td></tr>`}</tbody></table>
        ${field("Decision note (recorded in audit log)", `<textarea class="input" name="note" placeholder="Optional note for the audit trail"></textarea>`)}`,
      submitLabel: decision === "APPROVED" ? "Approve & commit stock" : "Reject mission",
      onSubmit: async (data) => {
        await decideMission(mission.id, decision, String(data.note || "").trim(), session.user);
        toastSuccess(decision === "APPROVED" ? "Mission approved — stock committed and approval recorded." : "Mission rejected — decision recorded.");
        await refresh();
      },
    });
  };

  try {
    await load();
    el.innerHTML = `
      <div class="page-head">
        <div><h2>Mission Control</h2>
        <p class="page-sub">Proposed missions need human approval. Approval (server-side, transactional) is the only moment stock is deducted and a vehicle is held — and it never means a real-world dispatch.</p></div>
        <div class="page-actions">${approver ? toneBadge("You can approve/reject", "green") : toneBadge("Viewer role — approvals disabled", "amber")}</div>
      </div>
      <div class="panel">
        <div class="filter-row" style="margin-bottom:14px">
          <label class="form-field"><span>Status</span><select class="input" id="f-status"><option value="all">All statuses</option>${MISSION_STATUSES.map((s) => `<option>${s}</option>`).join("")}</select></label>
        </div>
        <div id="table-host"></div>
      </div>`;
    el.querySelector("#f-status").addEventListener("change", draw);

    document.addEventListener("resqnet:row-action", async (e) => {
      if (!el.isConnected) return;
      const { action, id } = e.detail;
      const mission = missions.find((m) => m.id === id);
      if (!mission) return;
      try {
        if (action === "approve") return openDecision(mission, "APPROVED");
        if (action === "reject") return openDecision(mission, "REJECTED");
        if (action === "view") {
          const its = itemsOf(id);
          const v = vehicleOf(mission.vehicle_id);
          const hist = approvals.filter((a) => a.mission_id === id);
          openModal({
            title: mission.title,
            size: "modal-wide",
            bodyHTML: `
              <dl class="detail-grid">
                <dt>Incident</dt><dd>${escapeHtml(incidents.find((i) => i.id === mission.incident_id)?.title || "—")}</dd>
                <dt>Destination</dt><dd>${escapeHtml(mission.destination_name || "—")} (${mission.lat ?? "—"}, ${mission.lng ?? "—"})</dd>
                <dt>Priority</dt><dd>${statusBadge(mission.priority)}</dd>
                <dt>Status</dt><dd>${statusBadge(mission.status)}</dd>
                <dt>Vehicle</dt><dd>${v ? `${escapeHtml(v.code)} — ${escapeHtml(v.name)} (${escapeHtml(v.type)}, ${fmtNum(v.capacity)} units)` : "None assigned"}</dd>
                <dt>Route</dt><dd>${escapeHtml(mission.route_summary || "No route summary.")}</dd>
                <dt>Est. duration</dt><dd>${mission.estimated_duration_min != null ? `~${mission.estimated_duration_min} min (straight-line estimate — unverified)` : "—"}</dd>
                <dt>Provenance</dt><dd>${sourceBadges(mission.data_labels || "UNVERIFIED")}</dd>
                <dt>Proposed by</dt><dd>${escapeHtml(mission.created_by || "—")} · ${fmtDate(mission.created_at)}</dd>
                ${mission.approved_by ? `<dt>Decided by</dt><dd>${escapeHtml(mission.approved_by)} · ${fmtDate(mission.approved_at)}</dd>` : ""}
              </dl>
              <h3 style="font-size:15px">Allocated supplies (committed only on approval)</h3>
              <table class="mini-table"><thead><tr><th>Item</th><th>Quantity</th></tr></thead>
                <tbody>${its.map((i) => `<tr><td>${escapeHtml(i.item_name)}</td><td>${fmtNum(i.quantity)}</td></tr>`).join("") || `<tr><td colspan="2">No items.</td></tr>`}</tbody></table>
              <h3 style="font-size:15px">Approval audit trail</h3>
              ${hist.length ? `<table class="mini-table"><thead><tr><th>Decision</th><th>By</th><th>When</th><th>Note</th></tr></thead>
                <tbody>${hist.map((a) => `<tr><td>${statusBadge(a.decision)}</td><td>${escapeHtml(a.decided_by || "—")}</td><td>${fmtDate(a.created_at)}</td><td>${escapeHtml(a.note || "")}</td></tr>`).join("")}</tbody></table>`
                : `<p class="muted">No decision recorded yet.</p>`}`,
            onSubmit: null,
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
