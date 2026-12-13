import { h, download, showErrors } from '../dom.js';
import { button, linkButton, pageHeader, table, emptyState, attempt, icon } from '../components.js';
import { calcCost, validateCostSheet, syncMaterialCosts } from '../../domain/costing.js';
import { UNITS } from '../../domain/inventory.js';
import * as A from '../../domain/actions.js';
import { toPounds, toPiasters } from '../../core/money.js';
import { buildXlsx, XLSX_MIME } from '../../lib/xlsx.js';

export function costListView(ctx) {
  const { t, i18n, state } = ctx;
  const list = state.costSheets;
  return h(
    'div',
    { class: 'page' },
    pageHeader(t('costing.title'), linkButton(t('costing.new'), '#/costing/new', { variant: 'primary', iconName: 'plus' })),
    list.length
      ? table(
          [
            { label: t('costing.product'), render: (s) => s.name },
            { label: t('costing.outputQty'), num: true, render: (s) => `${i18n.num(s.outputQty)} ${t(`unit.${s.outputUnit}`)}` },
            { label: t('costing.batchCost'), num: true, render: (s) => i18n.money(calcCost(s).batchCost) },
            { label: t('costing.unitCostResult'), num: true, render: (s) => i18n.money(calcCost(s).unitCost) },
            { label: t('costing.unitPrice'), num: true, render: (s) => i18n.money(calcCost(s).unitPrice) },
          ],
          list,
          { onRowClick: (s) => ctx.navigate(`#/costing/${s.id}`) },
        )
      : emptyState(t('costing.empty'), linkButton(t('costing.new'), '#/costing/new', { variant: 'primary', iconName: 'plus' })),
  );
}

