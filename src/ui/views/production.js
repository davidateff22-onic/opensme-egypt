import { h, formData } from '../dom.js';
import { button, linkButton, badge, pageHeader, table, emptyState, field, attempt, modal } from '../components.js';
import { materialRequirements, hasShortages } from '../../domain/production.js';
import { calcCost } from '../../domain/costing.js';
import * as A from '../../domain/actions.js';
import { today } from '../../core/ids.js';

const sheetOf = (state, o) => state.costSheets.find((c) => c.id === o.costSheetId);

export function productionListView(ctx) {
  const { t, i18n, state } = ctx;
  const orders = [...state.productionOrders].sort((a, b) => b.number.localeCompare(a.number));
  return h(
    'div',
    { class: 'page' },
    pageHeader(t('production.title'), linkButton(t('production.new'), '#/production/new', { variant: 'primary', iconName: 'plus' })),
    orders.length
      ? table(
          [
            { label: t('production.number'), render: (o) => h('span', { class: 'mono' }, o.number) },
            { label: t('production.costSheet'), render: (o) => sheetOf(state, o)?.name ?? '—' },
            { label: t('production.plannedQty'), num: true, render: (o) => i18n.num(o.plannedQty) },
            { label: t('production.plannedDate'), render: (o) => i18n.date(o.plannedDate) },
            { label: t('common.status'), render: (o) => badge(o.status, t) },
            { label: t('production.unitCostActual'), num: true, render: (o) => (o.actualUnitCost ? i18n.money(o.actualUnitCost) : '—') },
          ],
          orders,
          { onRowClick: (o) => ctx.navigate(`#/production/${o.id}`) },
        )
      : emptyState(t('production.empty'), linkButton(t('production.new'), '#/production/new', { variant: 'primary', iconName: 'plus' })),
  );
}

function requirementsTable(ctx, reqs) {
  const { t, i18n } = ctx;
  return table(
    [
      { label: t('costing.material'), render: (r) => r.name },
      { label: t('production.required'), num: true, render: (r) => `${i18n.num(r.required)} ${r.unit ? t(`unit.${r.unit}`) : ''}` },
      { label: t('production.available'), num: true, render: (r) => (r.available === null ? h('span', { class: 'muted' }, t('production.notTracked')) : i18n.num(r.available)) },
      { label: t('production.shortage'), num: true, render: (r) => (r.shortage > 0 ? h('strong', { class: 'text-warn' }, i18n.num(r.shortage)) : '—') },
    ],
    reqs,
    { rowClass: (r) => (r.shortage > 0 ? 'row-warn' : '') },
  );
}

export function productionNewView(ctx) {
  const { t, state } = ctx;
  if (!state.costSheets.length) {
    return h('div', { class: 'page' }, pageHeader(t('production.new')),
      emptyState(t('production.needSheet'), linkButton(t('costing.new'), '#/costing/new', { variant: 'primary', iconName: 'plus' })));
  }
  const initial = ctx.query.sheet && state.costSheets.some((c) => c.id === ctx.query.sheet) ? ctx.query.sheet : state.costSheets[0].id;
  const reqHost = h('div');
  const form = h(
    'form',
    { class: 'form', novalidate: true },
    h('div', { class: 'form-grid' },
      field({ label: t('production.costSheet'), name: 'costSheetId', type: 'select', value: initial, options: state.costSheets.map((c) => ({ value: c.id, label: c.name })), attrs: { onchange: () => drawReqs() } }),
      field({ label: t('production.plannedQty'), name: 'plannedQty', type: 'number', value: state.costSheets.find((c) => c.id === initial).outputQty, required: true, attrs: { min: 0, oninput: () => drawReqs() } }),
      field({ label: t('production.plannedDate'), name: 'plannedDate', type: 'date', value: today() }),
      field({ label: t('common.notes'), name: 'notes', type: 'textarea', wide: true }),
    ),
    h('h2', {}, t('production.requirements')),
    reqHost,
    h('div', { class: 'sticky-actions' }, linkButton(t('common.cancel'), '#/production', { variant: 'ghost' }), button(t('common.save'), { variant: 'primary', type: 'submit' })),
  );
  function drawReqs() {
    const d = formData(form);
    const sheet = state.costSheets.find((c) => c.id === d.costSheetId);
    const qty = Number(d.plannedQty);
    if (!sheet || !(qty > 0)) return reqHost.replaceChildren();
    reqHost.replaceChildren(requirementsTable(ctx, materialRequirements({ plannedQty: qty }, sheet, state.items)));
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(form);
    const order = attempt(ctx, () => A.createProductionOrder(ctx.store, { ...d, plannedQty: d.plannedQty === '' ? '' : Number(d.plannedQty) }), form);
    if (order) {
      ctx.toast(t('common.saved'));
      ctx.navigate(`#/production/${order.id}`);
    }
  });
  queueMicrotask(drawReqs);
  return h('div', { class: 'page' }, h('a', { href: '#/production', class: 'back' }, t('common.back')), pageHeader(t('production.new')), form);
}

