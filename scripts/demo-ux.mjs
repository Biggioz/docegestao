// Cria apenas uma empresa de demonstração nova. Nunca substitui registros existentes.
// Credenciais de uma conta LOCAL de testes devem ser fornecidas por stdin como JSON.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
const base = process.env.APP_ORIGIN || 'http://127.0.0.1:3210';
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname))
  throw new Error('Demonstração permitida somente no servidor local.');
const credentials = JSON.parse(fs.readFileSync(0, 'utf8'));
let cookie = '',
  csrf = '';
async function request(route, body, method = 'POST') {
  const response = await fetch(base + '/api' + route, {
    method: body === undefined ? 'GET' : method,
    headers: {
      Origin: base,
      Cookie: cookie,
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      'Idempotency-Key': randomUUID(),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const next = response.headers.get('set-cookie');
  if (next) cookie = next.split(';')[0];
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  if (result.csrf) csrf = result.csrf;
  return result;
}
const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date()),
  after = (n) =>
    new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
await request('/auth/login', credentials);
const me = await request('/me');
const name = 'DEMONSTRAÇÃO — Planejamento';
let tenant = me.memberships.find((t) => t.name === name);
if (tenant) {
  console.log(
    JSON.stringify({
      tenantId: tenant.id,
      message: 'Demonstração já existe. Registros preservados.',
    }),
  );
  process.exit(0);
}
tenant = await request('/tenants', { name });
await request('/tenants/switch', { tenantId: tenant.id });
const p = await request('/products', {
  name: 'Brownie tradicional',
  price: 800,
  shelfDays: 3,
  minMargin: 30,
});
const defs = [
  ['Chocolate meio amargo', 'g', 1000000, 3600, 180000],
  ['Ovos', 'un', 12000, 1200, 1500],
  ['Açúcar refinado', 'g', 1000000, 500, 120000],
  ['Manteiga', 'g', 200000, 1200, 60000],
];
const ingredients = [];
for (const [name, unit] of defs)
  ingredients.push(await request('/ingredients', { name, unit, minimum: 0 }));
const purchase = await request('/purchases', {
  documentKey: 'DEMO-UX-' + date,
  supplier: 'Fornecedor fictício · demonstração',
  date,
  lines: defs.map((d, i) => ({
    category: 'ingredient',
    ingredientId: ingredients[i].id,
    description: d[0],
    amount: d[2],
    total: d[3],
  })),
});
await request(`/purchases/${purchase.id}/receive`, {
  version: purchase.version,
  lines: defs.map((d, index) => ({
    index,
    amount: d[2],
    expires: after(14),
    batch: 'DEMO-' + index,
  })),
});
const recipe = await request('/recipes', {
  productId: p.id,
  yield: 6,
  lines: defs.map((d, i) => ({ ingredientId: ingredients[i].id, amount: d[4] })),
  energy: { kind: 'unknown' },
  extra: 0,
  extraComplete: false,
});
await request('/production', { recipeId: recipe.id, batches: 1, output: 6, expires: after(2) });
await request('/recipes', {
  productId: p.id,
  yield: 12,
  lines: defs.map((d, i) => ({ ingredientId: ingredients[i].id, amount: d[4] * 2 })),
  energy: { kind: 'unknown' },
  extra: 0,
  extraComplete: false,
});
const customer = await request('/customers', { name: 'Cliente fictícia · demonstração' });
const order = await request('/orders', {
  customerId: customer.id,
  items: [{ productId: p.id, quantity: 30 }],
  dueAt: after(1) + 'T16:00:00-03:00',
  mode: 'pickup',
  notes: 'Cenário fictício para validar a interface. Não é uma venda real.',
});
await request(`/orders/${order.id}/status`, { version: order.version, status: 'accepted' });
const insights = await request('/insights');
console.log(
  JSON.stringify({
    tenantId: tenant.id,
    company: name,
    requested: 30,
    ready: 6,
    toProduce: insights.plans[0].units,
    missing: insights.shopping
      .filter((i) => i.missing)
      .map((i) => ({ name: i.name, missing: i.missing / 1000, unit: i.unit })),
  }),
);
