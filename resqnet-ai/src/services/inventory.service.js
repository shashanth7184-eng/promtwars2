import { dbList, dbInsert, dbUpdate, dbRemove, logActivity } from "./store.js";

export const listInventory = () => dbList("inventory");

function normalize(data) {
  return {
    ...data,
    quantity: Number(data.quantity || 0),
    reorder_level: Number(data.reorder_level || 0),
    warehouse_lat: data.warehouse_lat === "" || data.warehouse_lat == null ? null : Number(data.warehouse_lat),
    warehouse_lng: data.warehouse_lng === "" || data.warehouse_lng == null ? null : Number(data.warehouse_lng),
  };
}

export async function createInventory(data, actor) {
  const row = await dbInsert("inventory", normalize(data));
  await logActivity(actor, "Inventory added", "inventory", row.id, `${row.item_name} (${row.quantity} ${row.unit})`);
  return row;
}

export async function updateInventory(id, data, actor) {
  const row = await dbUpdate("inventory", id, normalize(data));
  await logActivity(actor, "Inventory updated", "inventory", id, `${row.item_name} → ${row.quantity}`);
  return row;
}

export async function deleteInventory(id, actor) {
  await dbRemove("inventory", id);
  await logActivity(actor, "Inventory removed", "inventory", id, "");
}

export function isLowStock(row) {
  return Number(row.quantity) <= Number(row.reorder_level || 0);
}
