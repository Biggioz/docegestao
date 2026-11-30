const allowed = new Set([
  'home',
  'analytics',
  'sales',
  'result',
  'cost',
  'order',
  'orders',
  'customers',
  'calendar',
  'products',
  'recipes',
  'production',
  'allocated',
  'stock',
  'finance',
  'intelligence',
  'settings',
  'import-sheet',
  ...Array.from({ length: 10 }, (_, i) => `int-${i + 1}`),
  ...Array.from({ length: 6 }, (_, i) => `future-${i}`),
]);
export function routeHref(name, values = {}) {
  if (!allowed.has(name)) return '#home';
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  return '#' + name + (query.size ? '?' + query : '');
}
export function readRoute(hash = '') {
  const raw = String(hash).replace(/^#/, '').slice(0, 2400),
    [name = 'home', query = ''] = raw.split('?');
  return {
    name: allowed.has(name || 'home') ? name || 'home' : 'not-found',
    params: new URLSearchParams(query),
  };
}
export function returnHref(value, fallback = '#home') {
  if (typeof value !== 'string' || !value.startsWith('#') || value.length > 1600) return fallback;
  const r = readRoute(value);
  if (r.name === 'not-found' || r.params.has('returnTo')) return fallback;
  return routeHref(r.name, Object.fromEntries(r.params));
}
export function validDay(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value || '')) return '';
  const d = new Date(value + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : '';
}
export function periodValues(params) {
  return { from: validDay(params.get('from')), to: validDay(params.get('to')) };
}