export function productionDetailView(ctx, params) {
  const { t, i18n, state } = ctx;
  const order = state.productionOrders.find((o) => o.id === params.id);
  if (!order) return emptyState(t('validation.notFound'), linkButton(t('common.back'), '#/production'));
  const sheet = sheetOf(state, order);
  const reqs = sheet ? materialRequirements(order, sheet, state.items) : [];
  const short = hasShortages(reqs);
  const factor = sheet ? order.plannedQty / sheet.outputQty : 0;
  const est = sheet ? calcCost(sheet) : null;

  const actions = [];
  if (order.status === 'planned') {
    actions.push(button(t('production.start'), {
      variant: 'primary',
      disabled: short && !state.settings.allowNegativeStock,
      onclick: async () => {
        if (!(await ctx.confirm(t('production.startConfirm')))) return;
        if (attempt(ctx, () => A.startProduction(ctx.store, order.id))) ctx.toast(t('production.started'));
        ctx.refresh();
      },
    }));
  }
  if (order.status === 'in_progress') {
    actions.push(button(t('production.complete'), {
      variant: 'primary',
      onclick: () => {
        const form = h('form', { class: 'form', novalidate: true },
          field({ label: t('production.actualQty'), name: 'actualQty', type: 'number', value: order.expectedGoodQty ?? order.plannedQty, required: true, attrs: { min: 0 } }),
          h('div', { class: 'dialog-actions' }, button(t('production.complete'), { variant: 'primary', type: 'submit' })));
        const m = modal(t('production.complete'), form, { t });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const v = form.actualQty.value;
          if (attempt(ctx, () => A.completeProduction(ctx.store, order.id, v === '' ? '' : Number(v)), form)) {
            m.close();
            ctx.toast(t('production.completed'));
            ctx.refresh();
          }
        });
      },
    }));
  }
  if (['planned', 'in_progress'].includes(order.status)) {
    actions.push(button(t('production.cancel'), {
      variant: 'ghost',
      onclick: async () => {
        if (!(await ctx.confirm(t('production.cancelConfirm'), { danger: true, okLabel: t('production.cancel') }))) return;
        attempt(ctx, () => A.cancelProduction(ctx.store, order.id));
        ctx.refresh();
      },
    }));
  }

  const info = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
  return h(
    'div',
    { class: 'page' },
    h('a', { href: '#/production', class: 'back' }, t('common.back')),
    pageHeader(order.number, badge(order.status, t)),
    h('div', { class: 'row-actions' }, actions),
    h('div', { class: 'grid-2' },
      h('section', { class: 'panel' },
        h('dl', { class: 'facts' },
          info(t('production.costSheet'), sheet ? h('a', { href: `#/costing/${sheet.id}` }, sheet.name) : '—'),
          info(t('production.plannedQty'), `${i18n.num(order.plannedQty)} ${sheet ? t(`unit.${sheet.outputUnit}`) : ''}`),
          info(t('production.plannedDate'), i18n.date(order.plannedDate)),
          info(t('production.expectedGood'), i18n.num(order.expectedGoodQty ?? (est ? est.goodUnits * factor : 0))),
          info(t('production.plannedCost'), i18n.money(order.plannedCost ?? (est ? Math.round(est.batchCost * factor) : 0))),
          order.actualQty ? info(t('production.actualQty'), i18n.num(order.actualQty)) : null,
          order.actualUnitCost ? info(t('production.unitCostActual'), h('strong', {}, i18n.money(order.actualUnitCost))) : null,
        ),
        order.notes ? h('p', { class: 'muted' }, order.notes) : null,
      ),
      h('section', { class: 'panel' }, h('h2', {}, t('production.requirements')), reqs.length ? requirementsTable(ctx, reqs) : null),
    ),
  );
}