export function costEditView(ctx, params) {
  const { t, i18n, state } = ctx;
  const existing = params.id ? state.costSheets.find((c) => c.id === params.id) : null;
  if (params.id && !existing) return emptyState(t('validation.notFound'), linkButton(t('common.back'), '#/costing'));

  const s = existing
    ? structuredClone(existing)
    : {
        name: '',
        finishedItemId: '',
        outputQty: 100,
        outputUnit: 'pcs',
        wastePct: 0,
        materials: [{ itemId: '', name: '', qty: 1, unitCost: 0 }],
        laborHours: 0,
        laborRate: 0,
        overheadFixed: 0,
        overheadPct: 0,
        packagingPerUnit: 0,
        marginPct: 30,
        vatPct: Number(state.settings.defaultVat),
      };

  const results = h('aside', { class: 'cost-results', 'aria-live': 'polite' });
  const matHost = h('div', { class: 'materials' });

  const drawResults = () => {
    const c = calcCost(s);
    const stat = (label, value, cls = '') => h('div', { class: `stat ${cls}` }, h('span', {}, label), h('strong', { class: 'num' }, value));
    results.replaceChildren(
      h('h2', {}, t('costing.results')),
      h('div', { class: 'hero-price' },
        h('span', {}, t('costing.unitCostResult')),
        h('strong', { class: 'num' }, i18n.money(c.unitCost)),
        h('small', {}, t('common.perUnit', { unit: t(`unit.${s.outputUnit}`) }))),
      stat(t('costing.unitPrice'), i18n.money(c.unitPrice), 'accent'),
      stat(t('costing.unitPriceVat'), i18n.money(c.unitPriceWithVat)),
      stat(t('costing.unitProfit'), i18n.money(c.unitProfit)),
      stat(t('costing.markup'), `${i18n.num(c.markupPct, 1)}%`),
      stat(t('costing.batchCost'), i18n.money(c.batchCost)),
      stat(t('costing.goodUnits'), `${i18n.num(c.goodUnits)} ${t(`unit.${s.outputUnit}`)}`),
      h('h3', {}, t('costing.breakdown')),
      h('div', { class: 'stack-bar', role: 'img', 'aria-label': t('costing.breakdown') },
        c.breakdown.filter((b) => b.amount > 0).map((b) => h('span', { class: `seg seg-${b.key}`, style: `flex-basis:${b.pct}%`, title: `${t(`costing.part.${b.key}`)}: ${i18n.num(b.pct, 1)}%` }))),
      h('ul', { class: 'legend' },
        c.breakdown.map((b) => h('li', {}, h('span', { class: `swatch seg-${b.key}`, 'aria-hidden': 'true' }), h('span', {}, t(`costing.part.${b.key}`)), h('span', { class: 'num' }, `${i18n.money(b.amount)} · ${i18n.num(b.pct, 1)}%`)))),
    );
  };

  const moneyIn = (obj, key, attrs = {}) =>
    h('input', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', name: key, value: toPounds(obj[key] || 0), ...attrs,
      oninput: (e) => { obj[key] = e.target.value === '' ? 0 : toPiasters(Number(e.target.value) || 0); drawResults(); } });
  const numIn = (obj, key, attrs = {}) =>
    h('input', { type: 'number', step: 'any', min: '0', inputmode: 'decimal', name: key, value: obj[key], ...attrs,
      oninput: (e) => { obj[key] = e.target.value === '' ? '' : Number(e.target.value); drawResults(); } });
  const fieldOf = (label, control, cls = '') => h('div', { class: `field ${cls}` }, h('label', {}, label), control);

  const stockOptions = state.items.filter((i) => i.type !== 'finished');

  const drawMaterials = () => {
    matHost.replaceChildren(
      ...s.materials.map((m, idx) => {
        const costInput = moneyIn(m, 'unitCost', { name: `materials.${idx}.unitCost` });
        const nameInput = h('input', { name: `materials.${idx}.name`, value: m.name, oninput: (e) => { m.name = e.target.value; } });
        return h('fieldset', { class: 'line material' },
          h('legend', { class: 'sr-only' }, `${t('costing.material')} ${idx + 1}`),
          fieldOf(t('costing.fromStock'), h('select', {
            onchange: (e) => {
              m.itemId = e.target.value;
              const it = state.items.find((i) => i.id === m.itemId);
              if (it) {
                m.name = it.name; nameInput.value = it.name;
                m.unitCost = it.avgCost; costInput.value = toPounds(it.avgCost);
              }
              drawResults();
            } },
            h('option', { value: '' }, t('costing.manual')),
            stockOptions.map((i) => h('option', { value: i.id, selected: i.id === m.itemId }, `${i.sku} — ${i.name}`))), 'c-item'),
          fieldOf(t('costing.material'), nameInput, 'c-desc'),
          fieldOf(`${t('common.qty')}${m.itemId ? ` (${t(`unit.${state.items.find((i) => i.id === m.itemId)?.unit ?? 'pcs'}`)})` : ''}`, numIn(m, 'qty', { name: `materials.${idx}.qty` }), 'c-sm'),
          fieldOf(t('costing.unitCost'), costInput, 'c-md'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-icon', 'aria-label': t('common.delete'), disabled: s.materials.length === 1,
            onclick: () => { s.materials.splice(idx, 1); drawMaterials(); drawResults(); } }, icon('trash')),
        );
      }),
    );
  };

  const form = h('form', { class: 'form cost-form', novalidate: true });
  form.addEventListener('submit', (e) => e.preventDefault());
  const finishedOptions = state.items.filter((i) => i.type === 'finished');

  form.append(
    h('p', { class: 'lede' }, t('costing.intro')),
    h('div', { class: 'form-grid' },
      fieldOf(t('costing.product'), h('input', { name: 'name', value: s.name, required: true, oninput: (e) => (s.name = e.target.value) }), 'field-wide'),
      fieldOf(t('costing.finishedItem'), h('select', { name: 'finishedItemId', onchange: (e) => {
        s.finishedItemId = e.target.value;
        const it = state.items.find((i) => i.id === s.finishedItemId);
        if (it && !s.name) { s.name = it.name; form.querySelector('[name=name]').value = it.name; }
        if (it) { s.outputUnit = it.unit; form.querySelector('[name=outputUnit]').value = it.unit; drawResults(); }
      } }, h('option', { value: '' }, `— ${t('common.optional')} —`), finishedOptions.map((i) => h('option', { value: i.id, selected: i.id === s.finishedItemId }, i.name)))),
      fieldOf(t('costing.outputQty'), numIn(s, 'outputQty')),
      fieldOf(t('costing.outputUnit'), h('select', { name: 'outputUnit', onchange: (e) => { s.outputUnit = e.target.value; drawResults(); } }, UNITS.map((u) => h('option', { value: u, selected: u === s.outputUnit }, t(`unit.${u}`))))),
      fieldOf(t('costing.wastePct'), numIn(s, 'wastePct', { max: 99 })),
    ),
    h('div', { class: 'section-head' }, h('h2', {}, t('costing.materials')),
      state.items.length ? button(t('costing.syncCosts'), { variant: 'ghost', onclick: () => {
        Object.assign(s, syncMaterialCosts(s, state.items));
        drawMaterials(); drawResults(); ctx.toast(t('costing.synced'));
      } }) : null),
    matHost,
    button(t('costing.addMaterial'), { iconName: 'plus', onclick: () => { s.materials.push({ itemId: '', name: '', qty: 1, unitCost: 0 }); drawMaterials(); drawResults(); } }),
    h('div', { class: 'cost-groups' },
      h('fieldset', { class: 'group' }, h('legend', {}, t('costing.labor')),
        fieldOf(t('costing.laborHours'), numIn(s, 'laborHours')),
        fieldOf(t('costing.laborRate'), moneyIn(s, 'laborRate'))),
      h('fieldset', { class: 'group' }, h('legend', {}, t('costing.overhead')),
        fieldOf(t('costing.overheadFixed'), moneyIn(s, 'overheadFixed')),
        fieldOf(t('costing.overheadPct'), numIn(s, 'overheadPct'))),
      h('fieldset', { class: 'group' }, h('legend', {}, t('costing.pricing')),
        fieldOf(t('costing.packagingPerUnit'), moneyIn(s, 'packagingPerUnit')),
        fieldOf(t('costing.marginPct'), numIn(s, 'marginPct', { max: 95 })),
        fieldOf(t('costing.vatPct'), numIn(s, 'vatPct', { max: 100 }))),
    ),
  );

  const save = () => {
    const r = validateCostSheet(s);
    const flat = { ...r.header };
    r.materials.forEach((errs, i) => Object.entries(errs).forEach(([k, v]) => (flat[`materials.${i}.${k}`] = v)));
    if (Object.keys(flat).length) {
      showErrors(form, flat, t);
      ctx.toast(r.header.materials ? t(r.header.materials) : t('common.fixErrors'), 'error');
      return;
    }
    const saved = attempt(ctx, () => A.saveCostSheet(ctx.store, s), form);
    if (saved) {
      ctx.toast(t('common.saved'));
      ctx.navigate(`#/costing/${saved.id}`);
    }
  };

  const exportXlsx = () => {
    const c = calcCost(s);
    const rows = [
      [t('costing.material'), t('common.qty'), t('costing.unitCost'), t('common.total')],
      ...c.materialLines.map((m) => [m.name, Number(m.qty), toPounds(m.unitCost), toPounds(m.total)]),
      [],
      [t('costing.part.materials'), '', '', toPounds(c.materialsCost)],
      [t('costing.part.labor'), '', '', toPounds(c.laborCost)],
      [t('costing.part.overhead'), '', '', toPounds(c.overheadCost)],
      [t('costing.part.packaging'), '', '', toPounds(c.packagingCost)],
      [t('costing.batchCost'), '', '', toPounds(c.batchCost)],
      [t('costing.goodUnits'), c.goodUnits],
      [t('costing.unitCostResult'), '', '', toPounds(c.unitCost)],
      [t('costing.unitPrice'), '', '', toPounds(c.unitPrice)],
      [t('costing.unitPriceVat'), '', '', toPounds(c.unitPriceWithVat)],
    ];
    download(`cost-${(s.name || 'sheet').replace(/[^\p{L}\p{N}]+/gu, '-')}.xlsx`, buildXlsx([{ name: s.name || 'Cost', rtl: i18n.dir === 'rtl', rows }]), XLSX_MIME);
  };

  drawMaterials();
  drawResults();

  return h(
    'div',
    { class: 'page' },
    h('a', { href: '#/costing', class: 'back' }, t('common.back')),
    pageHeader(existing ? t('costing.edit') : t('costing.new'),
      button(t('common.exportExcel'), { iconName: 'excel', onclick: exportXlsx }),
      existing ? linkButton(t('costing.produce'), `#/production/new?sheet=${existing.id}`, { iconName: 'production' }) : null,
      existing ? button(t('common.delete'), { variant: 'ghost', iconName: 'trash', onclick: async () => {
        if (!(await ctx.confirm(t('common.confirmDelete', { name: existing.name }), { danger: true, okLabel: t('common.delete') }))) return;
        attempt(ctx, () => A.deleteCostSheet(ctx.store, existing.id));
        if (!ctx.state.costSheets.some((c) => c.id === existing.id)) { ctx.toast(t('common.deleted')); ctx.navigate('#/costing'); }
      } }) : null,
      button(t('common.save'), { variant: 'primary', onclick: save }),
    ),
    h('div', { class: 'cost-layout' }, form, results),
  );
}

