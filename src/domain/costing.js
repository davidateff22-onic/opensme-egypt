/**
 * Manufacturing cost calculator.
 *
 * A cost sheet describes ONE batch:
 * { id, name, finishedItemId?, outputQty, outputUnit, wastePct,
 *   materials: [{ itemId?, name, qty, unitCost }],   // unitCost piasters per material unit
 *   laborHours, laborRate,                          // rate piasters/hour
 *   overheadFixed,                                  // piasters per batch (rent, power share…)
 *   overheadPct,                                    // % of direct cost (materials + labor)
 *   packagingPerUnit,                               // piasters per good unit
 *   marginPct,                                      // target margin on SELLING price
 *   vatPct }
 */
import { validate, required, number, maxLength, ValidationError } from '../core/validation.js';
import { multiply, percentOf, roundHalfUp, sum } from '../core/money.js';

export const costSheetSchema = {
  name: [required(), maxLength(120)],
  outputQty: [required(), number({ min: 0.001 })],
  wastePct: [number({ min: 0, max: 99.9 })],
  laborHours: [number({ min: 0 })],
  laborRate: [number({ min: 0, integer: true })],
  overheadFixed: [number({ min: 0, integer: true })],
  overheadPct: [number({ min: 0, max: 1000 })],
  packagingPerUnit: [number({ min: 0, integer: true })],
  marginPct: [number({ min: 0, max: 95 })],
  vatPct: [number({ min: 0, max: 100 })],
};

const materialSchema = {
  name: [required(), maxLength(120)],
  qty: [required(), number({ min: 0 })],
  unitCost: [required(), number({ min: 0, integer: true })],
};

export function validateCostSheet(sheet) {
  const header = validate(sheet, costSheetSchema);
  if (!sheet.materials?.length) header.materials = 'validation.noMaterials';
  const materials = (sheet.materials ?? []).map((m) => validate(m, materialSchema));
  return { header, materials };
}

export function assertCostSheetValid(sheet) {
  const r = validateCostSheet(sheet);
  if (Object.keys(r.header).length || r.materials.some((m) => Object.keys(m).length)) {
    throw new ValidationError(r);
  }
}

/**
 * Calculate batch and unit costs plus a suggested selling price.
 * Prices are based on margin on selling price: price = cost / (1 - margin%).
 */
export function calcCost(sheet) {
  const n = (v) => Number(v) || 0;
  const materialLines = (sheet.materials ?? []).map((m) => ({ ...m, total: multiply(n(m.unitCost), n(m.qty)) }));
  const materialsCost = sum(materialLines.map((m) => m.total));
  const laborCost = multiply(n(sheet.laborRate), n(sheet.laborHours));
  const directCost = materialsCost + laborCost;
  const overheadCost = n(sheet.overheadFixed) + percentOf(directCost, n(sheet.overheadPct));

  const outputQty = n(sheet.outputQty);
  const goodUnits = outputQty * (1 - n(sheet.wastePct) / 100);
  const packagingCost = multiply(n(sheet.packagingPerUnit), goodUnits);
  const batchCost = directCost + overheadCost + packagingCost;

  const unitCost = goodUnits > 0 ? roundHalfUp(batchCost / goodUnits) : 0;
  const margin = n(sheet.marginPct);
  const unitPrice = margin < 100 ? roundHalfUp(unitCost / (1 - margin / 100)) : 0;
  const unitPriceWithVat = unitPrice + percentOf(unitPrice, n(sheet.vatPct));

  const pct = (part) => (batchCost > 0 ? (part / batchCost) * 100 : 0);
  return {
    materialLines,
    materialsCost,
    laborCost,
    overheadCost,
    packagingCost,
    batchCost,
    goodUnits: Math.round(goodUnits * 1000) / 1000,
    unitCost,
    unitPrice,
    unitPriceWithVat,
    unitProfit: unitPrice - unitCost,
    markupPct: unitCost > 0 ? ((unitPrice - unitCost) / unitCost) * 100 : 0,
    breakdown: [
      { key: 'materials', amount: materialsCost, pct: pct(materialsCost) },
      { key: 'labor', amount: laborCost, pct: pct(laborCost) },
      { key: 'overhead', amount: overheadCost, pct: pct(overheadCost) },
      { key: 'packaging', amount: packagingCost, pct: pct(packagingCost) },
    ],
  };
}

/**
 * Refresh material unit costs from current inventory average cost
 * (only for materials linked to an inventory item).
 */
export function syncMaterialCosts(sheet, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  return {
    ...sheet,
    materials: sheet.materials.map((m) =>
      m.itemId && byId.has(m.itemId) ? { ...m, unitCost: byId.get(m.itemId).avgCost } : m,
    ),
  };
}

/** Break-even units for a fixed monthly cost at the sheet's price. */
export function breakEvenUnits(fixedCostPerMonth, unitPrice, variableUnitCost) {
  const contribution = unitPrice - variableUnitCost;
  if (contribution <= 0) return Infinity;
  return Math.ceil(fixedCostPerMonth / contribution);
}
