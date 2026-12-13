/**
 * Production orders.
 *
 * { id, number, costSheetId, plannedQty, actualQty, status,
 *   plannedDate, startedAt, completedAt, notes }
 *
 * Status flow: planned -> in_progress -> completed
 *              planned|in_progress -> cancelled
 */
import { validate, required, number, isoDate, maxLength } from '../core/validation.js';
import { roundQty } from './inventory.js';

export const PO_STATUSES = ['planned', 'in_progress', 'completed', 'cancelled'];

const TRANSITIONS = {
  planned: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const productionSchema = {
  costSheetId: [required()],
  plannedQty: [required(), number({ min: 0.001 })],
  plannedDate: [isoDate()],
  notes: [maxLength(500)],
};

export function validateProductionOrder(order) {
  return validate(order, productionSchema);
}

/**
 * Materials needed for an order: cost-sheet quantities scaled by
 * plannedQty / sheet.outputQty (the sheet describes one batch).
 * Returns [{ itemId, name, required, available, shortage }]
 */
export function materialRequirements(order, sheet, items) {
  const factor = Number(order.plannedQty) / Number(sheet.outputQty);
  const byId = new Map(items.map((i) => [i.id, i]));
  return sheet.materials.map((m) => {
    const requiredQty = roundQty(Number(m.qty) * factor);
    const item = m.itemId ? byId.get(m.itemId) : null;
    const available = item ? item.qty : null;
    return {
      itemId: m.itemId || null,
      name: item?.name ?? m.name,
      unit: item?.unit ?? '',
      required: requiredQty,
      available,
      shortage: available === null ? 0 : Math.max(0, roundQty(requiredQty - available)),
    };
  });
}

export function hasShortages(requirements) {
  return requirements.some((r) => r.shortage > 0);
}
