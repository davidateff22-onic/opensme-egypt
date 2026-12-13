import { h, download, formData } from '../dom.js';
import { button, linkButton, pageHeader, table, emptyState, field, readMoney, modal, attempt } from '../components.js';
import { ITEM_TYPES, UNITS, isLowStock, searchItems, stockValue, MOVEMENT_TYPES } from '../../domain/inventory.js';
import * as A from '../../domain/actions.js';
import { toPounds } from '../../core/money.js';
import { today } from '../../core/ids.js';
import { buildXlsx, XLSX_MIME } from '../../lib/xlsx.js';
import { barcodeSvg, ean13CheckDigit } from '../../lib/barcode.js';

/**
 * Internal barcode in the GS1 "restricted circulation" range (prefix 2),
 * meant for in-house use. Retail chains require a licensed GS1 Egypt (622) code.
 */
export function internalEan(seed = Date.now()) {
  const body = `2${String(seed).replace(/\D/g, '').slice(-11).padStart(11, '0')}`;
  return body + ean13CheckDigit(body);
}

const unitLabel = (t, u) => t(`unit.${u}`);

/* ---------------- List ---------------- */

export function inventoryListView(ctx) {
  const { t, i18n, state } = ctx;
  let query = '';
  let type = '';
  let lowOnly = ctx.query.low === '1';
  const host = h('div');

  const rows = () => searchItems(state.items, query, type).filter((i) => !lowOnly || isLowStock(i)).sort((a, b) => a.sku.localeCompare(b.sku));

  const draw = () => {
    const list = rows();
    host.replaceChildren(
      list.length
        ? table(
            [
              { label: t('common.sku'), render: (i) => h('span', { class: 'mono' }, i.sku) },
              { label: t('common.name'), render: (i) => i.name },
              { label: t('common.type'), render: (i) => t(`itemType.${i.type}`) },
              { label: t('inventory.onHand'), num: true, render: (i) => h('span', {}, `${i18n.num(i.qty)} ${unitLabel(t, i.unit)}`, isLowStock(i) ? h('span', { class: 'badge badge-low' }, t('inventory.low')) : null) },
              { label: t('inventory.avgCost'), num: true, render: (i) => i18n.money(i.avgCost) },
              { label: t('inventory.value'), num: true, render: (i) => i18n.money(stockValue(i)) },
            ],
            list,
            { onRowClick: (i) => ctx.navigate(`#/inventory/${i.id}`), rowClass: (i) => (isLowStock(i) ? 'row-warn' : '') },
          )
        : emptyState(t('inventory.empty'), linkButton(t('inventory.newItem'), '#/inventory/new', { variant: 'primary', iconName: 'plus' })),
    );
  };

  const exportXlsx = () => {
    const head = [t('common.sku'), t('common.name'), t('common.type'), t('common.unit'), t('inventory.onHand'), t('inventory.avgCost'), t('inventory.value'), t('inventory.salePrice'), t('inventory.reorderLevel'), t('common.barcode')];
    const data = rows().map((i) => [i.sku, i.name, t(`itemType.${i.type}`), unitLabel(t, i.unit), i.qty, toPounds(i.avgCost), toPounds(stockValue(i)), toPounds(i.salePrice), i.reorderLevel, i.barcode]);
    const moves = state.movements.map((m) => {
      const it = state.items.find((i) => i.id === m.itemId);
      return [m.date, it?.sku ?? '', it?.name ?? '', t(`inventory.mvShort.${m.type}`), m.qty, toPounds(m.unitCost), m.ref, m.note];
    });
    const mHead = [t('common.date'), t('common.sku'), t('common.name'), t('inventory.movementType'), t('common.qty'), t('inventory.unitCost'), t('inventory.ref'), t('common.notes')];
    const rtl = i18n.dir === 'rtl';
    download(`inventory-${today()}.xlsx`, buildXlsx([
      { name: t('inventory.title'), rtl, rows: [head, ...data] },
      { name: t('inventory.movements'), rtl, rows: [mHead, ...moves] },
    ]), XLSX_MIME);
  };

  draw();
  return h(
    'div',
    { class: 'page' },
    pageHeader(t('inventory.title'), button(t('common.exportExcel'), { iconName: 'excel', onclick: exportXlsx }), linkButton(t('inventory.newItem'), '#/inventory/new', { variant: 'primary', iconName: 'plus' })),
    h(
      'div',
      { class: 'toolbar' },
      h('input', { type: 'search', placeholder: `${t('common.search')} (${t('common.name')}, ${t('common.sku')}, ${t('common.barcode')})`, 'aria-label': t('common.search'), oninput: (e) => { query = e.target.value; draw(); } }),
      h('select', { 'aria-label': t('common.type'), onchange: (e) => { type = e.target.value; draw(); } },
        h('option', { value: '' }, t('common.all')), ITEM_TYPES.map((ty) => h('option', { value: ty }, t(`itemType.${ty}`)))),
      h('label', { class: 'field-check' }, h('input', { type: 'checkbox', checked: lowOnly, onchange: (e) => { lowOnly = e.target.checked; draw(); } }), h('span', {}, t('dashboard.lowStock'))),
    ),
    host,
  );
}

