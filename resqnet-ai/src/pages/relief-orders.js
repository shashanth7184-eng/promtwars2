import { dbList } from "../services/store.js";
import { createOrder, updateOrderStatus, itemsForOrder } from "../services/order.service.js";
import { canWrite, getSession } from "../services/auth.service.js";
import { renderDataTable } from "../components/tables.js";
import { openModal, field, input, select } from "../components/modals.js";
import { statusBadge, errorPanel, loadingPanel } from "../components/cards.js";
import { ORDER_STATUSES, ORDER_URGENCIES } from "../utils/constants.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml, required, positiveInt } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";

let aborter = null;

export async function render(el, ctx) {
  aborter?.abort();
  aborter = new AbortController();
  const signal = aborter.signal;
  el.innerHTML = loadingPanel("Loading relief orders…");
  const session = getSession();
  const writable = canWrite(session);
  let orders = [];
  let items = [];
  let incidents = [];
  let zones = [];

  const load = async () => {
    [orders, items, incidents, zones] = await Promise.all([
      dbList("relief_orders"),
      dbList("relief_order_items", null),
      dbList("incidents", null),
      dbList("affected_zones", null),
    ]);
  };

  const incidentName = (id) => incidents.find((i) => i.id === id)?.title || "—";
  const zoneName = (id) => zones.find((z) => z.id === id)?.name || "—";

  const draw = () => {
    const statusF = el.querySelector("#f-status")?.value || "all";
    const urgF = el.querySelector("#f-urgency")?.value || "all";
    const rows = orders.filter((o) => (statusF === "all" || o.status === statusF) && (urgF === "all" || o.urgency === urgF));
    renderDataTable(el.querySelector("#table-host"), {
      columns: [
        { key: "title", label: "Request", render: (o) => `<strong>${escapeHtml(o.title)}</strong><br><span class="small muted">${escapeHtml(o.requested_by || "")}</span>` },
        { key: "incident_id", label: "Incident", render: (o) => `<span class="truncate" title="${escapeHtml(incidentName(o.incident_id))}">${escapeHtml(incidentName(o.incident_id))}</span>` },
        { key: "zone_id", label: "Zone", render: (o) => `<span class="truncate" title="${escapeHtml(zoneName(o.zone_id))}">${escapeHtml(zoneName(o.zone_id))}</span><br><span class="small muted">${escapeHtml(o.zone_id ? "" : "Whole incident area")}</span>` },
        { key: "urgency", label: "Urgency", render: (o) => statusBadge(o.urgency) },
        { key: "status", label: "Status", render: (o) => statusBadge(o.status) },
        {
          key: "items", label: "Items", render: (o) => {
            const its = itemsForOrder(items, o.id);
            return its.length ? its.map((i) => `${fmtNum(i.quantity_fulfilled)}/${fmtNum(i.quantity_needed)} ${escapeHtml(i.item_name)}`).join("<br>") : "—";
          },
        },
        { key: "created_at", label: "Requested", render: (o) => fmtDate(o.created_at) },
        {
          key: "actions", label: "Actions", sortable: false,
          render: (o) => `<button type="button" class="btn btn-secondary btn-sm" data-row-action="view" data-row-id="${o.id}">Review</button>`,
          searchValue: (o) => `${o.title} ${incidentName(o.incident_id)} ${zoneName(o.zone_id)}`,
        },
      ],
      rows,
      searchPlaceholder: "Search relief orders…",
      emptyTitle: "No relief orders found",
      emptyMessage: "Create a relief order or clear the filters.",
    });
  };

  const refresh = async () => {
    await load();
    draw();
  };

  const openCreate = () => {
    if (!incidents.length) {
      toastError("Create an incident first — orders belong to an incident.");
      return;
    }
    const overlay = openModal({
      title: "New relief order",
      bodyHTML: `
        <div class="form-grid">
          <div class="field-span-2">${field("Title", input("title", { required: true, placeholder: "e.g. Urgent water for Shelter 3" }))}</div>
          ${field("Incident", select("incident_id", incidents.map((i) => ({ value: i.id, label: i.title })), incidents[0].id))}
          ${field("Affected zone (optional)", select("zone_id", [{ value: "", label: "Whole incident area" }, ...zones.map((z) => ({ value: z.id, label: z.name }))], ""))}
          ${field("Urgency", select("urgency", ORDER_URGENCIES, "MEDIUM"))}
          ${field("Requested by", input("requested_by", { placeholder: "Shelter manager / coordinator name" }))}
          <div class="field-span-2">${field("Description", `<textarea class="input" name="description" placeholder="Context: who needs what and why it is urgent."></textarea>`)}</div>
        </div>
        <h3 style="font-size:15px">Requested items</h3>
        <div id="order-items" class="stack"></div>
        <button type="button" class="btn btn-secondary btn-sm" id="add-item-row">+ Add item</button>`,
      submitLabel: "Submit relief order",
      onSubmit: async (data, form) => {
        const errors = [];
        const r = required(data.title, "Title");
        if (r) errors.push(r);
        const itemRows = [...form.querySelectorAll("[data-item-row]")];
        const parsedItems = [];
        for (const rowEl of itemRows) {
          const name = rowEl.querySelector('[name="item_name"]').value.trim();
          const qty = rowEl.querySelector('[name="quantity_needed"]').value;
          const fulfilled = rowEl.querySelector('[name="quantity_fulfilled"]').value || 0;
          if (!name && !qty) continue;
          const qErr = positiveInt(qty, `Quantity for "${name || "item"}"`);
          if (qErr) errors.push(qErr);
          if (!name) errors.push("Each item row needs a name.");
          const fNum = Number(fulfilled);
          if (!Number.isFinite(fNum) || fNum < 0 || fNum > Number(qty)) errors.push(`Fulfilled for "${name}" must be between 0 and the needed quantity.`);
          if (name && !qErr) parsedItems.push({ item_name: name, quantity_needed: Number(qty), quantity_fulfilled: fNum });
        }
        if (!parsedItems.length) errors.push("Add at least one item with a quantity above 0.");
        if (errors.length) throw new Error(errors.join(" "));
        const row = await createOrder(
          {
            title: String(data.title).trim(),
            incident_id: data.incident_id,
            zone_id: data.zone_id || null,
            urgency: data.urgency,
            requested_by: String(data.requested_by || "").trim(),
            description: String(data.description || "").trim(),
            status: "PENDING",
          },
          parsedItems,
          session.user.email,
        );
        toastSuccess(`Relief order submitted: ${row.title}`);
        await refresh();
      },
    });
    const host = overlay.querySelector("#order-items");
    const addRow = () => {
      const rowEl = document.createElement("div");
      rowEl.className = "form-grid";
      rowEl.dataset.itemRow = "";
      rowEl.innerHTML = `
        ${field("Item (water / food / medicine…)", input("item_name", { required: true, placeholder: "Water" }))}
        ${field("Qty needed", input("quantity_needed", { type: "number", min: 1, required: true }))}
        ${field("Qty already fulfilled", input("quantity_fulfilled", { type: "number", min: 0, value: 0 }))}
        <div style="display:flex;align-items:end"><button type="button" class="btn btn-ghost btn-sm" data-remove-row>Remove row</button></div>`;
      rowEl.querySelector("[data-remove-row]").addEventListener("click", () => rowEl.remove());
      host.appendChild(rowEl);
    };
    overlay.querySelector("#add-item-row").addEventListener("click", addRow);
    addRow();
  };

  try {
    await load();
    el.innerHTML = `
      <div class="page-head">
        <div><h2>Relief Requests</h2>
        <p class="page-sub">Validate a request, check urgency and stock cover, then progress it. Approval of the resulting mission happens in Mission Control.</p></div>
        <div class="page-actions">${writable ? `<button type="button" class="btn btn-primary" id="btn-new">+ New relief order</button>` : `<span class="badge badge-amber">Viewer role — read only</span>`}</div>
      </div>
      <div class="panel">
        <div class="filter-row" style="margin-bottom:14px">
          <label class="form-field"><span>Status</span><select class="input" id="f-status"><option value="all">All statuses</option>${ORDER_STATUSES.map((s) => `<option>${s}</option>`).join("")}</select></label>
          <label class="form-field"><span>Urgency</span><select class="input" id="f-urgency"><option value="all">All urgencies</option>${ORDER_URGENCIES.map((s) => `<option>${s}</option>`).join("")}</select></label>
        </div>
        <div id="table-host"></div>
      </div>`;
    el.querySelector("#f-status").addEventListener("change", draw);
    el.querySelector("#f-urgency").addEventListener("change", draw);
    el.querySelector("#btn-new")?.addEventListener("click", openCreate);

    document.addEventListener("resqnet:row-action", async (e) => {
      if (!el.isConnected) return;
      const { action, id } = e.detail;
      if (action !== "view") return;
      const order = orders.find((o) => o.id === id);
      if (!order) return;
      const its = itemsForOrder(items, id);
      try {
        openModal({
          title: order.title,
          size: "modal-wide",
          bodyHTML: `
            <dl class="detail-grid">
              <dt>Incident</dt><dd>${escapeHtml(incidentName(order.incident_id))}</dd>
              <dt>Zone</dt><dd>${escapeHtml(order.zone_id ? zoneName(order.zone_id) : "Whole incident area")}</dd>
              <dt>Urgency</dt><dd>${statusBadge(order.urgency)}</dd>
              <dt>Status</dt><dd>${statusBadge(order.status)}</dd>
              <dt>Requested by</dt><dd>${escapeHtml(order.requested_by || "—")}</dd>
              <dt>Requested</dt><dd>${fmtDate(order.created_at)}</dd>
            </dl>
            <p>${escapeHtml(order.description || "No description.")}</p>
            <table class="mini-table"><thead><tr><th>Item</th><th>Needed</th><th>Fulfilled</th><th>Remaining</th></tr></thead>
              <tbody>${its.map((i) => `<tr><td>${escapeHtml(i.item_name)}</td><td>${fmtNum(i.quantity_needed)}</td><td>${fmtNum(i.quantity_fulfilled)}</td><td>${fmtNum(Math.max(0, i.quantity_needed - i.quantity_fulfilled))}</td></tr>`).join("") || `<tr><td colspan="4">No items recorded.</td></tr>`}</tbody></table>
            ${writable ? field("Update progress (status)", select("status", ORDER_STATUSES, order.status)) : `<p class="small muted">Viewer role: progress cannot be changed.</p>`}`,
          submitLabel: writable ? "Save progress" : null,
          onSubmit: writable ? async (data) => {
            await updateOrderStatus(id, data.status, session.user.email);
            toastSuccess(`Order moved to ${data.status.replaceAll("_", " ")}.`);
            await refresh();
          } : null,
        });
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
