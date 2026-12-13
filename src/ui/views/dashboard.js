import { h } from '../dom.js';
import { button, linkButton, badge, pageHeader, table } from '../components.js';
import { calcInvoice, salesByMonth, receivables, isOverdue } from '../../domain/invoices.js';
import { inventoryValue, lowStockItems } from '../../domain/inventory.js';
import { today } from '../../core/ids.js';
import { buildSampleState } from '../../data/sampleData.js';

function lastMonths(n, ref = today()) {
  const [y, m] = ref.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

function salesChart(ctx, data) {
  const { i18n } = ctx;
  const W = globalThis.innerWidth < 600 ? 360 : 560;
  const H = 200;
  const pad = { top: 16, bottom: 28, side: 8 };
  const max = Math.max(...data.map((d) => d.total), 1);
  const slot = (W - pad.side * 2) / data.length;
  const barW = Math.min(44, slot * 0.55);
  const plotH = H - pad.top - pad.bottom;
  const rtl = i18n.dir === 'rtl';

  const bars = data.map((d, i) => {
    const idx = rtl ? data.length - 1 - i : i;
    const x = pad.side + slot * idx + (slot - barW) / 2;
    const bh = d.total > 0 ? Math.max(3, (d.total / max) * plotH) : 0;
    const y = pad.top + plotH - bh;
    const r = Math.min(4, bh / 2);
    // Rounded top corners only; anchored flat on the baseline.
    const path = bh
      ? `M${x},${y + bh} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + bh} Z`
      : '';
    const label = `${i18n.monthLong(d.month)}: ${i18n.money(d.total)}`;
    return `<g class="bar" tabindex="0" role="img" aria-label="${label}">
      <rect class="hit" x="${pad.side + slot * idx}" y="${pad.top}" width="${slot}" height="${plotH}" fill="transparent"><title>${label}</title></rect>
      ${path ? `<path d="${path}"/>` : ''}
      <text class="axis" x="${x + barW / 2}" y="${H - 8}" text-anchor="middle">${i18n.month(d.month)}</text>
    </g>`;
  });
  return h(
    'figure',
    { class: 'chart' },
    h('figcaption', {}, ctx.t('dashboard.salesChart')),
    h('div', {
      html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <line class="baseline" x1="${pad.side}" x2="${W - pad.side}" y1="${pad.top + plotH}" y2="${pad.top + plotH}"/>
        ${bars.join('')}
      </svg>`,
    }),
  );
}

export function dashboardView(ctx) {
  const { t, i18n, state } = ctx;
  const now = today();
  const month = now.slice(0, 7);
  const months = lastMonths(6, now);
  const sales = salesByMonth(state.invoices, months);
  const thisMonth = sales.at(-1).total;
  const overdue = state.invoices.filter((i) => isOverdue(i, now)).length;
  const low = lowStockItems(state.items);
  const openOrders = state.productionOrders.filter((p) => ['planned', 'in_progress'].includes(p.status)).length;
  const isEmpty = !state.invoices.length && !state.items.length && !state.customers.length;

  const welcome = isEmpty
    ? h(
        'section',
        { class: 'welcome' },
        h('h2', {}, t('dashboard.welcomeTitle')),
        h('p', {}, t('dashboard.welcomeBody')),
        h(
          'div',
          { class: 'row-actions' },
          button(t('dashboard.loadSample'), {
            variant: 'primary',
            onclick: () => {
              const { language, digits } = state.settings;
              const sample = buildSampleState();
              sample.settings.language = language;
              sample.settings.digits = digits;
              ctx.store.replace(sample);
              ctx.toast(t('settings.sampleLoaded'));
              ctx.refresh();
            },
          }),
          linkButton(t('dashboard.goSettings'), '#/settings'),
        ),
      )
    : null;

  const kpi = (label, value, note, href, tone = '') =>
    h('a', { class: `kpi ${tone}`, href }, h('span', { class: 'kpi-label' }, label), h('span', { class: 'kpi-value' }, value), note ? h('span', { class: 'kpi-note' }, note) : null);

  const customerName = (id) => state.customers.find((c) => c.id === id)?.name ?? '—';
  const recent = [...state.invoices].sort((a, b) => (b.issueDate + b.number).localeCompare(a.issueDate + a.number)).slice(0, 5);

  return h(
    'div',
    { class: 'page' },
    pageHeader(
      t('dashboard.title'),
      linkButton(t('dashboard.newInvoice'), '#/invoices/new', { variant: 'primary', iconName: 'plus' }),
    ),
    h('p', { class: 'lede' }, t('dashboard.greeting', { month: i18n.monthLong(month) })),
    welcome,
    h(
      'section',
      { class: 'kpis' },
      kpi(t('dashboard.salesThisMonth'), i18n.money(thisMonth), null, '#/invoices'),
      kpi(t('dashboard.receivables'), i18n.money(receivables(state.invoices)), overdue ? t('dashboard.overdue', { count: i18n.num(overdue) }) : null, '#/invoices?status=open', overdue ? 'warn' : ''),
      kpi(t('dashboard.inventoryValue'), i18n.money(inventoryValue(state.items)), null, '#/inventory'),
      kpi(t('dashboard.lowStock'), i18n.num(low.length), null, '#/inventory?low=1', low.length ? 'warn' : ''),
      kpi(t('dashboard.openOrders'), i18n.num(openOrders), null, '#/production'),
    ),
    h(
      'div',
      { class: 'grid-2' },
      h('section', { class: 'panel' }, salesChart(ctx, sales)),
      h(
        'section',
        { class: 'panel' },
        h('h2', {}, t('dashboard.lowStockList')),
        low.length
          ? h(
              'ul',
              { class: 'stock-list' },
              low.slice(0, 6).map((it) =>
                h(
                  'li',
                  {},
                  h('a', { href: `#/inventory/${it.id}` }, it.name),
                  h('span', { class: 'meter', role: 'img', 'aria-label': `${i18n.num(it.qty)} / ${i18n.num(it.reorderLevel)}` }, h('span', { style: `inline-size:${Math.min(100, (Math.max(it.qty, 0) / it.reorderLevel) * 100)}%` })),
                  h('span', { class: 'num' }, `${i18n.num(it.qty)} ${t(`unit.${it.unit}`)}`),
                ),
              ),
            )
          : h('p', { class: 'muted' }, t('dashboard.noLowStock')),
      ),
    ),
    h(
      'section',
      { class: 'panel' },
      h('h2', {}, t('dashboard.recentInvoices')),
      recent.length
        ? table(
            [
              { label: t('invoice.number'), render: (i) => i.number || t('invoice.draftNumber') },
              { label: t('invoice.customer'), render: (i) => customerName(i.customerId) },
              { label: t('common.date'), render: (i) => i18n.date(i.issueDate) },
              { label: t('common.status'), render: (i) => badge(isOverdue(i, now) ? 'overdue' : i.status, t) },
              { label: t('common.total'), num: true, render: (i) => i18n.money(calcInvoice(i).grandTotal) },
            ],
            recent,
            { onRowClick: (i) => ctx.navigate(`#/invoices/${i.id}`) },
          )
        : h('p', { class: 'muted' }, t('dashboard.noInvoices')),
    ),
    h(
      'div',
      { class: 'row-actions quick' },
      linkButton(t('dashboard.newItem'), '#/inventory/new', { iconName: 'inventory' }),
      linkButton(t('dashboard.newCostSheet'), '#/costing/new', { iconName: 'costing' }),
    ),
  );
}