/* ---------------- Edit ---------------- */

export function itemEditView(ctx, params) {
  const { t, state } = ctx;
  const item = params.id ? state.items.find((i) => i.id === params.id) : null;
  const v = item ?? { sku: '', name: '', type: ctx.query.type || 'raw', unit: 'kg', avgCost: '', salePrice: '', reorderLevel: '', barcode: '', notes: '' };

  const barcodeInput = field({ label: t('common.barcode'), name: 'barcode', value: v.barcode, hint: t('inventory.barcodeHint') });
  const preview = h('div', { class: 'barcode-preview' });
  const drawPreview = () => {
    const code = barcodeInput.querySelector('input').value.trim();
    try {
      preview.innerHTML = code ? barcodeSvg(code, { height: 50, moduleWidth: 1.6 }) : '';
    } catch {
      preview.textContent = t('validation.invalid');
    }
  };
  barcodeInput.querySelector('input').addEventListener('input', drawPreview);
  barcodeInput.append(
    button(t('inventory.generateBarcode'), {
      iconName: 'barcode',
      onclick: () => {
        barcodeInput.querySelector('input').value = internalEan();
        drawPreview();
      },
    }),
  );

  const form = h(
    'form',
    { class: 'form', novalidate: true },
    h(
      'div',
      { class: 'form-grid' },
      field({ label: t('common.sku'), name: 'sku', value: v.sku, required: true }),
      field({ label: t('common.name'), name: 'name', value: v.name, required: true, wide: true }),
      field({ label: t('common.type'), name: 'type', type: 'select', value: v.type, options: ITEM_TYPES.map((x) => ({ value: x, label: t(`itemType.${x}`) })) }),
      field({ label: t('common.unit'), name: 'unit', type: 'select', value: v.unit, options: UNITS.map((u) => ({ value: u, label: t(`unit.${u}`) })) }),
      item ? null : field({ label: t('inventory.openingQty'), name: 'qty', type: 'number', value: '', attrs: { min: 0 } }),
      field({ label: `${t('inventory.avgCost')} (${t('common.egp')})`, name: 'avgCost', type: 'money', value: v.avgCost }),
      field({ label: `${t('inventory.salePrice')} (${t('common.egp')})`, name: 'salePrice', type: 'money', value: v.salePrice }),
      field({ label: t('inventory.reorderLevel'), name: 'reorderLevel', type: 'number', value: v.reorderLevel, attrs: { min: 0 } }),
      barcodeInput,
      preview,
      field({ label: t('common.notes'), name: 'notes', type: 'textarea', value: v.notes, wide: true }),
    ),
    h('div', { class: 'sticky-actions' },
      linkButton(t('common.cancel'), item ? `#/inventory/${item.id}` : '#/inventory', { variant: 'ghost' }),
      button(t('common.save'), { variant: 'primary', type: 'submit' })),
  );
  drawPreview();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(form);
    const data = {
      ...(item ? { id: item.id } : {}),
      sku: d.sku.trim(),
      name: d.name.trim(),
      type: d.type,
      unit: d.unit,
      avgCost: readMoney(d.avgCost) || 0,
      salePrice: readMoney(d.salePrice) || 0,
      reorderLevel: d.reorderLevel === '' ? 0 : Number(d.reorderLevel),
      barcode: d.barcode.trim(),
      notes: d.notes,
      ...(item ? {} : { qty: d.qty === '' ? 0 : Number(d.qty) }),
    };
    const saved = attempt(ctx, () => A.saveItem(ctx.store, data), form);
    if (saved) {
      ctx.toast(t('common.saved'));
      ctx.navigate(`#/inventory/${saved.id}`);
    }
  });

  return h('div', { class: 'page' }, pageHeader(item ? t('inventory.editItem') : t('inventory.newItem')), form);
}

