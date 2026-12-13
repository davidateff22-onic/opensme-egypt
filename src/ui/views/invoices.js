import { h, download, showErrors } from '../dom.js';
import { button, linkButton, badge, pageHeader, table, emptyState, field, readMoney, modal, attempt, icon } from '../components.js';
import { calcInvoice, calcLine, validateInvoice, isInvoiceValid, isOverdue, emptyLine, STATUSES } from '../../domain/invoices.js';
import * as A from '../../domain/actions.js';
import { today, addDays } from '../../core/ids.js';
import { toPounds, toPiasters } from '../../core/money.js';
import { buildXlsx, XLSX_MIME } from '../../lib/xlsx.js';
import { barcodeSvg } from '../../lib/barcode.js';

const customerName = (state, id) => state.customers.find((c) => c.id === id)?.name ?? '—';

/* ---------------- List ---------------- */

export function invoiceListView(ctx) {
  const { t, i18n, state } = ctx;
  const now = today();
  let query = '';
  let status = ctx.query.status ?? '';

  const filtered = () =>
    [...state.invoices]
      .filter((i) => {
        if (status === 'open') return ['issued', 'partial'].includes(i.status);
        if (status === 'overdue') return isOverdue(i, now);
        return !status || i.status === status;
      })
      .filter((i) => {
        const q = query.trim().toLowerCase();
        return !q || `${i.number} ${customerName(state, i.customerId)}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (b.issueDate + b.number).localeCompare(a.issueDate + a.number));

  const listHost = h('div');
  const draw = () => {
    const rows = filtered();
    listHost.replaceChildren(
      rows.length
        ? table(
            [
              { label: t('invoice.number'), render: (i) => i.number || t('invoice.draftNumber') },
              { label: t('invoice.customer'), render: (i) => customerName(state, i.customerId) },
              { label: t('invoice.issueDate'), render: (i) => i18n.date(i.issueDate) },
              { label: t('invoice.dueDate'), render: (i) => i18n.date(i.dueDate) },
              { label: t('common.status'), render: (i) => badge(isOverdue(i, now) ? 'overdue' : i.status, t) },
              { label: t('common.total'), num: true, render: (i) => i18n.money(calcInvoice(i).grandTotal) },
              { label: t('invoice.balance'), num: true, render: (i) => (['issued', 'partial'].includes(i.status) ? i18n.money(calcInvoice(i).balance) : '—') },
            ],
            rows,
            { onRowClick: (i) => ctx.navigate(`#/invoices/${i.id}`) },
          )
        : emptyState(t('invoice.empty'), linkButton(t('invoice.new'), '#/invoices/new', { variant: 'primary', iconName: 'plus' })),
    );
  };

  const exportXlsx = () => {
    const rows = filtered().map((i) => {
      const c = calcInvoice(i);
      return [i.number || t('invoice.draftNumber'), customerName(state, i.customerId), i.issueDate, i.dueDate ?? '', t(`status.${i.status}`),
        toPounds(c.netTotal), toPounds(c.taxTotal), toPounds(c.grandTotal), toPounds(c.paid), toPounds(c.balance)];
    });
    const head = [t('invoice.number'), t('invoice.customer'), t('invoice.issueDate'), t('invoice.dueDate'), t('common.status'),
      t('invoice.net'), t('invoice.vat'), t('invoice.grandTotal'), t('invoice.paid'), t('invoice.balance')];
    download(`invoices-${now}.xlsx`, buildXlsx([{ name: t('invoice.title'), rtl: i18n.dir === 'rtl', rows: [head, ...rows] }]), XLSX_MIME);
  };

  draw();
  return h(
    'div',
    { class: 'page' },
    pageHeader(
      t('invoice.title'),
      button(t('common.exportExcel'), { iconName: 'excel', onclick: exportXlsx }),
      linkButton(t('invoice.new'), '#/invoices/new', { variant: 'primary', iconName: 'plus' }),
    ),
    h(
      'div',
      { class: 'toolbar' },
      h('input', {
        type: 'search',
        placeholder: t('common.search'),
        'aria-label': t('common.search'),
        oninput: (e) => {
          query = e.target.value;
          draw();
        },
      }),
      h(
        'select',
        {
          'aria-label': t('invoice.filterStatus'),
          onchange: (e) => {
            status = e.target.value;
            draw();
          },
        },
        [
          { v: '', l: t('common.all') },
          { v: 'open', l: `${t('status.issued')} + ${t('status.partial')}` },
          { v: 'overdue', l: t('status.overdue') },
          ...STATUSES.map((s) => ({ v: s, l: t(`status.${s}`) })),
        ].map((o) => h('option', { value: o.v, selected: o.v === status }, o.l)),
      ),
    ),
    listHost,
  );
}

