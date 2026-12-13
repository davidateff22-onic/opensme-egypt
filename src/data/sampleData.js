/**
 * Sample data for demos and manual testing.
 * ALL companies, people, numbers and addresses below are FICTIONAL.
 * The data is generated through the real actions, so it is always consistent
 * with the business rules (stock levels, invoice numbers, costs).
 */
import { createStore, memoryAdapter } from '../core/store.js';
import { toPiasters } from '../core/money.js';
import { today, addDays } from '../core/ids.js';
import * as A from '../domain/actions.js';
import { calcInvoice } from '../domain/invoices.js';

export function buildSampleState(refDate = today()) {
  const store = createStore(memoryAdapter());

  A.saveSettings(store, {
    companyName: 'Delta Green Workshop (fictional)',
    companyNameAr: 'ورشة الدلتا الخضراء (شركة وهمية)',
    taxId: '900111222',
    commercialRegister: 'CR-00000 (sample)',
    address: '12 Example Street, Industrial Zone, Sample City',
    phone: '+20 100 000 0000',
    email: 'hello@example.com',
    invoiceFooter: 'Bank: Sample Bank — IBAN EG00 0000 0000 0000 (example only)',
  });

  const customers = [
    { name: 'Sunrise Mini-Market (fictional)', taxId: '900333444', phone: '+20 111 000 0001', address: 'Sample City' },
    { name: 'Lotus Hotel Supplies (fictional)', taxId: '900555666', phone: '+20 122 000 0002', address: 'Example Town' },
    { name: 'Orchard Health Store (fictional)', phone: '+20 155 000 0003', address: 'Demo District' },
  ].map((c) => A.saveCustomer(store, c));

  const item = (f) => A.saveItem(store, f);
  const sesame = item({ sku: 'RM-SES', name: 'Sesame seeds / سمسم', type: 'raw', unit: 'kg', avgCost: toPiasters(85), qty: 400, reorderLevel: 150 });
  const flax = item({ sku: 'RM-FLX', name: 'Flax seeds / بذر كتان', type: 'raw', unit: 'kg', avgCost: toPiasters(60), qty: 90, reorderLevel: 100 });
  const bottle = item({ sku: 'PK-BTL250', name: 'Glass bottle 250 ml / زجاجة', type: 'packaging', unit: 'pcs', avgCost: toPiasters(9.5), qty: 1200, reorderLevel: 300 });
  const jar = item({ sku: 'PK-JAR500', name: 'Glass jar 500 g / برطمان', type: 'packaging', unit: 'pcs', avgCost: toPiasters(12), qty: 180, reorderLevel: 200 });
  const label = item({ sku: 'PK-LBL', name: 'Printed label / ملصق', type: 'packaging', unit: 'pcs', avgCost: toPiasters(1.25), qty: 3000, reorderLevel: 500 });
  const sesOil = item({ sku: 'FG-SES250', name: 'Cold-pressed sesame oil 250 ml / زيت سمسم', type: 'finished', unit: 'bottle', avgCost: toPiasters(78), salePrice: toPiasters(140), qty: 120, reorderLevel: 40, barcode: '200000000011' });
  const tahini = item({ sku: 'FG-TAH500', name: 'Tahini 500 g / طحينة', type: 'finished', unit: 'jar', avgCost: toPiasters(70), salePrice: toPiasters(125), qty: 25, reorderLevel: 30, barcode: '200000000028' });
  const flaxOil = item({ sku: 'FG-FLX250', name: 'Flaxseed oil 250 ml / زيت كتان', type: 'finished', unit: 'bottle', avgCost: toPiasters(66), salePrice: toPiasters(115), qty: 60, reorderLevel: 20, barcode: 'FG-FLX250' });

  const sesSheet = A.saveCostSheet(store, {
    name: 'Cold-pressed sesame oil 250 ml',
    finishedItemId: sesOil.id,
    outputQty: 100,
    outputUnit: 'bottle',
    wastePct: 3,
    materials: [
      { itemId: sesame.id, name: sesame.name, qty: 60, unitCost: sesame.avgCost },
      { itemId: bottle.id, name: bottle.name, qty: 100, unitCost: bottle.avgCost },
      { itemId: label.id, name: label.name, qty: 100, unitCost: label.avgCost },
    ],
    laborHours: 8,
    laborRate: toPiasters(45),
    overheadFixed: toPiasters(350),
    overheadPct: 5,
    packagingPerUnit: toPiasters(2),
    marginPct: 40,
    vatPct: 14,
  });
  A.saveCostSheet(store, {
    name: 'Tahini 500 g',
    finishedItemId: tahini.id,
    outputQty: 50,
    outputUnit: 'jar',
    wastePct: 2,
    materials: [
      { itemId: sesame.id, name: sesame.name, qty: 26, unitCost: sesame.avgCost },
      { itemId: jar.id, name: jar.name, qty: 50, unitCost: jar.avgCost },
      { itemId: label.id, name: label.name, qty: 50, unitCost: label.avgCost },
    ],
    laborHours: 5,
    laborRate: toPiasters(45),
    overheadFixed: toPiasters(200),
    overheadPct: 5,
    packagingPerUnit: 0,
    marginPct: 38,
    vatPct: 14,
  });

  // Six months of invoices so the dashboard has history.
  const plan = [
    [-150, 0, [[sesOil, 30], [tahini, 10]], true],
    [-120, 1, [[sesOil, 40]], true],
    [-95, 2, [[flaxOil, 12], [sesOil, 10]], true],
    [-70, 0, [[sesOil, 25], [tahini, 12]], true],
    [-45, 1, [[sesOil, 50]], 'partial'],
    [-20, 2, [[flaxOil, 15]], false],
    [-6, 0, [[sesOil, 18], [tahini, 6]], false],
  ];

  // Top up finished stock first so issuing never fails.
  A.recordMovement(store, { itemId: sesOil.id, type: 'in', qty: 200, unitCost: toPiasters(78), ref: 'opening', date: addDays(refDate, -160) });
  A.recordMovement(store, { itemId: tahini.id, type: 'in', qty: 40, unitCost: toPiasters(70), ref: 'opening', date: addDays(refDate, -160) });

  for (const [offset, custIdx, lines, paid] of plan) {
    const issueDate = addDays(refDate, offset);
    const inv = A.saveInvoice(store, {
      customerId: customers[custIdx].id,
      issueDate,
      dueDate: addDays(issueDate, 30),
      notes: '',
      lines: lines.map(([it, qty]) => ({
        itemId: it.id,
        description: it.name,
        qty,
        unitPrice: it.salePrice,
        discountPct: qty >= 40 ? 5 : 0,
        taxRate: 14,
      })),
    });
    const issued = A.issueInvoice(store, inv.id);
    if (paid) {
      const total = issued.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
      const amount = paid === 'partial' ? Math.round(total / 2) : null;
      A.addPayment(store, inv.id, {
        date: addDays(issueDate, 10),
        amount: amount ?? calcInvoice(store.state.invoices.find((i) => i.id === inv.id)).balance,
        method: custIdx === 1 ? 'bank' : 'instapay',
      });
    }
  }

  // One draft invoice.
  A.saveInvoice(store, {
    customerId: customers[1].id,
    issueDate: refDate,
    dueDate: addDays(refDate, 30),
    lines: [{ itemId: '', description: 'Custom gift box packing service', qty: 1, unitPrice: toPiasters(500), discountPct: 0, taxRate: 14 }],
  });

  // Production: one completed, one planned.
  const po1 = A.createProductionOrder(store, { costSheetId: sesSheet.id, plannedQty: 100, plannedDate: addDays(refDate, -30) });
  A.startProduction(store, po1.id, addDays(refDate, -30));
  A.completeProduction(store, po1.id, 96, addDays(refDate, -29));
  A.createProductionOrder(store, { costSheetId: sesSheet.id, plannedQty: 200, plannedDate: addDays(refDate, 5) });

  return store.state;
}