/* ---------------- Detail ---------------- */

export function itemDetailView(ctx, params) {
  const { t, i18n, state } = ctx;
  const item = state.items.find((i) => i.id === params.id);
  if (!item) return emptyState(t('validation.notFound'), linkButton(t('common.back'), '#/inventory'));
  const moves = state.movements.filter((m) => m.itemId === item.id).slice().reverse();

  const moveDialog = () => {
    const form = h(
      'form',
      { class: 'form', novalidate: true },
      h('div', { class: 'form-grid' },
        field({ label: t('inventory.movementType'), name: 'type', type: 'select', value: 'in', options: MOVEMENT_TYPES.map((m) => ({ value: m, label: t(`inventory.mv.${m}`) })) }),
        field({ label: `${t('common.qty')} (${unitLabel(t, item.unit)})`, name: 'qty', type: 'number', required: true, attrs: { min: 0 }, hint: t('inventory.qtyAdjustHint') }),
        field({ label: t('inventory.unitCost'), name: 'unitCost', type: 'money', value: item.avgCost }),
        field({ label: t('common.date'), name: 'date', type: 'date', value: today() }),
        field({ label: t('inventory.ref'), name: 'ref' }),
        field({ label: t('common.notes'), name: 'note' }),
      ),
      h('div', { class: 'dialog-actions' }, button(t('common.save'), { variant: 'primary', type: 'submit' })),
    );
    const m = modal(t('inventory.move'), form, { t });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = formData(form);
      const data = { itemId: item.id, type: d.type, qty: d.qty === '' ? '' : Number(d.qty), date: d.date || today(), ref: d.ref, note: d.note };
      if (d.type === 'in') data.unitCost = readMoney(d.unitCost) || 0;
      if (attempt(ctx, () => A.recordMovement(ctx.store, data), form)) {
        m.close();
        ctx.toast(t('inventory.moved'));
        ctx.refresh();
      }
    });
  };

  const info = (label, value) => [h('dt', {}, label), h('dd', {}, value)];

  return h(
    'div',
    { class: 'page' },
    h('a', { href: '#/inventory', class: 'back' }, t('common.back')),
    pageHeader(item.name,
      linkButton(t('common.edit'), `#/inventory/${item.id}/edit`),
      button(t('common.delete'), {
        variant: 'ghost', iconName: 'trash',
        onclick: async () => {
          if (!(await ctx.confirm(t('common.confirmDelete', { name: item.name }), { danger: true, okLabel: t('common.delete') }))) return;
          attempt(ctx, () => A.deleteItem(ctx.store, item.id));
          if (!ctx.state.items.some((i) => i.id === item.id)) {
            ctx.toast(t('common.deleted'));
            ctx.navigate('#/inventory');
          }
        },
      }),
      button(t('inventory.move'), { variant: 'primary', onclick: moveDialog }),
    ),
    h(
      'div',
      { class: 'grid-2' },
      h('section', { class: 'panel' },
        h('dl', { class: 'facts' },
          info(t('common.sku'), h('span', { class: 'mono' }, item.sku)),
          info(t('common.type'), t(`itemType.${item.type}`)),
          info(t('inventory.onHand'), h('strong', { class: isLowStock(item) ? 'text-warn' : '' }, `${i18n.num(item.qty)} ${unitLabel(t, item.unit)}`)),
          info(t('inventory.reorderLevel'), i18n.num(item.reorderLevel)),
          info(t('inventory.avgCost'), i18n.money(item.avgCost)),
          info(t('inventory.salePrice'), item.salePrice ? i18n.money(item.salePrice) : '—'),
          info(t('inventory.value'), i18n.money(stockValue(item))),
        ),
        item.notes ? h('p', { class: 'muted' }, item.notes) : null,
      ),
      h('section', { class: 'panel barcode-panel' },
        h('h2', {}, t('common.barcode')),
        item.barcode || item.sku
          ? h('div', { class: 'barcode-preview', html: safeBarcode(item.barcode || item.sku) })
          : null,
        linkButton(t('inventory.labels'), `#/inventory/${item.id}/labels`, { iconName: 'barcode' }),
      ),
    ),
    h('section', { class: 'panel' },
      h('h2', {}, t('inventory.movements')),
      moves.length
        ? table([
            { label: t('common.date'), render: (m) => i18n.date(m.date) },
            { label: t('inventory.movementType'), render: (m) => h('span', { class: `mv mv-${m.type}` }, t(`inventory.mvShort.${m.type}`)) },
            { label: t('common.qty'), num: true, render: (m) => `${m.type === 'out' ? '−' : m.type === 'in' ? '+' : '='}${i18n.num(m.qty)}` },
            { label: t('inventory.unitCost'), num: true, render: (m) => i18n.money(m.unitCost) },
            { label: t('inventory.ref'), render: (m) => m.ref || '—' },
            { label: t('common.notes'), render: (m) => m.note || '' },
          ], moves)
        : h('p', { class: 'muted' }, t('inventory.noMovements')),
    ),
  );
}

