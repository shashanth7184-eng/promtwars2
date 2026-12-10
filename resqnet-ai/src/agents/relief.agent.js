import { AGENT_NAMES, PRIORITY_WEIGHT } from "../utils/constants.js";
import { normalizeNeedKey } from "./supply.agent.js";

export function runReliefAgent(ctx) {
  const inc = ctx.incident;
  const out = {
    agent_key: "relief",
    agent_name: AGENT_NAMES.relief,
    llm_used: false,
    input_summary: `Relief orders for incident "${inc.title}"`,
  };
  const orders = ctx.orders
    .filter((o) => o.incident_id === inc.id)
    .sort((a, b) => {
      const dw = (PRIORITY_WEIGHT[b.urgency] || 0) - (PRIORITY_WEIGHT[a.urgency] || 0);
      if (dw !== 0) return dw;
      return String(a.created_at || "").localeCompare(String(b.created_at || ""));
    });

  const availableFor = (needKey) => {
    const specNames = {
      water: ["water"],
      food: ["food"],
      medicine: ["medical", "first-aid", "medicine"],
      blankets: ["blanket"],
      hygiene: ["hygiene"],
    }[needKey] || [];
    return ctx.inventory
      .filter((r) => specNames.some((n) => String(r.item_name || "").toLowerCase().includes(n)))
      .reduce((s, r) => s + Number(r.quantity || 0), 0);
  };

  const prioritized = [];
  const invalid = [];
  for (const order of orders) {
    const items = ctx.orderItems.filter((i) => i.order_id === order.id);
    const problems = [];
    if (!items.length) problems.push("order has no items");
    for (const item of items) {
      if (!(Number(item.quantity_needed) > 0)) problems.push(`"${item.item_name}" quantity must be > 0`);
      if (!normalizeNeedKey(item.item_name)) problems.push(`"${item.item_name}" is not a recognised supply category`);
    }
    if (problems.length) {
      invalid.push({ order_id: order.id, title: order.title, problems });
      continue;
    }
    let needed = 0;
    let coverable = 0;
    for (const item of items) {
      const remaining = Math.max(0, Number(item.quantity_needed) - Number(item.quantity_fulfilled || 0));
      needed += remaining;
      coverable += Math.min(remaining, availableFor(normalizeNeedKey(item.item_name)));
    }
    prioritized.push({
      order_id: order.id,
      title: order.title,
      urgency: order.urgency,
      status: order.status,
      units_remaining: needed,
      stock_coverable_units: coverable,
      recommendation:
        order.status === "FULFILLED" || order.status === "REJECTED"
          ? "Closed — no action."
          : coverable >= needed
            ? "Stock appears sufficient; safe to propose for approval."
            : "Stock insufficient for full order — propose what exists or replenish first.",
    });
  }

  out.output = {
    prioritized,
    invalid_orders: invalid,
    open_orders: prioritized.filter((p) => !["FULFILLED", "REJECTED"].includes(p.status)).length,
  };
  out.output_summary = `${prioritized.length} orders prioritised (${out.output.open_orders} open) · ${invalid.length} invalid`;
  out.status = invalid.length && !prioritized.length ? "FALLBACK" : "SUCCESS";
  return out;
}
