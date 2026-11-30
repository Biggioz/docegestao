import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { today } from '../src/operations.js';

// Disposable, fictional data only. Never opens the business database or loads .env.
const origin = 'http://127.0.0.1:3217';
const system = await createApp({
  dataDir: path.resolve('artifacts/finance-007-demo'),
  origin,
  port: 3217,
});
const server = system.app.listen(3217, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
let cookie = '',
  csrf = '';
async function call(url, body, method = 'POST') {
  const res = await fetch(origin + '/api' + url, {
    method: body === undefined ? 'GET' : method,
    headers: {
      Origin: origin,
      Cookie: cookie,
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      'Idempotency-Key': randomUUID(),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
  const data = await res.json();
  if (data.csrf) csrf = data.csrf;
  if (!res.ok) throw Error('Demonstração: ' + res.status);
  return data;
}
const account = {
  name: 'Pessoa fictícia',
  company: 'FICTÍCIA · Finanças 0.7',
  email: 'finance-007@example.test',
  password: 'Ficticio-Finance-2026!',
};
try {
  await call('/auth/register', account);
} catch {
  await call('/auth/login', { email: account.email, password: account.password });
}
const data = await call('/data');
if (!data.product.length) {
  const product = await call('/products', {
    name: 'Brownie · exemplo fictício',
    price: 500,
    shelfDays: 3,
  });
  const ingredient = await call('/ingredients', {
    name: 'Chocolate · fictício',
    unit: 'g',
    minimum: 0,
  });
  await call('/price-references', {
    ingredientId: ingredient.id,
    amount: 1000000,
    total: 3600,
    date: today(),
    source: 'Exemplo fictício',
  });
  await call('/recipes', {
    productId: product.id,
    yield: 20,
    lines: [{ ingredientId: ingredient.id, amount: 250000 }],
    energy: { kind: 'none' },
    extra: 0,
    extraComplete: true,
  });
  await call('/finance/costs', {
    name: 'Parcela da assinatura · fictícia',
    kind: 'subscription',
    frequency: 'monthly',
    behavior: 'no',
    scope: 'business',
    includedInRecipe: 'no',
    productId: product.id,
    amount: 10000,
    evidence: 'Exemplo fictício para validação',
  });
  await call('/finance/costs', {
    name: 'Conta de energia · fictícia',
    kind: 'energy',
    frequency: 'monthly',
    behavior: 'partly',
    scope: 'shared',
    businessShareBps: 5000,
    fixedPart: 2000,
    amount: 10000,
    includedInRecipe: 'unknown',
    evidence: 'Exemplo parcial: falta conferir uso na receita',
  });
  await call(
    '/finance/goals',
    { month: today().slice(0, 7), version: 0, revenue: 200000, profit: 50000 },
    'PUT',
  );
}
console.log('Demonstração fictícia 0.7 disponível em ' + origin + '/#finance');
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(() => {
      system.db.close();
      process.exit(0);
    }),
  );
