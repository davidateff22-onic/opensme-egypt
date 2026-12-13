/**
 * Application use-cases. Each action runs inside a store transaction so that
 * it either fully succeeds or leaves the state untouched.
 * This is the only layer that combines several domain modules.
 */
import { newId, docNumber, today } from '../core/ids.js';
import { nextSeq } from '../core/store.js';
import { validate, required, maxLength, email, egyptTaxId, number, isoDate, ValidationError } from '../core/validation.js';
import { applyMovement, createItem, validateItem, roundQty } from './inventory.js';
import { assertInvoiceValid, calcInvoice, paymentStatus } from './invoices.js';
import { assertCostSheetValid, calcCost, syncMaterialCosts } from './costing.js';
import { canTransition, materialRequirements, hasShortages, validateProductionOrder } from './production.js';
import { roundHalfUp } from '../core/money.js';

const fail = (errors, msg) => {
  throw new ValidationError(errors, msg);
};

const find = (list, id, label) => {
  const found = list.find((x) => x.id === id);
  if (!found) fail({ id: 'validation.notFound' }, `${label} not found: ${id}`);
  return found;
};

/* ---------- Settings ---------- */

const settingsSchema = {
  companyName: [maxLength(120)],
  taxId: [egyptTaxId()],
  email: [email()],
  invoicePrefix: [required(), maxLength(10)],
  defaultVat: [required(), number({ min: 0, max: 100 })],
  paymentTermsDays: [number({ min: 0, max: 365, integer: true })],
};

export function saveSettings(store, patch) {
  return store.transaction((s) => {
    const next = { ...s.settings, ...patch };
    const errors = validate(next, settingsSchema);
    if (Object.keys(errors).length) fail(errors);
    s.settings = next;
    return next;
  });
}

/* ---------- Customers ---------- */

const customerSchema = {
  name: [required(), maxLength(120)],
  taxId: [egyptTaxId()],
  email: [email()],
  phone: [maxLength(30)],
  address: [maxLength(300)],
};

export function saveCustomer(store, data) {
  return store.transaction((s) => {
    const errors = validate(data, customerSchema);
    if (Object.keys(errors).length) fail(errors);
    if (data.id) {
      const idx = s.customers.findIndex((c) => c.id === data.id);
      if (idx < 0) fail({ id: 'validation.notFound' });
      s.customers[idx] = { ...s.customers[idx], ...data };
      return s.customers[idx];
    }
    const customer = { ...data, id: newId('cus') };
    s.customers.push(customer);
    return customer;
  });
}

export function deleteCustomer(store, id) {
  return store.transaction((s) => {
    if (s.invoices.some((i) => i.customerId === id)) fail({ id: 'validation.inUse' });
    s.customers = s.customers.filter((c) => c.id !== id);
  });
}

/* ---------- Inventory ---------- */

export function saveItem(store, data) {
  return store.transaction((s) => {
    const errors = validateItem(data, s.items);
    if (Object.keys(errors).length) fail(errors);
    if (data.id) {
      const idx = s.items.findIndex((i) => i.id === data.id);
      if (idx < 0) fail({ id: 'validation.notFound' });
      // qty only changes through movements
      const { qty: _ignored, ...rest } = data;
      s.items[idx] = { ...s.items[idx], ...rest };
      return s.items[idx];
    }
    const { qty: openingQty = 0, ...rest } = data;
    const item = createItem({ ...rest, id: newId('itm'), qty: 0 });
    s.items.push(item);
    if (Number(openingQty) > 0) {
      pushMovement(s, item.id, { type: 'in', qty: Number(openingQty), unitCost: item.avgCost, ref: 'opening' });
    }
    return s.items.find((i) => i.id === item.id);
  });
}

export function deleteItem(store, id) {
  return store.transaction((s) => {
    const used =
      s.invoices.some((inv) => inv.lines.some((l) => l.itemId === id)) ||
      s.costSheets.some((c) => c.finishedItemId === id || c.materials.some((m) => m.itemId === id));
    if (used) fail({ id: 'validation.inUse' });
    s.items = s.items.filter((i) => i.id !== id);
    s.movements = s.movements.filter((m) => m.itemId !== id);
  });
}

