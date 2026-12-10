import { dbList, dbInsert, dbUpdate, logActivity } from "./store.js";

export const listOrders = () => dbList("relief_orders");
export const listOrderItems = () => dbList("relief_order_items", null);

export async function createOrder(order, items, actor) {
  const row = await dbInsert("relief_orders", order);
  for (const item of items) {
    await dbInsert("relief_order_items", {
      order_id: row.id,
      item_name: item.item_name,
      quantity_needed: Number(item.quantity_needed),
      quantity_fulfilled: Number(item.quantity_fulfilled || 0),
    });
  }
  await logActivity(actor, "Relief order created", "relief_order", row.id, row.title);
  return row;
}

export async function updateOrderStatus(id, status, actor) {
  const row = await dbUpdate("relief_orders", id, { status });
  await logActivity(actor, `Relief order → ${status}`, "relief_order", id, row.title);
  return row;
}

export function itemsForOrder(items, orderId) {
  return items.filter((i) => i.order_id === orderId);
}