/* ---------------- Editor ---------------- */

export function invoiceEditView(ctx, params) {
  const { t, i18n, state } = ctx;
  const existing = params.id ? state.invoices.find((i) => i.id === params.id) : null;
  if (params.id && (!existing || existing.status !== 'draft')) {
    ctx.navigate(params.id ? `#/invoices/${params.id}` : '#/invoices');
    return h('div');
  }
  const vat = Number(state.settings.defaultVat);
  const issueDate = existing?.issueDate ?? today();
  const draft = existing
    ? structuredClone(existing)
    : {
        customerId: ctx.query.customer ?? '',
        issueDate,
        dueDate: addDays(issueDate, Number(state.settings.paymentTermsDays) || 0),
        notes: '',
        lines: [emptyLine(vat)],
      };

  if (!state.customers.length) {
    return h(
      'div',
      { class: 'page' },
      pageHeader(t('invoice.new')),
      emptyState(t('invoice.addCustomer'), linkButton(t('customers.new'), '#/customers?new=1', { variant: 'primary', iconName: 'plus' })),
    );
  }

  const totalsHost = h('div', { class: 'totals' });
  const linesHost = h('div', { class: 'lines' });

  const drawTotals = () => {
    const c = calcInvoice(draft);
    const row = (label, val, cls = '') => h('div', { class: `total-row ${cls}` }, h('span', {}, label), h('span', { class: 'num' }, i18n.money(val)));
    totalsHost.replaceChildren(
      ...[
      row(t('invoice.subtotal'), c.subtotal),
      c.discountTotal ? row(t('invoice.discount'), -c.discountTotal) : null,
      row(t('invoice.net'), c.netTotal),
      ...c.taxByRate.filter((r) => r.rate > 0).map((r) => row(t('invoice.vatAt', { rate: i18n.num(r.rate) }), r.tax)),
      row(t('invoice.grandTotal'), c.grandTotal, 'grand'),
      ].filter(Boolean),
    );
  };

  const itemOptions = [{ value: '', label: t('invoice.noItem') }, ...state.items.map((i) => ({ value: i.id, label: `${i.sku} — ${i.name}` }))];

  const drawLines = () => {
    linesHost.replaceChildren(
      ...draft.lines.map((line, idx) => {
        const totalEl = h('output', { class: 'line-total num' }, i18n.money(calcLine(line).total));
        const update = (key, conv = (v) => v) => (e) => {
          line[key] = conv(e.target.value);
          totalEl.textContent = i18n.money(calcLine(line).total);
          drawTotals();
        };
        const num = (v) => (v === '' ? '' : Number(v));
        const n = (key) => `lines.${idx}.${key}`;
        const descInput = h('input', { name: n('description'), value: line.description, oninput: update('description'), required: true });
        const priceInput = h('input', { name: n('unitPrice'), type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: toPounds(line.unitPrice), oninput: update('unitPrice', (v) => (v === '' ? '' : toPiasters(Number(v) || 0))) });
        const cell = (label, control, cls = '') => h('div', { class: `field ${cls}` }, h('label', {}, label), control);
        return h(
          'fieldset',
          { class: 'line' },
          h('legend', { class: 'sr-only' }, `${t('invoice.lines')} ${idx + 1}`),
          cell(
            t('invoice.item'),
            h(
              'select',
              {
                name: n('itemId'),
                onchange: (e) => {
                  line.itemId = e.target.value;
                  const item = state.items.find((i) => i.id === line.itemId);
                  if (item) {
                    line.description = item.name;
                    descInput.value = item.name;
                    if (item.salePrice) {
                      line.unitPrice = item.salePrice;
                      priceInput.value = toPounds(item.salePrice);
                    }
                  }
                  totalEl.textContent = i18n.money(calcLine(line).total);
                  drawTotals();
                },
              },
              itemOptions.map((o) => h('option', { value: o.value, selected: o.value === line.itemId }, o.label)),
            ),
            'c-item',
          ),
          cell(t('invoice.description'), descInput, 'c-desc'),
          cell(t('common.qty'), h('input', { name: n('qty'), type: 'number', step: 'any', min: '0', inputmode: 'decimal', value: line.qty, oninput: update('qty', num) }), 'c-sm'),
          cell(t('invoice.unitPrice'), priceInput, 'c-md'),
          cell(t('invoice.discountPct'), h('input', { name: n('discountPct'), type: 'number', step: 'any', min: '0', max: '100', inputmode: 'decimal', value: line.discountPct, oninput: update('discountPct', num) }), 'c-sm'),
          cell(t('invoice.taxRate'), h('input', { name: n('taxRate'), type: 'number', step: 'any', min: '0', max: '100', inputmode: 'decimal', value: line.taxRate, oninput: update('taxRate', num) }), 'c-sm'),
          h('div', { class: 'field c-total' }, h('label', {}, t('invoice.lineTotal')), totalEl),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-ghost btn-icon',
              'aria-label': t('invoice.removeLine'),
              disabled: draft.lines.length === 1,
              onclick: () => {
                draft.lines.splice(idx, 1);
                drawLines();
                drawTotals();
              },
            },
            icon('trash'),
          ),
        );
      }),
    );
  };

  const form = h('form', { class: 'form invoice-form', novalidate: true });
  const header = h(
    'div',
    { class: 'form-grid' },
    field({
      label: t('invoice.customer'),
      name: 'customerId',
      type: 'select',
      value: draft.customerId,
      options: [{ value: '', label: t('invoice.chooseCustomer') }, ...state.customers.map((c) => ({ value: c.id, label: c.name }))],
      attrs: { onchange: (e) => (draft.customerId = e.target.value) },
    }),
    field({ label: t('invoice.issueDate'), name: 'issueDate', type: 'date', value: draft.issueDate, attrs: { onchange: (e) => (draft.issueDate = e.target.value) } }),
    field({ label: t('invoice.dueDate'), name: 'dueDate', type: 'date', value: draft.dueDate, attrs: { onchange: (e) => (draft.dueDate = e.target.value) } }),
  );

  const save = (thenIssue) => {
    const result = validateInvoice(draft);
    if (!isInvoiceValid(result)) {
      const flat = { ...result.header };
      result.lines.forEach((errs, i) => Object.entries(errs).forEach(([k, v]) => (flat[`lines.${i}.${k}`] = v)));
      showErrors(form, flat, t);
      ctx.toast(result.header.lines ? t(result.header.lines) : t('common.fixErrors'), 'error');
      return;
    }
    const saved = attempt(ctx, () => A.saveInvoice(ctx.store, draft), form);
    if (!saved) return;
    if (thenIssue) {
      ctx.confirm(t('invoice.issueConfirm'), { okLabel: t('invoice.issue') }).then((ok) => {
        if (!ok) return ctx.navigate(`#/invoices/${saved.id}`);
        const issued = attempt(ctx, () => A.issueInvoice(ctx.store, saved.id));
        if (issued) ctx.toast(t('invoice.issued', { number: issued.number }));
        ctx.navigate(`#/invoices/${saved.id}`);
      });
    } else {
      ctx.toast(t('common.saved'));
      ctx.navigate(`#/invoices/${saved.id}`);
    }
  };

  form.append(
    header,
    h('h2', {}, t('invoice.lines')),
    linesHost,
    button(t('invoice.addLine'), {
      iconName: 'plus',
      onclick: () => {
        draft.lines.push(emptyLine(vat));
        drawLines();
        drawTotals();
        linesHost.lastElementChild?.querySelector('select')?.focus();
      },
    }),
    h(
      'div',
      { class: 'form-foot' },
      field({ label: t('common.notes'), name: 'notes', type: 'textarea', value: draft.notes, attrs: { oninput: (e) => (draft.notes = e.target.value) } }),
      totalsHost,
    ),
    h(
      'div',
      { class: 'sticky-actions' },
      linkButton(t('common.cancel'), existing ? `#/invoices/${existing.id}` : '#/invoices', { variant: 'ghost' }),
      button(t('invoice.saveDraft'), { onclick: () => save(false) }),
      button(t('invoice.issue'), { variant: 'primary', onclick: () => save(true) }),
    ),
  );
  form.addEventListener('submit', (e) => e.preventDefault());

  drawLines();
  drawTotals();
  return h('div', { class: 'page' }, pageHeader(existing ? t('invoice.edit') : t('invoice.new')), form);
}

