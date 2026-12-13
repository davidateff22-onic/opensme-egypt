/** Random, collision-resistant ids that work in browsers and Node. */
export function newId(prefix = '') {
  const c = globalThis.crypto;
  const raw = c?.randomUUID
    ? c.randomUUID().replace(/-/g, '').slice(0, 16)
    : Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return prefix ? `${prefix}_${raw}` : raw;
}

/** Format a document number: INV-2026-0007 */
export function docNumber(prefix, year, seq, pad = 4) {
  return `${prefix}-${year}-${String(seq).padStart(pad, '0')}`;
}

/** Today's date as YYYY-MM-DD in local time. */
export function today(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return today(new Date(y, m - 1, d + days));
}