function safeBarcode(code) {
  try {
    return barcodeSvg(code, { height: 60, moduleWidth: 2 });
  } catch {
    return '';
  }
}

/* ---------------- Labels ---------------- */

export function labelsView(ctx, params) {
  const { t, i18n, state } = ctx;
  const item = state.items.find((i) => i.id === params.id);
  if (!item) return emptyState(t('validation.notFound'), linkButton(t('common.back'), '#/inventory'));
  const code = item.barcode || item.sku;
  const sheet = h('div', { class: 'labels-sheet print-area' });
  const draw = (n) => {
    const svgMarkup = safeBarcode(code);
    sheet.replaceChildren(
      ...Array.from({ length: n }, () =>
        h('div', { class: 'label' },
          h('strong', {}, item.name),
          h('div', { html: svgMarkup }),
          item.salePrice ? h('span', {}, i18n.money(item.salePrice)) : null),
      ),
    );
  };
  const count = h('input', { type: 'number', min: 1, max: 200, value: 24, oninput: (e) => draw(Math.min(200, Math.max(1, Number(e.target.value) || 1))) });
  draw(24);
  return h(
    'div',
    { class: 'page' },
    h('div', { class: 'no-print' },
      h('a', { href: `#/inventory/${item.id}`, class: 'back' }, t('common.back')),
      pageHeader(`${t('inventory.labels')} — ${item.name}`, button(t('inventory.printLabels'), { variant: 'primary', iconName: 'print', onclick: () => window.print() })),
      h('div', { class: 'toolbar' }, h('label', { class: 'field' }, h('span', {}, t('inventory.labelCount')), count)),
    ),
    sheet,
  );
}
