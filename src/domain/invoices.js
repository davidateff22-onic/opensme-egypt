/**
 * Invoicing domain: line and document totals, status rules, validation.
 *
 * Invoice shape:
 * { id, number, customerId, issueDate, dueDate, status, notes,
 *   lines: [{ itemId?, description, qty, unitPrice, discountPct, taxRate }],
 *   payments: [{ id, date, amount, method }] }
 *
 * Money fields are integer piasters. taxRate is a percentage per line,
 * defaulting to Egypt's standard 14% VAT (configurable in settings).
 */
import { validate, required, number, isoDate, maxLength, ValidationError } from '../core/validation.js';
import { multiply, percentOf, sum } from '../core/money.js';

export const STATUSES = ['draft', 'issued', 'partial', 'paid', 'cancelled'];
export const DEFAULT_VAT = 14;

export function calcLine(line) {
  const qty = Number(line.qty) || 0;
  const unitPrice = Number(line.unitPrice) || 0;
  const gross = multiply(unitPrice, qty);
  const discount = percentOf(gross, Number(line.discountPct) || 0);
  const net = gross - discount;
  const tax = percentOf(net, Number(line.taxRate) || 0);
  return { gross, discount, net, tax, total: net + tax };
}

export function calcInvoice(invoice) {
  const lines = (invoice.lines ?? []).map((l) => ({ ...l, ...calcLine(l) }));
  const subtotal = sum(lines.map((l) => l.gross));
  const discountTotal = sum(lines.map((l) => l.discount));
  const netTotal = sum(lines.map((l) => l.net));
  const taxTotal = sum(lines.map((l) => l.tax));
  const grandTotal = netTotal + taxTotal;
  const paid = sum((invoice.payments ?? []).map((p) => p.amount));
  return {
    lines,
    subtotal,
    discountTotal,
    netTotal,
    taxTotal,
    grandTotal,
    paid,
    balance: grandTotal - paid,
    // Tax summary grouped by rate, as printed at the bottom of Egyptian tax invoices.
    taxByRate: Object.entries(
      lines.reduce((acc, l) => {
        const k = String(Number(l.taxRate) || 0);
        acc[k] = acc[k] ?? { base: 0, tax: 0 };
        acc[k].base += l.net;
        acc[k].tax += l.tax;
        return acc;
      }, {}),
    ).map(([rate, v]) => ({ rate: Number(rate), ...v })),
  };
}

const headerSchema = {
  customerId: [required()],
  issueDate: [required(), isoDate()],
  dueDate: [isoDate()],
  notes: [maxLength(1000)],
};

const lineSchema = {
  description: [required(), maxLength(200)],
  qty: [required(), number({ min: 0.001 })],
  unitPrice: [required(), number({ min: 0, integer: true })],
  discountPct: [number({ min: 0, max: 100 })],
  taxRate: [number({ min: 0, max: 100 })],
};

/** Returns { header: {...}, lines: [{...}|null] } — empty objects when valid. */
export function validateInvoice(invoice) {
  const header = validate(invoice, headerSchema);
  if (!header.dueDate && invoice.dueDate && invoice.issueDate && invoice.dueDate < invoice.issueDate) {
    header.dueDate = 'validation.dueBeforeIssue';
  }
  if (!invoice.lines?.length) header.lines = 'validation.noLines';
  const lines = (invoice.lines ?? []).map((l) => validate(l, lineSchema));
  return { header, lines };
}

export function isInvoiceValid(result) {
  return !Object.keys(result.header).length && result.lines.every((e) => !Object.keys(e).length);
}

export function assertInvoiceValid(invoice) {
  const result = validateInvoice(invoice);
  if (!isInvoiceValid(result)) throw new ValidationError(result);
}

/** Derive status from payments for issued invoices. */
export function paymentStatus(invoice) {
  if (invoice.status === 'draft' || invoice.status === 'cancelled') return invoice.status;
  const { grandTotal, paid } = calcInvoice(invoice);
  if (paid <= 0) return 'issued';
  return paid >= grandTotal ? 'paid' : 'partial';
}

export function isOverdue(invoice, onDate) {
  return ['issued', 'partial'].includes(invoice.status) && !!invoice.dueDate && invoice.dueDate < onDate;
}

export function emptyLine(taxRate = DEFAULT_VAT) {
  return { itemId: '', description: '', qty: 1, unitPrice: 0, discountPct: 0, taxRate };
}

/** Totals of issued (non-draft, non-cancelled) invoices per YYYY-MM. */
export function salesByMonth(invoices, months) {
  const totals = Object.fromEntries(months.map((m) => [m, 0]));
  for (const inv of invoices) {
    if (inv.status === 'draft' || inv.status === 'cancelled') continue;
    const m = inv.issueDate.slice(0, 7);
    if (m in totals) totals[m] += calcInvoice(inv).grandTotal;
  }
  return months.map((m) => ({ month: m, total: totals[m] }));
}

export function receivables(invoices) {
  return sum(
    invoices.filter((i) => ['issued', 'partial'].includes(i.status)).map((i) => calcInvoice(i).balance),
  );
}