/* ---------------- Detail / printable document ---------------- */

export function invoiceDocument(ctx, inv) {
  const { t, i18n, state } = ctx;
  const s = state.settings;
  const c = calcInvoice(inv);
  const cust = state.customers.find((x) => x.id === inv.customerId) ?? {};
  const companyName = (i18n.lang === 'ar' ? s.companyNameAr : s.companyName) || s.companyName || s.companyNameAr || t('app.name');
  const isDraft = inv.status === 'draft';

  return h(
    'article',
    { class: `invoice-doc${isDraft ? ' is-draft' : ''}${inv.status === 'cancelled' ? ' is-cancelled' : ''}` },
    h(
      'header',
      { class: 'doc-head' },
      h(
        'div',
        { class: 'doc-from' },
        h('h2', {}, companyName),
        s.address ? h('p', {}, s.address) : null,
        h('p', {}, [s.phone, s.email].filter(Boolean).join('  |  ')),
        s.taxId ? h('p', {}, `${t('invoice.taxId')}: ${s.taxId}`) : null,
        s.commercialRegister ? h('p', {}, `${t('invoice.cr')}: ${s.commercialRegister}`) : null,
      ),
      h(
        'div',
        { class: 'doc-title' },
        h('h1', {}, isDraft ? t('invoice.draftDoc') : t('invoice.taxInvoice')),
        h('dl', {},
          h('dt', {}, t('invoice.number')), h('dd', {}, inv.number || t('invoice.draftNumber')),
          h('dt', {}, t('invoice.issueDate')), h('dd', {}, i18n.date(inv.issueDate)),
          inv.dueDate ? [h('dt', {}, t('invoice.dueDate')), h('dd', {}, i18n.date(inv.dueDate))] : null,
        ),
      ),
    ),
    h(
      'section',
      { class: 'doc-to' },
      h('h3', {}, t('invoice.billTo')),
      h('p', { class: 'strong' }, cust.name ?? '—'),
      cust.address ? h('p', {}, cust.address) : null,
      cust.taxId ? h('p', {}, `${t('invoice.taxId')}: ${cust.taxId}`) : null,
      cust.phone ? h('p', {}, cust.phone) : null,
    ),
    h(
      'table',
      { class: 'doc-lines' },
      h('thead', {}, h('tr', {},
        h('th', {}, '#'), h('th', {}, t('invoice.description')), h('th', { class: 'num' }, t('common.qty')),
        h('th', { class: 'num' }, t('invoice.unitPrice')), h('th', { class: 'num' }, t('invoice.discountPct')),
        h('th', { class: 'num' }, t('invoice.taxRate')), h('th', { class: 'num' }, t('invoice.lineTotal')))),
      h('tbody', {}, c.lines.map((l, i) =>
        h('tr', {},
          h('td', {}, i18n.num(i + 1)), h('td', {}, l.description), h('td', { class: 'num' }, i18n.num(l.qty)),
          h('td', { class: 'num' }, i18n.money(l.unitPrice, { currency: false })),
          h('td', { class: 'num' }, l.discountPct ? i18n.num(l.discountPct) : '—'),
          h('td', { class: 'num' }, i18n.num(l.taxRate)),
          h('td', { class: 'num' }, i18n.money(l.total, { currency: false }))))),
    ),
    h(
      'div',
      { class: 'doc-bottom' },
      h('div', { class: 'doc-notes' },
        inv.notes ? h('p', {}, inv.notes) : null,
        s.invoiceFooter ? h('p', { class: 'muted' }, s.invoiceFooter) : null,
        h('p', { class: 'muted' }, t('invoice.thankYou')),
        inv.number ? h('div', { class: 'doc-barcode', html: barcodeSvg(inv.number, { symbology: 'code128', height: 40, moduleWidth: 1.4 }) }) : null,
      ),
      h('dl', { class: 'doc-totals' },
        h('dt', {}, t('invoice.subtotal')), h('dd', {}, i18n.money(c.subtotal)),
        c.discountTotal ? [h('dt', {}, t('invoice.discount')), h('dd', {}, i18n.money(-c.discountTotal))] : null,
        h('dt', {}, t('invoice.net')), h('dd', {}, i18n.money(c.netTotal)),
        c.taxByRate.filter((r) => r.rate > 0).map((r) => [h('dt', {}, t('invoice.vatAt', { rate: i18n.num(r.rate) })), h('dd', {}, i18n.money(r.tax))]),
        h('dt', { class: 'grand' }, t('invoice.grandTotal')), h('dd', { class: 'grand' }, i18n.money(c.grandTotal)),
        c.paid ? [h('dt', {}, t('invoice.paid')), h('dd', {}, i18n.money(c.paid)), h('dt', {}, t('invoice.balance')), h('dd', {}, i18n.money(c.balance))] : null,
      ),
    ),
  );
}

