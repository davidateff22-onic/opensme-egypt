import { createStore, localStorageAdapter } from './core/store.js';
import { createI18n, LANGUAGES } from './core/i18n.js';
import { h } from './ui/dom.js';
import { icon, toast, confirmDialog } from './ui/components.js';
import { saveSettings } from './domain/actions.js';
import { dashboardView } from './ui/views/dashboard.js';
import { invoiceListView, invoiceEditView, invoiceDetailView } from './ui/views/invoices.js';
import { inventoryListView, itemEditView, itemDetailView, labelsView } from './ui/views/inventory.js';
import { costListView, costEditView } from './ui/views/costing.js';
import { productionListView, productionNewView, productionDetailView } from './ui/views/production.js';
import { customersView } from './ui/views/customers.js';
import { settingsView } from './ui/views/settings.js';

const NAV = [
  { key: 'dashboard', href: '#/', primary: true },
  { key: 'invoices', href: '#/invoices', primary: true },
  { key: 'inventory', href: '#/inventory', primary: true },
  { key: 'costing', href: '#/costing', primary: true },
  { key: 'production', href: '#/production', primary: true },
  { key: 'customers', href: '#/customers' },
  { key: 'settings', href: '#/settings' },
];

const ROUTES = [
  ['/', dashboardView],
  ['/invoices', invoiceListView],
  ['/invoices/new', invoiceEditView],
  ['/invoices/:id', invoiceDetailView],
  ['/invoices/:id/edit', invoiceEditView],
  ['/inventory', inventoryListView],
  ['/inventory/new', itemEditView],
  ['/inventory/:id', itemDetailView],
  ['/inventory/:id/edit', itemEditView],
  ['/inventory/:id/labels', labelsView],
  ['/costing', costListView],
  ['/costing/new', costEditView],
  ['/costing/:id', costEditView],
  ['/production', productionListView],
  ['/production/new', productionNewView],
  ['/production/:id', productionDetailView],
  ['/customers', customersView],
  ['/settings', settingsView],
];

/** Match a path against route patterns; returns [view, params, pattern]. */
export function matchRoute(path) {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  for (const [pattern, view] of ROUTES) {
    const pp = pattern.split('/').filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {};
    const ok = pp.every((seg, i) => {
      if (seg.startsWith(':')) {
        params[seg.slice(1)] = decodeURIComponent(parts[i]);
        return true;
      }
      return seg === parts[i];
    });
    if (ok) return [view, params, pattern];
  }
  return [dashboardView, {}, '/'];
}

function queryParams() {
  const q = location.hash.split('?')[1] ?? '';
  return Object.fromEntries(new URLSearchParams(q));
}

const store = createStore(localStorageAdapter());
const root = document.getElementById('app');

function makeCtx() {
  const { language, digits } = store.state.settings;
  const i18n = createI18n(language, digits);
  return {
    store,
    get state() {
      return store.state;
    },
    i18n,
    t: i18n.t,
    navigate: (hash) => {
      if (location.hash === hash) render();
      else location.hash = hash;
    },
    refresh: () => render(),
    toast,
    confirm: (msg, opts = {}) => confirmDialog(msg, { t: i18n.t, ...opts }),
    query: queryParams(),
  };
}

function shell(ctx, active, content) {
  const { t } = ctx;
  const navLink = (n, cls) =>
    h(
      'a',
      { href: n.href, class: `${cls}${active === n.key ? ' active' : ''}`, 'aria-current': active === n.key ? 'page' : null },
      icon(n.key),
      h('span', {}, t(`nav.${n.key}`)),
    );
  const other = LANGUAGES.find((l) => l.code !== ctx.i18n.lang);
  const company = ctx.state.settings[ctx.i18n.lang === 'ar' ? 'companyNameAr' : 'companyName'] || ctx.state.settings.companyName;

  return [
    h('a', { href: '#main', class: 'skip' }, t('app.skip')),
    h(
      'aside',
      { class: 'sidebar' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('div', {}, h('strong', {}, t('app.name')), company ? h('small', {}, company) : null)),
      h('nav', { 'aria-label': t('app.menu') }, NAV.map((n) => navLink(n, 'side-link'))),
    ),
    h(
      'div',
      { class: 'topbar' },
      h('div', { class: 'brand brand-compact' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('strong', {}, t('app.name'))),
      h(
        'div',
        { class: 'topbar-actions' },
        h('a', { href: '#/customers', class: `top-link${active === 'customers' ? ' active' : ''}`, 'aria-label': t('nav.customers') }, icon('customers')),
        h('a', { href: '#/settings', class: `top-link${active === 'settings' ? ' active' : ''}`, 'aria-label': t('nav.settings') }, icon('settings')),
        h(
          'button',
          {
            class: 'lang-toggle',
            lang: other.code,
            onclick: () => {
              saveSettings(store, { language: other.code });
              render();
            },
          },
          icon('globe'),
          h('span', {}, other.label),
        ),
      ),
    ),
    h('main', { id: 'main', class: 'main', tabindex: '-1' }, content),
    h('nav', { class: 'bottom-nav', 'aria-label': t('app.menu') }, NAV.filter((n) => n.primary).map((n) => navLink(n, 'bottom-link'))),
  ];
}

let lastPath = null;
function render() {
  const path = location.hash.replace(/^#/, '') || '/';
  const [view, params, pattern] = matchRoute(path);
  const ctx = makeCtx();
  document.documentElement.lang = ctx.i18n.lang;
  document.documentElement.dir = ctx.i18n.dir;
  document.title = `${ctx.t('app.name')}`;
  const section = pattern === '/' ? 'dashboard' : pattern.split('/')[1];
  let content;
  try {
    content = view(ctx, params);
  } catch (err) {
    console.error(err);
    content = h('div', { class: 'empty' }, h('p', {}, ctx.t('common.error', { message: err.message })));
  }
  root.replaceChildren(...shell(ctx, section, content));
  if (lastPath !== path) {
    window.scrollTo(0, 0);
    lastPath = path;
  }
}

window.addEventListener('hashchange', render);
render();
