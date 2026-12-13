import { h, svg, showErrors } from './dom.js';
import { toPiasters, toPounds } from '../core/money.js';

export const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24"><path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 4v4h6V4z"/></svg>',
  invoices: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/></svg>',
  inventory: '<svg viewBox="0 0 24 24"><path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/></svg>',
  costing: '<svg viewBox="0 0 24 24"><path d="M5 3h14v18H5zM8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M16 11v6"/></svg>',
  production: '<svg viewBox="0 0 24 24"><path d="M3 21V10l5 3V10l5 3V5h3l2 16zM3 21h18"/></svg>',
  customers: '<svg viewBox="0 0 24 24"><path d="M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 000-6M19 15c2 1 3 3 3 6"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1V21a2 2 0 01-4 0v-.1a1.6 1.6 0 00-2.6-1.1l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.6 1.6 0 003.9 15H3a2 2 0 010-4h.1a1.6 1.6 0 001.1-2.7l-.1-.1a2 2 0 112.8-2.8l.1.1A1.6 1.6 0 009 4.6V3a2 2 0 014 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1A1.6 1.6 0 0019.4 9H21a2 2 0 010 4h-.1a1.6 1.6 0 00-1.5 2z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/></svg>',
  excel: '<svg viewBox="0 0 24 24"><path d="M14 3H6v18h12V7zM14 3v4h4M9 11l5 6M14 11l-5 6"/></svg>',
  barcode: '<svg viewBox="0 0 24 24"><path d="M4 5v14M7 5v14M11 5v14M13 5v14M17 5v14M20 5v14"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><path d="M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2zM12 10v5M12 18v.5"/></svg>',
};

export const icon = (name) => svg(ICONS[name] ?? '');

export function button(label, { variant = 'secondary', iconName, type = 'button', ...attrs } = {}) {
  return h('button', { type, class: `btn btn-${variant}`, ...attrs }, iconName ? icon(iconName) : null, h('span', {}, label));
}

export function linkButton(label, href, { variant = 'secondary', iconName } = {}) {
  return h('a', { href, class: `btn btn-${variant}` }, iconName ? icon(iconName) : null, h('span', {}, label));
}

/**
 * Form field. type: text|number|date|email|tel|select|textarea|checkbox|money
 * `money` fields show pounds but the form value must be converted with readMoney().
 */
export function field({ label, name, type = 'text', value = '', options = [], hint, required, attrs = {}, wide }) {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  let control;
  if (type === 'select') {
    control = h(
      'select',
      { id, name, required, ...attrs },
      options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)),
    );
  } else if (type === 'textarea') {
    control = h('textarea', { id, name, rows: 3, required, ...attrs });
    control.value = value ?? '';
  } else if (type === 'checkbox') {
    return h(
      'label',
      { class: 'field field-check', for: id },
      h('input', { id, name, type: 'checkbox', checked: !!value, ...attrs }),
      h('span', {}, label),
    );
  } else if (type === 'money') {
    control = h('input', {
      id,
      name,
      type: 'number',
      inputmode: 'decimal',
      step: '0.01',
      min: '0',
      required,
      value: value === '' || value === null || value === undefined ? '' : toPounds(value),
      ...attrs,
    });
  } else {
    control = h('input', {
      id,
      name,
      type,
      required,
      value: value ?? '',
      ...(type === 'number' ? { inputmode: 'decimal', step: 'any' } : {}),
      ...attrs,
    });
  }
  return h(
    'div',
    { class: `field${wide ? ' field-wide' : ''}` },
    h('label', { for: id }, label),
    control,
    hint ? h('small', { class: 'hint' }, hint) : null,
  );
}

/** Convert a pounds string from a money input to integer piasters ('' stays ''). */
export function readMoney(v) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  return Number.isFinite(n) ? toPiasters(n) : v;
}

export function badge(status, t, extra = '') {
  return h('span', { class: `badge badge-${status} ${extra}` }, t(`status.${status}`));
}

export function emptyState(text, action) {
  return h('div', { class: 'empty' }, h('p', {}, text), action ?? null);
}

export function pageHeader(title, ...actions) {
  return h('header', { class: 'page-head' }, h('h1', {}, title), h('div', { class: 'page-actions' }, actions));
}

/** Responsive table: rows become cards on narrow screens using data-label. */
export function table(columns, rows, { onRowClick, rowClass } = {}) {
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'data-table' },
      h('thead', {}, h('tr', {}, columns.map((c) => h('th', { class: c.num ? 'num' : '', scope: 'col' }, c.label)))),
      h(
        'tbody',
        {},
        rows.map((r) =>
          h(
            'tr',
            {
              class: [onRowClick ? 'clickable' : '', rowClass?.(r) ?? ''].join(' ').trim() || null,
              onclick: onRowClick ? () => onRowClick(r) : null,
              tabindex: onRowClick ? 0 : null,
              onkeydown: onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : null,
            },
            columns.map((c) => h('td', { class: c.num ? 'num' : '', 'data-label': c.label }, c.render(r))),
          ),
        ),
      ),
    ),
  );
}

/* ---------- Toasts and dialogs ---------- */

export function toast(message, kind = 'ok') {
  let host = document.getElementById('toasts');
  if (!host) {
    host = h('div', { id: 'toasts', 'aria-live': 'polite' });
    document.body.append(host);
  }
  const el = h('div', { class: `toast toast-${kind}` }, message);
  host.append(el);
  setTimeout(() => el.classList.add('out'), 2800);
  setTimeout(() => el.remove(), 3200);
}

export function confirmDialog(message, { t, okLabel, danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = h(
      'dialog',
      { class: 'dialog' },
      h('p', {}, message),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', { class: 'btn btn-secondary', value: 'no', onclick: () => close(false) }, t('common.cancel')),
        h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => close(true) }, okLabel ?? t('common.confirm')),
      ),
    );
    const close = (v) => {
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.addEventListener('cancel', () => resolve(false));
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Modal with arbitrary content; returns { dialog, close }. */
export function modal(title, content, { t } = {}) {
  const dlg = h(
    'dialog',
    { class: 'dialog dialog-wide' },
    h('div', { class: 'dialog-head' }, h('h2', {}, title), h('button', { class: 'btn btn-ghost', onclick: () => close(), 'aria-label': t?.('common.close') ?? 'Close' }, '×')),
    content,
  );
  const close = () => {
    dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return { dialog: dlg, close };
}

/** Run an action; on ValidationError show field errors; return result or undefined. */
export function attempt(ctx, fn, form) {
  try {
    return fn();
  } catch (err) {
    if (err?.name === 'ValidationError') {
      const flat = err.errors?.header ?? err.errors;
      const shown = form ? showErrors(form, flat, ctx.t) : false;
      const firstKey = Object.values(flat ?? {}).find((v) => typeof v === 'string');
      ctx.toast(firstKey && !shown ? ctx.t(firstKey) : ctx.t('common.fixErrors'), 'error');
    } else {
      console.error(err);
      ctx.toast(ctx.t('common.error', { message: err.message }), 'error');
    }
    return undefined;
  }
}
