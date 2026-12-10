import { dbList } from "../services/store.js";
import { createInventory, updateInventory, deleteInventory, isLowStock } from "../services/inventory.service.js";
import { canWrite, getSession } from "../services/auth.service.js";
import { renderDataTable } from "../components/tables.js";
import { openModal, confirmDialog, field, input, select } from "../components/modals.js";
import { toneBadge, errorPanel, loadingPanel } from "../components/cards.js";
import { INVENTORY_CATEGORIES } from "../utils/constants.js";
import { fmtNum, fmtDate } from "../utils/formatters.js";
import { escapeHtml, nonNegInt, required } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";
import { normalizeNeedKey } from "../agents/supply.agent.js";

let aborter = null;

const NEED_CATEGORY = { water: "Water", food: "Food", medicine: "Medical", blankets: "Shelter", hygiene: "Hygiene" };

function computeShortages(inventory, zones, orders, orderItems) {
  const demandByCategory = new Map();
  const add = (key, qty) => {
    const cat = NEED_CATEGORY[key];
    if (!cat || !(qty > 0)) return;
    demandByCategory.set(cat, (demandByCategory.get(cat) || 0) + Number(qty));
  };
  for (const z of zones) for (const [k, v] of Object.entries(z.needs || {})) add(normalizeNeedKey(k), v);
  for (const o of orders.filter((x) => !["FULFILLED", "REJECTED"].includes(x.status))) {
    for (const i of orderItems.filter((x) => x.order_id === o.id)) {
      add(normalizeNeedKey(i.item_name), Math.max(0, Number(i.quantity_needed) - Number(i.quantity_fulfilled || 0)));
    }
  }
  const availableByCategory = new Map();
  for (const r of inventory) availableByCategory.set(r.category, (availableByCategory.get(r.category) || 0) + Number(r.quantity || 0));
  const shortage = new Map();
  for (const [cat, demand] of demandByCategory.entries()) {
    shortage.set(cat, Math.max(0, demand - (availableByCategory.get(cat) || 0)));
  }
  return { demandByCategory, shortage };
}

function inventoryForm(row = {}) {
  return `
    <div class="form-grid">
      <div class="field-span-2">${field("Item name", input("item_name", { value: row.item_name || "", required: true, placeholder: "e.g. Drinking Water" }))}</div>
      ${field("Category", select("category", INVENTORY_CATEGORIES, row.category || "Food"))}
      ${field("Unit", input("unit", { value: row.unit || "units", required: true }))}
      ${field("Quantity in stock", input("quantity", { value: row.quantity ?? 0, type: "number", min: 0, required: true }))}
      ${field("Reorder level", input("reorder_level", { value: row.reorder_level ?? 0, type: "number", min: 0, required: true }))}
      <div class="field-span-2">${field("Warehouse name", input("warehouse_name", { value: row.warehouse_name || "Central Warehouse", required: true }))}</div>
      ${field("Warehouse latitude (optional)", input("warehouse_lat", { value: row.warehouse_lat ?? "", type: "number", step: "0.0001" }))}
      ${field("Warehouse longitude (optional)", input("warehouse_lng", { value: row.warehouse_lng ?? "", type: "number", step: "0.0001" }))}
    </div>
    <p class="small muted">Stock can never go below zero. Mission approval checks this table transactionally before deducting anything.</p>`;
}

function validate(data) {
  const errors = [];
  const r = required(data.item_name, "Item name");
  if (r) errors.push(r);
  errors.push(nonNegInt(data.quantity, "Quantity"), nonNegInt(data.reorder_level, "Reorder level"));
  if (data.warehouse_lat !== "" && (Number(data.warehouse_lat) < -90 || Number(data.warehouse_lat) > 90)) errors.push("Warehouse latitude must be -90..90.");
  if (data.warehouse_lng !== "" && (Number(data.warehouse_lng) < -180 || Number(data.warehouse_lng) > 180)) errors.push("Warehouse longitude must be -180..180.");
  if (errors.filter(Boolean).length) throw new Error(errors.filter(Boolean).join(" "));
  return {
    item_name: String(data.item_name).trim(),
    category: data.category,
    unit: String(data.unit || "units").trim(),
    quantity: Number(data.quantity),
    reorder_level: Number(data.reorder_level),
    warehouse_name: String(data.warehouse_name || "Central Warehouse").trim(),
    warehouse_lat: data.warehouse_lat === "" ? null : Number(data.warehouse_lat),
    warehouse_lng: data.warehouse_lng === "" ? null : Number(data.warehouse_lng),
  };
}