/** Mutates draft state: applies a movement and logs it. */
function pushMovement(s, itemId, { type, qty, unitCost, ref = '', note = '', date = today() }) {
  const idx = s.items.findIndex((i) => i.id === itemId);
  if (idx < 0) fail({ itemId: 'validation.notFound' });
  const item = s.items[idx];
  const cost = unitCost ?? item.avgCost;
  s.items[idx] = applyMovement(item, { itemId, type, qty, unitCost: cost }, {
    allowNegative: s.settings.allowNegativeStock,
  });
  const movement = { id: newId('mov'), itemId, date, type, qty: roundQty(Number(qty)), unitCost: cost, ref, note };
  s.movements.push(movement);
  return movement;
}

export function recordMovement(store, data) {
  const errors = validate(data, { itemId: [required()], date: [isoDate()], note: [maxLength(200)] });
  if (Object.keys(errors).length) fail(errors);
  return store.transaction((s) => pushMovement(s, data.itemId, data));
}

/* ---------- Invoices ---------- */

export function saveInvoice(store, data) {
  return store.transaction((s) => {
    assertInvoiceValid(data);
    find(s.customers, data.customerId, 'Customer');
    if (data.id) {
      const idx = s.invoices.findIndex((i) => i.id === data.id);
      if (idx < 0) fail({ id: 'validation.notFound' });
      if (s.invoices[idx].status !== 'draft') fail({ status: 'validation.notDraft' });
      s.invoices[idx] = { ...s.invoices[idx], ...data, status: 'draft' };
      return s.invoices[idx];
    }
    const invoice = { payments: [], ...data, id: newId('inv'), number: '', status: 'draft', createdAt: today() };
    s.invoices.push(invoice);
    return invoice;
  });
}

/** Aggregate quantities per inventory item for the stock-linked lines. */
function stockLines(invoice) {
  const map = new Map();
  for (const l of invoice.lines) {
    if (l.itemId) map.set(l.itemId, (map.get(l.itemId) ?? 0) + Number(l.qty));
  }
  return [...map.entries()];
}

export function issueInvoice(store, id) {
  return store.transaction((s) => {
    const inv = find(s.invoices, id, 'Invoice');
    if (inv.status !== 'draft') fail({ status: 'validation.notDraft' });
    assertInvoiceValid(inv);
    const year = inv.issueDate.slice(0, 4);
    inv.number = docNumber(s.settings.invoicePrefix, year, nextSeq(s, `inv-${s.settings.invoicePrefix}`, year));
    inv.status = 'issued';
    inv.stockDeducted = false;
    if (s.settings.deductStockOnIssue) {
      for (const [itemId, qty] of stockLines(inv)) {
        pushMovement(s, itemId, { type: 'out', qty, ref: inv.number, date: inv.issueDate });
      }
      inv.stockDeducted = true;
    }
    return inv;
  });
}

const paymentSchema = {
  amount: [required(), number({ min: 1, integer: true })],
  date: [required(), isoDate()],
  method: [maxLength(40)],
};

export function addPayment(store, id, payment) {
  return store.transaction((s) => {
    const inv = find(s.invoices, id, 'Invoice');
    if (!['issued', 'partial'].includes(inv.status)) fail({ status: 'validation.notPayable' });
    const errors = validate(payment, paymentSchema);
    if (Object.keys(errors).length) fail(errors);
    const { balance } = calcInvoice(inv);
    if (Number(payment.amount) > balance) fail({ amount: 'validation.overpayment' });
    inv.payments.push({ id: newId('pay'), method: 'cash', ...payment, amount: Number(payment.amount) });
    inv.status = paymentStatus(inv);
    return inv;
  });
}

export function cancelInvoice(store, id) {
  return store.transaction((s) => {
    const inv = find(s.invoices, id, 'Invoice');
    if (inv.status !== 'issued') fail({ status: 'validation.notCancellable' });
    if (inv.stockDeducted) {
      // Return goods at the cost they left with.
      for (const [itemId] of stockLines(inv)) {
        const outs = s.movements.filter((m) => m.ref === inv.number && m.itemId === itemId && m.type === 'out');
        for (const m of outs) {
          pushMovement(s, itemId, { type: 'in', qty: m.qty, unitCost: m.unitCost, ref: inv.number, note: 'cancel' });
        }
      }
    }
    inv.status = 'cancelled';
    return inv;
  });
}

export function deleteInvoice(store, id) {
  return store.transaction((s) => {
    const inv = find(s.invoices, id, 'Invoice');
    if (inv.status !== 'draft') fail({ status: 'validation.notDraft' });
    s.invoices = s.invoices.filter((i) => i.id !== id);
  });
}

export function duplicateInvoice(store, id) {
  return store.transaction((s) => {
    const src = find(s.invoices, id, 'Invoice');
    const copy = {
      ...structuredClone(src),
      id: newId('inv'),
      number: '',
      status: 'draft',
      payments: [],
      stockDeducted: false,
      issueDate: today(),
      createdAt: today(),
    };
    s.invoices.push(copy);
    return copy;
  });
}