export function invoiceDetailView(ctx, params) {
  const { t, i18n, state } = ctx;
  const inv = state.invoices.find((i) => i.id === params.id);
  if (!inv) return emptyState(t('validation.notFound'), linkButton(t('common.back'), '#/invoices'));
  const c = calcInvoice(inv);

  const exportXlsx = () => {
    const head = ['#', t('invoice.description'), t('common.qty'), t('invoice.unitPrice'), t('invoice.discountPct'), t('invoice.taxRate'), t('invoice.net'), t('invoice.vat'), t('invoice.lineTotal')];
    const rows = c.lines.map((l, i) => [i + 1, l.description, Number(l.qty), toPounds(l.unitPrice), Number(l.discountPct) || 0, Number(l.taxRate) || 0, toPounds(l.net), toPounds(l.tax), toPounds(l.total)]);
    const sum = [[], ['', t('invoice.net'), '', '', '', '', toPounds(c.netTotal)], ['', t('invoice.vat'), '', '', '', '', '', toPounds(c.taxTotal)], ['', t('invoice.grandTotal'), '', '', '', '', '', '', toPounds(c.grandTotal)]];
    download(`${inv.number || 'draft'}.xlsx`, buildXlsx([{ name: inv.number || 'Draft', rtl: i18n.dir === 'rtl', rows: [head, ...rows, ...sum] }]), XLSX_MIME);
  };

  const payDialog = () => {
    const form = h(
      'form',
      { class: 'form', novalidate: true },
      h('div', { class: 'form-grid' },
        field({ label: t('invoice.amount'), name: 'amount', type: 'money', value: c.balance, required: true }),
        field({ label: t('common.date'), name: 'date', type: 'date', value: today(), required: true }),
        field({ label: t('invoice.method'), name: 'method', type: 'select', value: 'cash',
          options: ['cash', 'bank', 'instapay', 'wallet', 'cheque'].map((m) => ({ value: m, label: t(`invoice.method.${m}`) })) }),
      ),
      h('div', { class: 'dialog-actions' }, button(t('invoice.recordPayment'), { variant: 'primary', type: 'submit' })),
    );
    const m = modal(t('invoice.recordPayment'), form, { t });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = { amount: readMoney(form.amount.value), date: form.date.value, method: form.method.value };
      if (attempt(ctx, () => A.addPayment(ctx.store, inv.id, data), form)) {
        m.close();
        ctx.toast(t('invoice.paymentSaved'));
        ctx.refresh();
      }
    });
  };

  const actions = [];
  if (inv.status === 'draft') {
    actions.push(
      linkButton(t('common.edit'), `#/invoices/${inv.id}/edit`),
      button(t('common.delete'), {
        variant: 'ghost',
        iconName: 'trash',
        onclick: async () => {
          if (!(await ctx.confirm(t('common.confirmDelete', { name: t('invoice.draftNumber') }), { danger: true, okLabel: t('common.delete') }))) return;
          if (attempt(ctx, () => A.deleteInvoice(ctx.store, inv.id)) !== undefined || !ctx.state.invoices.some((i) => i.id === inv.id)) {
            ctx.toast(t('common.deleted'));
            ctx.navigate('#/invoices');
          }
        },
      }),
      button(t('invoice.issue'), {
        variant: 'primary',
        onclick: async () => {
          if (!(await ctx.confirm(t('invoice.issueConfirm'), { okLabel: t('invoice.issue') }))) return;
          const issued = attempt(ctx, () => A.issueInvoice(ctx.store, inv.id));
          if (issued) ctx.toast(t('invoice.issued', { number: issued.number }));
          ctx.refresh();
        },
      }),
    );
  }
  if (['issued', 'partial'].includes(inv.status)) actions.push(button(t('invoice.recordPayment'), { variant: 'primary', onclick: payDialog }));
  if (inv.status === 'issued' && !c.paid) {
    actions.push(
      button(t('invoice.cancel'), {
        variant: 'ghost',
        onclick: async () => {
          if (!(await ctx.confirm(t('invoice.cancelConfirm'), { danger: true, okLabel: t('invoice.cancel') }))) return;
          attempt(ctx, () => A.cancelInvoice(ctx.store, inv.id));
          ctx.refresh();
        },
      }),
    );
  }
  actions.push(
    button(t('common.duplicate'), {
      onclick: () => {
        const copy = attempt(ctx, () => A.duplicateInvoice(ctx.store, inv.id));
        if (copy) ctx.navigate(`#/invoices/${copy.id}/edit`);
      },
    }),
    button(t('common.exportExcel'), { iconName: 'excel', onclick: exportXlsx }),
    button(t('common.print'), { iconName: 'print', onclick: () => window.print() }),
  );

  return h(
    'div',
    { class: 'page' },
    h('div', { class: 'no-print' },
      h('a', { href: '#/invoices', class: 'back' }, t('common.back')),
      pageHeader(`${inv.number || t('invoice.draftNumber')}`, badge(isOverdue(inv, today()) ? 'overdue' : inv.status, t)),
      h('div', { class: 'row-actions' }, actions),
      h('p', { class: 'hint' }, t('invoice.printHint')),
    ),
    h('div', { class: 'print-area' }, invoiceDocument(ctx, inv)),
    inv.payments?.length
      ? h('section', { class: 'panel no-print' }, h('h2', {}, t('invoice.payments')),
          table([
            { label: t('common.date'), render: (p) => i18n.date(p.date) },
            { label: t('invoice.method'), render: (p) => t(`invoice.method.${p.method}`) },
            { label: t('invoice.amount'), num: true, render: (p) => i18n.money(p.amount) },
          ], inv.payments))
      : null,
  );
}
