/**
 * Inventory domain: items, stock movements, valuation.
 * Pure functions — no storage, no DOM.
 *
 * Item shape:
 * { id, sku, name, type: 'raw'|'packaging'|'finished', unit,
 *   qty, avgCost (piasters/unit), salePrice (piasters/unit),
 *   reorderLevel, barcode, notes }
 *
 * Movement shape:
 * { id, itemId, date, type: 'in'|'out'|'adjust', qty, unitCost, ref, note }
 *   - 'in'     adds qty and re-averages cost (weighted average costing)
 *   - 'out'    removes qty at current average cost
 *   - 'adjust' sets the counted qty (stock-take); qty is the NEW on-hand amount
 */
import { validate, required, number, oneOf, maxLength, ValidationError } from '../core/validation.js';
import { roundHalfUp, multiply, sum } from '../core/money.js';

export const ITEM_TYPES = ['raw', 'packaging', 'finished'];
export const UNITS = ['kg', 'g', 'l', 'ml', 'pcs', 'box', 'bottle', 'jar', 'bag', 'ton'];
export const MOVEMENT_TYPES = ['in', 'out', 'adjust'];

const QTY_DECIMALS = 3;
export const roundQty = (q) => Math.round(q * 10 ** QTY_DECIMALS) / 10 ** QTY_DECIMALS;

export const itemSchema = {
  sku: [required(), maxLength(40)],
  name: [required(), maxLength(120)],
  type: [required(), oneOf(ITEM_TYPES)],
  unit: [required(), oneOf(UNITS)],
  avgCost: [number({ min: 0, integer: true })],
  salePrice: [number({ min: 0, integer: true })],
  reorderLevel: [number({ min: 0 })],
  barcode: [maxLength(48)],
};

export function validateItem(item, existingItems = []) {
  const errors = validate(item, itemSchema);
  const skuTaken = existingItems.some(
    (i) => i.id !== item.id && i.sku.trim().toLowerCase() === String(item.sku ?? '').trim().toLowerCase(),
  );
  if (!errors.sku && skuTaken) errors.sku = 'validation.duplicateSku';
  return errors;
}

export function createItem(fields) {
  return {
    qty: 0,
    avgCost: 0,
    salePrice: 0,
    reorderLevel: 0,
    barcode: '',
    notes: '',
    ...fields,
  };
}

export const movementSchema = {
  itemId: [required()],
  type: [required(), oneOf(MOVEMENT_TYPES)],
  qty: [required(), number({ min: 0 })],
  unitCost: [number({ min: 0, integer: true })],
};

/**
 * Apply a movement to an item and return the updated item.
 * Throws ValidationError for invalid input or insufficient stock.
 */
export function applyMovement(item, movement, { allowNegative = false } = {}) {
  const errors = validate(movement, movementSchema);
  if (movement.type !== 'adjust' && Number(movement.qty) === 0) errors.qty = 'validation.min';
  if (Object.keys(errors).length) throw new ValidationError(errors);

  const qty = Number(movement.qty);
  const next = { ...item };

  if (movement.type === 'in') {
    const unitCost = movement.unitCost ?? item.avgCost;
    const onHand = Math.max(item.qty, 0);
    const newQty = roundQty(item.qty + qty);
    // Weighted average: (existing value + incoming value) / new quantity.
    const totalValue = onHand * item.avgCost + qty * unitCost;
    const denom = onHand + qty;
    next.avgCost = denom > 0 ? roundHalfUp(totalValue / denom) : unitCost;
    next.qty = newQty;
  } else if (movement.type === 'out') {
    const newQty = roundQty(item.qty - qty);
    if (newQty < 0 && !allowNegative) {
      throw new ValidationError({ qty: 'validation.insufficientStock' }, `Insufficient stock for ${item.sku}`);
    }
    next.qty = newQty;
  } else {
    next.qty = roundQty(qty);
  }
  return next;
}

export function stockValue(item) {
  return multiply(item.avgCost, Math.max(item.qty, 0));
}

export function inventoryValue(items) {
  return sum(items.map(stockValue));
}

export function isLowStock(item) {
  return item.reorderLevel > 0 && item.qty <= item.reorderLevel;
}

export function lowStockItems(items) {
  return items.filter(isLowStock).sort((a, b) => a.qty / (a.reorderLevel || 1) - b.qty / (b.reorderLevel || 1));
}

/** Case-insensitive search by name, sku or barcode. */
export function searchItems(items, query = '', type = '') {
  const q = query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!type || i.type === type) &&
      (!q || [i.name, i.sku, i.barcode].some((f) => String(f ?? '').toLowerCase().includes(q))),
  );
}