/* ---------- Cost sheets ---------- */

export function saveCostSheet(store, data) {
  return store.transaction((s) => {
    assertCostSheetValid(data);
    if (data.id) {
      const idx = s.costSheets.findIndex((c) => c.id === data.id);
      if (idx < 0) fail({ id: 'validation.notFound' });
      s.costSheets[idx] = { ...s.costSheets[idx], ...data };
      return s.costSheets[idx];
    }
    const sheet = { ...data, id: newId('cst') };
    s.costSheets.push(sheet);
    return sheet;
  });
}

export function deleteCostSheet(store, id) {
  return store.transaction((s) => {
    if (s.productionOrders.some((p) => p.costSheetId === id && ['planned', 'in_progress'].includes(p.status))) {
      fail({ id: 'validation.inUse' });
    }
    s.costSheets = s.costSheets.filter((c) => c.id !== id);
  });
}

/* ---------- Production ---------- */

export function createProductionOrder(store, data) {
  return store.transaction((s) => {
    const errors = validateProductionOrder(data);
    if (Object.keys(errors).length) fail(errors);
    find(s.costSheets, data.costSheetId, 'Cost sheet');
    const year = (data.plannedDate || today()).slice(0, 4);
    const order = {
      notes: '',
      ...data,
      plannedQty: Number(data.plannedQty),
      id: newId('po'),
      number: docNumber(s.settings.productionPrefix, year, nextSeq(s, 'po', year)),
      status: 'planned',
      createdAt: today(),
    };
    s.productionOrders.push(order);
    return order;
  });
}

/** Start: checks stock, consumes linked materials, snapshots the planned cost. */
export function startProduction(store, id, date = today()) {
  return store.transaction((s) => {
    const order = find(s.productionOrders, id, 'Production order');
    if (!canTransition(order.status, 'in_progress')) fail({ status: 'validation.badTransition' });
    const sheet = find(s.costSheets, order.costSheetId, 'Cost sheet');
    const reqs = materialRequirements(order, sheet, s.items);
    if (hasShortages(reqs) && !s.settings.allowNegativeStock) fail({ materials: 'validation.insufficientStock' });

    const synced = syncMaterialCosts(sheet, s.items);
    const factor = order.plannedQty / Number(sheet.outputQty);
    order.plannedCost = roundHalfUp(calcCost(synced).batchCost * factor);
    order.expectedGoodQty = roundQty(calcCost(synced).goodUnits * factor);

    for (const r of reqs) {
      if (r.itemId && r.required > 0) {
        pushMovement(s, r.itemId, { type: 'out', qty: r.required, ref: order.number, date });
      }
    }
    order.status = 'in_progress';
    order.startedAt = date;
    return order;
  });
}

/** Complete: receives finished goods at (planned batch cost / actual good qty). */
export function completeProduction(store, id, actualQty, date = today()) {
  return store.transaction((s) => {
    const order = find(s.productionOrders, id, 'Production order');
    if (!canTransition(order.status, 'completed')) fail({ status: 'validation.badTransition' });
    const errors = validate({ actualQty }, { actualQty: [required(), number({ min: 0.001 })] });
    if (Object.keys(errors).length) fail(errors);
    const sheet = find(s.costSheets, order.costSheetId, 'Cost sheet');
    const qty = Number(actualQty);
    order.actualQty = qty;
    order.actualUnitCost = roundHalfUp(order.plannedCost / qty);
    if (sheet.finishedItemId && s.items.some((i) => i.id === sheet.finishedItemId)) {
      pushMovement(s, sheet.finishedItemId, {
        type: 'in',
        qty,
        unitCost: order.actualUnitCost,
        ref: order.number,
        date,
      });
    }
    order.status = 'completed';
    order.completedAt = date;
    return order;
  });
}

export function cancelProduction(store, id) {
  return store.transaction((s) => {
    const order = find(s.productionOrders, id, 'Production order');
    if (!canTransition(order.status, 'cancelled')) fail({ status: 'validation.badTransition' });
    if (order.status === 'in_progress') {
      for (const m of s.movements.filter((mv) => mv.ref === order.number && mv.type === 'out')) {
        pushMovement(s, m.itemId, { type: 'in', qty: m.qty, unitCost: m.unitCost, ref: order.number, note: 'cancel' });
      }
    }
    order.status = 'cancelled';
    return order;
  });
}
