import { AGENT_NAMES, PRIORITY_WEIGHT } from "../utils/constants.js";
import { fmtNum } from "../utils/formatters.js";

const NEED_MAP = {
  water: { names: ["drinking water", "water"], category: "Water", label: "Water" },
  food: { names: ["food packets", "food"], category: "Food", label: "Food" },
  medicine: { names: ["medical kits", "first-aid"], category: "Medical", label: "Medicine / Medical kits" },
  blankets: { names: ["blankets", "blanket"], category: "Shelter", label: "Blankets" },
  hygiene: { names: ["hygiene kits", "hygiene"], category: "Hygiene", label: "Hygiene kits" },
};

function matchRows(inventory, key) {
  const spec = NEED_MAP[key];
  if (!spec) return [];
  return inventory.filter((r) => {
    const name = String(r.item_name || "").toLowerCase();
    return name.includes(spec.names[0]) || (r.category === spec.category && spec.names.some((n) => name.includes(n)));
  });
}

export function normalizeNeedKey(raw) {
  const v = String(raw || "").toLowerCase();
  if (v.includes("water")) return "water";
  if (v.includes("food") || v.includes("packet")) return "food";
  if (v.includes("medic") || v.includes("first") || v.includes("medical")) return "medicine";
  if (v.includes("blanket")) return "blankets";
  if (v.includes("hygiene")) return "hygiene";
  return null;
}

export function runSupplyAgent(ctx) {
  const inc = ctx.incident;
  const out = {
    agent_key: "supply",
    agent_name: AGENT_NAMES.supply,
    llm_used: false,
    input_summary: `${ctx.inventory.length} inventory records; zones + open relief orders for incident "${inc.title}"`,
  };

  const demand = new Map();
  const addDemand = (key, qty, source) => {
    if (!key || !(qty > 0)) return;
    if (!demand.has(key)) demand.set(key, { required: 0, sources: [] });
    demand.get(key).required += Number(qty);
    demand.get(key).sources.push(source);
  };

  const zones = ctx.zones
    .filter((z) => z.incident_id === inc.id)
    .sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0));
  for (const zone of zones) {
    for (const [rawKey, qty] of Object.entries(zone.needs || {})) {
      addDemand(normalizeNeedKey(rawKey), qty, `${zone.name} (${zone.priority})`);
    }
  }
  const openOrders = ctx.orders.filter((o) => o.incident_id === inc.id && !["FULFILLED", "REJECTED"].includes(o.status));
  for (const order of openOrders) {
    for (const item of ctx.orderItems.filter((i) => i.order_id === order.id)) {
      addDemand(normalizeNeedKey(item.item_name), Math.max(0, Number(item.quantity_needed) - Number(item.quantity_fulfilled || 0)), `order "${order.title}"`);
    }
  }

  const rows = [];
  const allocations = [];
  const remainingByRow = new Map(ctx.inventory.map((r) => [r.id, Number(r.quantity || 0)]));

  for (const [key, d] of demand.entries()) {
    const matched = matchRows(ctx.inventory, key);
    const available = matched.reduce((s, r) => s + Number(r.quantity || 0), 0);
    const reorder = matched.reduce((s, r) => s + Number(r.reorder_level || 0), 0);
    const shortage = Math.max(0, d.required - available);
    const critical = available <= reorder;
    rows.push({
      need: NEED_MAP[key]?.label || key,
      need_key: key,
      required: d.required,
      available,
      shortage,
      low_stock: critical,
      sources: [...new Set(d.sources)].slice(0, 4),
    });
    let toAllocate = d.required;
    for (const row of matched) {
      if (toAllocate <= 0) break;
      const free = remainingByRow.get(row.id) || 0;
      const take = Math.min(free, toAllocate);
      if (take > 0) {
        allocations.push({ need_key: key, item_name: row.item_name, inventory_id: row.id, quantity: take });
        remainingByRow.set(row.id, free - take);
        toAllocate -= take;
      }
    }
  }

  const totalShortage = rows.reduce((s, r) => s + r.shortage, 0);
  const criticalItems = rows.filter((r) => r.low_stock).map((r) => r.need);
  out.output = {
    items: rows,
    allocations,
    total_shortage_units: totalShortage,
    critical_inventory: criticalItems,
    recommendation:
      totalShortage > 0
        ? `Shortages remain (${fmtNum(totalShortage)} units). Proposed mission allocates only stock that exists; remaining demand must wait for replenishment or redistribution.`
        : "Stock covers assessed demand. Allocation capped at available quantities — a proposal never reserves stock before human approval.",
  };
  out.output_summary = `${rows.length} supply lines assessed · shortage ${fmtNum(totalShortage)} units · ${allocations.length} allocation lines (capped at stock)`;
  out.status = "SUCCESS";
  return out;
}
