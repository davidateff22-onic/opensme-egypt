import { h, formData, download } from '../dom.js';
import { button, pageHeader, field, attempt } from '../components.js';
import { LANGUAGES } from '../../core/i18n.js';
import { emptyState as emptyAppState, migrate, SCHEMA_VERSION } from '../../core/store.js';
import { today } from '../../core/ids.js';
import * as A from '../../domain/actions.js';
import { buildSampleState } from '../../data/sampleData.js';

/** Basic structural check of a backup file before replacing data. */
export function isValidBackup(data) {
  const lists = ['customers', 'items', 'movements', 'invoices', 'costSheets', 'productionOrders'];
  return !!data && typeof data === 'object' && typeof data.settings === 'object' && lists.every((k) => Array.isArray(data[k]));
}

export function settingsView(ctx) {
  const { t, state } = ctx;
  const s = state.settings;

  const form = h(
    'form',
    { class: 'form settings', novalidate: true },
    h('fieldset', { class: 'group' }, h('legend', {}, t('settings.display')),
      h('div', { class: 'form-grid' },
        field({ label: t('settings.language'), name: 'language', type: 'select', value: s.language, options: LANGUAGES.map((l) => ({ value: l.code, label: l.label })) }),
        field({ label: t('settings.digits'), name: 'digits', type: 'select', value: s.digits, options: ['latn', 'arab'].map((d) => ({ value: d, label: t(`settings.digits.${d}`) })) }))),
    h('fieldset', { class: 'group' }, h('legend', {}, t('settings.company')),
      h('div', { class: 'form-grid' },
        field({ label: t('settings.companyName'), name: 'companyName', value: s.companyName }),
        field({ label: t('settings.companyNameAr'), name: 'companyNameAr', value: s.companyNameAr, attrs: { dir: 'rtl' } }),
        field({ label: t('settings.taxId'), name: 'taxId', value: s.taxId, attrs: { inputmode: 'numeric' } }),
        field({ label: t('settings.cr'), name: 'commercialRegister', value: s.commercialRegister }),
        field({ label: t('settings.phone'), name: 'phone', type: 'tel', value: s.phone }),
        field({ label: t('settings.email'), name: 'email', type: 'email', value: s.email }),
        field({ label: t('settings.address'), name: 'address', type: 'textarea', value: s.address, wide: true }))),
    h('fieldset', { class: 'group' }, h('legend', {}, t('settings.invoicing')),
      h('div', { class: 'form-grid' },
        field({ label: t('settings.invoicePrefix'), name: 'invoicePrefix', value: s.invoicePrefix, required: true }),
        field({ label: t('settings.defaultVat'), name: 'defaultVat', type: 'number', value: s.defaultVat, attrs: { min: 0, max: 100 } }),
        field({ label: t('settings.paymentTerms'), name: 'paymentTermsDays', type: 'number', value: s.paymentTermsDays, attrs: { min: 0, step: 1 } }),
        field({ label: t('settings.footer'), name: 'invoiceFooter', type: 'textarea', value: s.invoiceFooter, wide: true }))),
    h('fieldset', { class: 'group' }, h('legend', {}, t('settings.stock')),
      field({ label: t('settings.deductStock'), name: 'deductStockOnIssue', type: 'checkbox', value: s.deductStockOnIssue }),
      field({ label: t('settings.allowNegative'), name: 'allowNegativeStock', type: 'checkbox', value: s.allowNegativeStock })),
    h('div', { class: 'sticky-actions' }, button(t('common.save'), { variant: 'primary', type: 'submit' })),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(form);
    const patch = {
      ...d,
      taxId: d.taxId.replace(/[-\s]/g, ''),
      defaultVat: d.defaultVat === '' ? '' : Number(d.defaultVat),
      paymentTermsDays: d.paymentTermsDays === '' ? 0 : Number(d.paymentTermsDays),
    };
    if (attempt(ctx, () => A.saveSettings(ctx.store, patch), form)) {
      ctx.toast(t('common.saved'));
      ctx.refresh();
    }
  });

  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    class: 'sr-only',
    onchange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!isValidBackup(data)) throw new Error('invalid');
        ctx.store.replace(migrate(data));
        ctx.toast(t('settings.imported'));
        ctx.refresh();
      } catch {
        ctx.toast(t('settings.importFailed'), 'error');
      }
    },
  });

  return h(
    'div',
    { class: 'page' },
    pageHeader(t('settings.title')),
    form,
    h('section', { class: 'panel' },
      h('h2', {}, t('settings.data')),
      h('p', { class: 'muted' }, t('settings.storageNote')),
      h('div', { class: 'row-actions' },
        button(t('settings.export'), { onclick: () => download(`opensme-backup-${today()}.json`, JSON.stringify({ ...ctx.state, version: SCHEMA_VERSION }, null, 2), 'application/json') }),
        h('label', { class: 'btn btn-secondary' }, fileInput, h('span', {}, t('settings.import'))),
        button(t('settings.loadSample'), { onclick: async () => {
          if (!(await ctx.confirm(t('settings.sampleConfirm')))) return;
          const sample = buildSampleState();
          sample.settings.language = s.language;
          sample.settings.digits = s.digits;
          ctx.store.replace(sample);
          ctx.toast(t('settings.sampleLoaded'));
          ctx.navigate('#/');
        } }),
        button(t('settings.reset'), { variant: 'danger', onclick: async () => {
          if (!(await ctx.confirm(t('settings.resetConfirm'), { danger: true, okLabel: t('settings.reset') }))) return;
          const fresh = emptyAppState();
          fresh.settings.language = s.language;
          ctx.store.replace(fresh);
          ctx.toast(t('settings.resetDone'));
          ctx.navigate('#/');
        } }),
      ),
    ),
  );
}