export async function render(el, ctx) {
  aborter?.abort();
  aborter = new AbortController();
  const signal = aborter.signal;
  el.innerHTML = loadingPanel("Loading inventory…");
  const session = getSession();
  const writable = canWrite(session);
  let inventory = [];
  let demand = new Map();
  let shortage = new Map();

  const load = async () => {
    const [inv, zones, orders, orderItems] = await Promise.all([
      dbList("inventory"),
      dbList("affected_zones", null),
      dbList("relief_orders", null),
      dbList("relief_order_items", null),
    ]);
    inventory = inv;
    const computed = computeShortages(inv, zones, orders, orderItems);
    demand = computed.demandByCategory;
    shortage = computed.shortage;
  };

  const draw = () => {
    const catF = el.querySelector("#f-category")?.value || "all";
    const lowOnly = el.querySelector("#f-lowstock")?.checked;
    const rows = inventory.filter((r) => (catF === "all" || r.category === catF) && (!lowOnly || isLowStock(r)));
    renderDataTable(el.querySelector("#table-host"), {
      columns: [
        { key: "item_name", label: "Item", render: (r) => `<strong>${escapeHtml(r.item_name)}</strong>${isLowStock(r) ? ` ${toneBadge("LOW STOCK", "red")}` : ""}` },
        { key: "category", label: "Category", render: (r) => toneBadge(r.category, "cyan") },
        { key: "warehouse_name", label: "Warehouse" },
        { key: "quantity", label: "Available", render: (r) => `${fmtNum(r.quantity)} ${escapeHtml(r.unit)}` },
        { key: "reorder_level", label: "Reorder at" },
        { key: "demand", label: "Category demand", render: (r) => fmtNum(demand.get(r.category) || 0) },
        { key: "shortage", label: "Category shortage", render: (r) => (shortage.get(r.category) || 0) > 0 ? toneBadge(`${fmtNum(shortage.get(r.category))} short`, "red") : toneBadge("Covered", "green") },
        { key: "updated_at", label: "Updated", render: (r) => fmtDate(r.updated_at) },
        {
          key: "actions", label: "Actions", sortable: false,
          render: (r) => writable ? `<div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-row-action="edit" data-row-id="${r.id}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-row-action="delete" data-row-id="${r.id}">Delete</button>
          </div>` : `<span class="small muted">Read only</span>`,
          searchValue: (r) => `${r.item_name} ${r.category} ${r.warehouse_name}`,
        },
      ],
      rows,
      searchPlaceholder: "Search inventory…",
      emptyTitle: "No inventory records",
      emptyMessage: "Add stock or clear the filters.",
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
        <div><h2>Supply Inventory</h2>
        <p class="page-sub">Shortage = max(0, demand − available) per category, where demand comes from affected zones and open relief orders. Numbers update live as records change.</p></div>
        <div class="page-actions">${writable ? `<button type="button" class="btn btn-primary" id="btn-new">+ Add inventory</button>` : `<span class="badge badge-amber">Viewer role — read only</span>`}</div>
      </div>
      <div class="panel">
        <div class="filter-row" style="margin-bottom:14px">
          <label class="form-field"><span>Category</span><select class="input" id="f-category"><option value="all">All categories</option>${INVENTORY_CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select></label>
          <label class="check-inline"><input type="checkbox" id="f-lowstock"> Low-stock only</label>
        </div>
        <div id="table-host"></div>
      </div>`;
    el.querySelector("#f-category").addEventListener("change", draw);
    el.querySelector("#f-lowstock").addEventListener("change", draw);

    el.querySelector("#btn-new")?.addEventListener("click", () => {
      openModal({
        title: "Add inventory",
        bodyHTML: inventoryForm(),
        submitLabel: "Add item",
        onSubmit: async (data) => {
          const row = await createInventory(validate(data), session.user.email);
          toastSuccess(`Added ${row.item_name} (${fmtNum(row.quantity)} ${row.unit}).`);
          await refresh();
        },
      });
    });

    document.addEventListener("resqnet:row-action", async (e) => {
      if (!el.isConnected) return;
      const { action, id } = e.detail;
      const row = inventory.find((r) => r.id === id);
      if (!row) return;
      try {
        if (action === "edit") {
          openModal({
            title: "Edit inventory",
            bodyHTML: inventoryForm(row),
            submitLabel: "Save changes",
            onSubmit: async (data) => {
              await updateInventory(id, validate(data), session.user.email);
              toastSuccess("Inventory updated.");
              await refresh();
            },
          });
        } else if (action === "delete") {
          const ok = await confirmDialog("Remove inventory", `Remove "${row.item_name}" (${fmtNum(row.quantity)} ${row.unit})? Proposed missions referencing it will fail approval validation until fixed.`, "Remove");
          if (!ok) return;
          await deleteInventory(id, session.user.email);
          toastSuccess("Inventory removed.");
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
