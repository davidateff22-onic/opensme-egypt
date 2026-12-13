import { h, formData } from '../dom.js';
import { button, pageHeader, table, emptyState, field, modal, attempt } from '../components.js';
import { calcInvoice } from '../../domain/invoices.js';
import * as A from '../../domain/actions.js';

export function customersView(ctx) {
  const { t, i18n, state } = ctx;

  const openForm = (c = {}) => {
    const form = h(
      'form',
      { class: 'form', novalidate: true },
      h('div', { class: 'form-grid' },
        field({ label: t('common.name'), name: 'name', value: c.name, required: true, wide: true }),
        field({ label: t('customers.taxId'), name: 'taxId', value: c.taxId, attrs: { inputmode: 'numeric' } }),
        field({ label: t('customers.phone'), name: 'phone', type: 'tel', value: c.phone }),
        field({ label: t('customers.email'), name: 'email', type: 'email', value: c.email }),
        field({ label: t('customers.address'), name: 'address', type: 'textarea', value: c.address, wide: true }),
      ),
      h('div', { class: 'dialog-actions' },
        c.id ? button(t('common.delete'), { variant: 'ghost', iconName: 'trash', onclick: async () => {
          if (!(await ctx.confirm(t('common.confirmDelete', { name: c.name }), { danger: true, okLabel: t('common.delete') }))) return;
          attempt(ctx, () => A.deleteCustomer(ctx.store, c.id));
          if (!ctx.state.customers.some((x) => x.id === c.id)) { m.close(); ctx.toast(t('common.deleted')); ctx.refresh(); }
        } }) : null,
        button(t('common.save'), { variant: 'primary', type: 'submit' })),
    );
    const m = modal(c.id ? t('customers.edit') : t('customers.new'), form, { t });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = formData(form);
      const data = { ...(c.id ? { id: c.id } : {}), name: d.name.trim(), taxId: d.taxId.replace(/[-\s]/g, ''), phone: d.phone, email: d.email.trim(), address: d.address };
      if (attempt(ctx, () => A.saveCustomer(ctx.store, data), form)) {
        m.close();
        ctx.toast(t('common.saved'));
        ctx.refresh();
      }
    });
  };

  const balance = (c) =>
    state.invoices.filter((i) => i.customerId === c.id && ['issued', 'partial'].includes(i.status)).reduce((a, i) => a + calcInvoice(i).balance, 0);

  if (ctx.query.new === '1') queueMicrotask(() => openForm());

  return h(
    'div',
    { class: 'page' },
    pageHeader(t('customers.title'), button(t('customers.new'), { variant: 'primary', iconName: 'plus', onclick: () => openForm() })),
    state.customers.length
      ? table(
          [
            { label: t('common.name'), render: (c) => c.name },
            { label: t('customers.taxId'), render: (c) => c.taxId || '—' },
            { label: t('customers.phone'), render: (c) => c.phone || '—' },
            { label: t('customers.invoices'), num: true, render: (c) => i18n.num(state.invoices.filter((i) => i.customerId === c.id).length) },
            { label: t('invoice.balance'), num: true, render: (c) => i18n.money(balance(c)) },
          ],
          state.customers,
          { onRowClick: (c) => openForm(c) },
        )
      : emptyState(t('customers.empty'), button(t('customers.new'), { variant: 'primary', iconName: 'plus', onclick: () => openForm() })),
  );
}
