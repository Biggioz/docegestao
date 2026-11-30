import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
const scenarioDay = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offset * 86400000));
import { createCloudWorker } from '../dist/server/index.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../drizzle/0000_cloud_state.sql', import.meta.url), 'utf8'));
let conflicting = false;
const admissionFixture = 'fixture-code-only';
const env = {
  ACCESS_CODE_HASH: createHash('sha256').update(admissionFixture).digest('hex'),
  DB: {
    prepare(query) {
      return {
        bind(...values) {
          return {
            async first() {
              return sql.prepare(query).get(...values) || null;
            },
            async run() {
              if (conflicting && query.startsWith('UPDATE cloud_state')) {
                conflicting = false;
                return { meta: { changes: 0 } };
              }
              const out = sql.prepare(query).run(...values);
              return { meta: { changes: out.changes } };
            },
          };
        },
      };
    },
  },
};
const worker = createCloudWorker({ origin: 'https://example.com' });
const base = 'https://example.com';
function client(id, autoAdmit = true) {
  return {
    csrf: '',
    async req(path, body, method = 'POST', key = randomUUID(), extra = {}) {
      const headers = {
        'oai-authenticated-user-id': id,
        'oai-authenticated-user-email': id + '@example.test',
        Origin: base,
        'Content-Type': 'application/json',
        'X-CSRF-Token': this.csrf,
        'Idempotency-Key': key,
        ...extra,
      };
      const response = await worker.fetch(
        new Request(base + '/api' + path, {
          method: body === undefined ? 'GET' : method,
          headers,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
        env,
      );
      const value = await response.json();
      if (value.code === 'ACCESS_CODE_REQUIRED' && autoAdmit) {
        const gate = await this.req('/access/redeem', { code: admissionFixture });
        assert.equal(gate.status, 200);
        return this.req(path, body, method, key, extra);
      }
      if (value.csrf) this.csrf = value.csrf;
      return { status: response.status, value };
    },
    async ok(...args) {
      const out = await this.req(...args);
      assert.ok(out.status < 300, JSON.stringify(out));
      return out.value;
    },
  };
}
const a = client('owner-a'),
  b = client('owner-b');
let me, product, ingredient;
before(async () => {
  me = await a.ok('/me');
  await b.ok('/me');
});
after(() => sql.close());

test('referência compartilhada, tempo versionado e preço revisado persistem sem gerar fatos operacionais', async () => {
  // Independent fixture: no dependency on the order in which the other tests run.
  const c = client('simple-finance-cloud'),
    other = client('simple-finance-other');
  const me = await c.ok('/me');
  await other.ok('/me');
  const ingredient = await c.ok('/ingredients', {
    name: 'Chocolate financeiro fictício',
    unit: 'g',
    minimum: 0,
  });
  await c.ok('/price-references', {
    ingredientId: ingredient.id,
    amount: 1000000,
    total: 3600,
    date: '2026-11-07',
    source: 'Teste fictício',
  });
  const p = await c.ok('/products', {
    name: 'Brownie financeiro fictício',
    kind: 'made',
    price: 650,
  });
  const rec = await c.ok('/recipes', {
    productId: p.id,
    yield: 20,
    lines: [{ ingredientId: ingredient.id, amount: 250000 }],
    energy: { kind: 'none' },
    extra: 0,
    extraComplete: true,
  });
  const before = await c.ok('/data');
  const input = {
    version: 0,
    mode: 'monthly',
    monthlyPay: 100000,
    productiveMinutes: 3000,
    feesBps: 0,
    defaultMarginBps: 3000,
  };
  const key = randomUUID();
  const settings = await c.ok('/finance/settings', input, 'PUT', key);
  assert.equal((await c.ok('/finance/settings', input, 'PUT', key)).id, settings.id);
  assert.equal((await c.req('/finance/settings', input, 'PUT')).status, 409);
  const work = {
    recipeId: rec.id,
    version: rec.version,
    activeMinutes: 90,
    passiveMinutes: 40,
    includedLabor: 0,
    costsReviewed: true,
    review: 'observed',
  };
  const wkey = randomUUID();
  const version = await c.ok(`/recipes/${p.id}/work`, work, 'POST', wkey);
  assert.equal((await c.ok(`/recipes/${p.id}/work`, work, 'POST', wkey)).id, version.id);
  assert.equal((await c.req(`/recipes/${p.id}/work`, work)).status, 409);
  const s = await c.ok('/finance/simple-simulate', { productId: p.id, month: '2026-11' });
  assert.equal(s.reference.total, 900);
  assert.equal(s.reference.unit, 45);
  assert.equal(s.inputs.hourlyTarget, 2000);
  assert.equal(s.laborTarget, 3000);
  assert.equal(s.variableUnitCost, 195);
  assert.equal(s.recommendation.price, 279);
  assert.equal((await other.req(`/finance/ingredients/${ingredient.id}/references`)).status, 404);
  assert.equal(
    (await c.ok(`/finance/ingredients/${ingredient.id}/references`)).references[0].total,
    3600,
  );
  assert.equal((await other.req('/finance/simple-simulate', { productId: p.id })).status, 404);
  assert.equal(
    (await c.req('/finance/simple-simulate', { productId: p.id, expectedTenantId: 'different' }))
      .status,
    409,
  );
  const after = await c.ok('/data');
  for (const type of ['lot', 'payment', 'expense', 'production', 'finished'])
    assert.deepEqual(after[type], before[type]);
  assert.deepEqual(
    after.recipe.find((x) => x.id === rec.id),
    before.recipe.find((x) => x.id === rec.id),
  );
  const apply = {
    productId: p.id,
    confirm: true,
    productVersion: p.version,
    recipeId: s.recipeId,
    recipeVersion: s.recipeVersion,
    settingsVersion: s.settingsVersion,
  };
  assert.equal((await c.req('/finance/apply-price', { ...apply, settingsVersion: 0 })).status, 409);
  const priceKey = randomUUID();
  const updated = await c.ok('/finance/apply-price', apply, 'POST', priceKey);
  assert.equal(updated.price, 279);
  assert.equal(
    (await c.ok('/finance/apply-price', apply, 'POST', priceKey)).version,
    updated.version,
  );
  assert.equal((await c.ok('/me')).financialSettings.version, settings.version);
  assert.equal((await other.ok('/me')).financialSettings.version, 0);
  assert.equal((await c.ok(`/finance/products/${p.id}/price-history`)).length, 1);
  assert.equal((await other.req(`/finance/products/${p.id}/price-history`)).status, 404);
});

test('Sites exige identidade, guarda dados em D1 e não cria autenticação de senha paralela', async () => {
  const anonymous = await worker.fetch(new Request(base + '/api/me'), env);
  assert.equal(anonymous.status, 401);
  assert.equal((await a.req('/auth/login', {})).status, 503);
  assert.equal((await a.req('/assets', {})).status, 503);
  assert.equal(me.runtime.financeVisual, 1);
  assert.equal(me.role, 'owner');
  assert.ok((await a.ok('/data')).order.length > 50);
  const other = await b.ok('/me');
  assert.notEqual(other.tenant.id, me.tenant.id);
});

test('núcleo financeiro mantém fontes e 45 centavos, receita guiada persiste sem movimento', async () => {
  const before = await a.ok('/data');
  ingredient = await a.ok('/ingredients', { name: 'Chocolate teste nuvem', unit: 'g', minimum: 0 });
  await a.ok('/price-references', {
    ingredientId: ingredient.id,
    amount: 1000000,
    total: 3600,
    date: '2026-11-07',
    source: 'Preço manual fictício',
  });
  product = await a.ok('/products', {
    name: 'Brownie teste nuvem',
    kind: 'made',
    shelfDays: 3,
    price: 500,
  });
  await a.ok('/recipes', {
    productId: product.id,
    yield: 20,
    lines: [{ ingredientId: ingredient.id, amount: 250000 }],
    energy: { kind: 'none' },
    extra: 0,
    extraComplete: true,
  });
  const s = await a.ok('/finance/simulate', {
    productId: product.id,
    month: '2026-11',
    expectedTenantId: me.tenant.id,
    expectedUserId: me.user.id,
  });
  assert.equal(s.knownUnitCost, 45);
  assert.equal(s.reference.total, 900);
  assert.equal(s.recommendation, null);
  const after = await a.ok('/data');
  for (const type of ['lot', 'payment', 'expense', 'production', 'finished'])
    assert.deepEqual(after[type], before[type]);
});

test('autorização de objetos, CSRF e origem resistem à troca de identidade e empresa', async () => {
  assert.equal((await b.req('/records/product/' + product.id)).status, 404);
  assert.equal(
    (
      await a.req('/products', { name: 'Sem csrf' }, 'POST', randomUUID(), {
        'X-CSRF-Token': 'errado',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await a.req('/products', { name: 'Origem errada' }, 'POST', randomUUID(), {
        Origin: 'https://evil.example',
      })
    ).status,
    403,
  );
  assert.equal(
    (await a.req('/finance/simulate', { productId: product.id, expectedTenantId: 'outra' })).status,
    409,
  );
});

test('paginação da interface, consultas e gráficos não alteram versão do estado salvo', async () => {
  const before = sql.prepare('SELECT owner,revision FROM cloud_state ORDER BY owner').all();
  await a.ok('/finance/dashboard?month=2026-11');
  await a.ok('/insights');
  await a.ok('/analytics');
  await a.ok('/drafts');
  assert.deepEqual(
    sql.prepare('SELECT owner,revision FROM cloud_state ORDER BY owner').all(),
    before,
  );
});

test('conflito no CAS não publica alteração parcial e repetição idempotente não duplica', async () => {
  const before = await a.ok('/data'),
    key = randomUUID();
  conflicting = true;
  assert.equal(
    (
      await a.req(
        '/products',
        { name: 'Produto concorrente', shelfDays: 2, price: 100 },
        'POST',
        key,
      )
    ).status,
    409,
  );
  assert.deepEqual(await a.ok('/data'), before);
  const p = await a.ok(
    '/products',
    { name: 'Produto concorrente', shelfDays: 2, price: 100 },
    'POST',
    key,
  );
  assert.equal(
    (
      await a.ok(
        '/products',
        { name: 'Produto concorrente', shelfDays: 2, price: 100 },
        'POST',
        key,
      )
    ).id,
    p.id,
  );
  assert.equal((await a.ok('/data')).product.filter((x) => x.id === p.id).length, 1);
});

test('rascunho retoma após nova requisição e meta usa a revisão persistida', async () => {
  const draft = await a.ok(
    '/drafts/cloud-test',
    {
      kind: 'product',
      version: 0,
      scope: { tenantId: me.tenant.id, userId: me.user.id },
      data: {
        values: [{ name: 'name', value: 'Retomar na nuvem', checked: false }],
        step: 0,
        counts: {},
      },
    },
    'PUT',
  );
  assert.equal((await a.ok('/drafts/cloud-test')).data.values[0].value, 'Retomar na nuvem');
  assert.equal(
    (
      await a.req(
        '/drafts/cloud-test',
        { kind: 'product', version: 0, data: { values: [], step: 0, counts: {} } },
        'PUT',
      )
    ).status,
    409,
  );
  const dashboard = await a.ok('/finance/dashboard?month=2026-11');
  await a.ok(
    '/finance/goals',
    { month: '2026-11', version: dashboard.goal.version, revenue: 900000, profit: 250000 },
    'PUT',
  );
  assert.equal((await a.ok('/finance/dashboard?month=2026-11')).goal.revenue, 900000);
  assert.equal(draft.version, 1);
});

test('resumo privado mantém confirmação histórica e invalida o link após alteração material', async () => {
  const customer = await a.ok('/customers', {
    name: 'Cliente sintético nuvem',
    phone: '+5511999994321',
    marketing: false,
  });
  const input = {
    customerId: customer.id,
    items: [{ productId: product.id, quantity: 2, price: 500 }],
    dueAt: '2026-11-09T16:00:00-03:00',
    mode: 'pickup',
    discount: 0,
    freight: 0,
    notes: '',
  };
  let order = await a.ok('/orders', input);
  const link = await a.ok(`/orders/${order.id}/link`, { version: order.version }),
    token = new URL(link.url).hash.slice(1);
  const before = await a.ok('/data');
  assert.equal((await a.ok('/public/view', { token })).total, 1000);
  const first = await a.ok('/public/confirm', { token, accept: true });
  assert.equal(
    (await a.ok('/public/confirm', { token, accept: true })).confirmedAt,
    first.confirmedAt,
  );
  assert.deepEqual((await a.ok('/data')).lot, before.lot);
  assert.deepEqual((await a.ok('/data')).payment, before.payment);
  order = await a.ok(
    `/orders/${order.id}`,
    {
      ...input,
      version: order.version,
      items: [{ productId: product.id, quantity: 3, price: 500 }],
    },
    'PUT',
  );
  assert.equal(order.summaryConfirmedAt, null);
  assert.equal((await a.req('/public/view', { token })).status, 410);
  assert.equal((await b.req(`/records/order/${order.id}`)).status, 404);
});

test('compra, recebimento, produção, entrega e pagamento são atômicos e permanecem separados', async () => {
  const date = '2026-11-07';
  const purchase = await a.ok('/purchases', {
    supplier: 'Fornecedor sintético',
    date,
    source: 'manual',
    documentKey: 'cloud-invoice-001',
    lines: [
      {
        description: 'Chocolate',
        ingredientId: ingredient.id,
        amount: 1000000,
        total: 3600,
        category: 'ingredient',
      },
    ],
  });
  const initial = await a.ok('/data');
  const received = await a.ok(`/purchases/${purchase.id}/receive`, {
    version: purchase.version,
    lines: [{ index: 0, amount: 1000000, expires: scenarioDay(30), batch: 'NUVEM' }],
  });
  assert.equal(received.status, 'received');
  assert.equal((await a.ok('/data')).payment.length, initial.payment.length);
  const rec = (await a.ok('/data')).recipe.find((r) => r.productId === product.id);
  const before = await a.ok('/data');
  assert.equal(
    (await a.req('/production', { recipeId: rec.id, batches: 100, expires: scenarioDay(7) }))
      .status,
    409,
  );
  assert.deepEqual((await a.ok('/data')).lot, before.lot);
  const key = randomUUID(),
    payload = { recipeId: rec.id, batches: 1, output: 20, expires: scenarioDay(7) };
  const made = await a.ok('/production', payload, 'POST', key);
  assert.equal((await a.ok('/production', payload, 'POST', key)).id, made.id);
  const customer = await a.ok('/customers', {
    name: 'Retirada sintética',
    phone: '+5511999996789',
    marketing: false,
  });
  let order = await a.ok('/orders', {
    customerId: customer.id,
    items: [{ productId: product.id, quantity: 2, price: 500 }],
    dueAt: '2026-11-09T16:00:00-03:00',
    mode: 'pickup',
    discount: 0,
    freight: 0,
    notes: '',
  });
  order = await a.ok(`/orders/${order.id}/status`, { version: order.version, status: 'accepted' });
  const paymentKey = randomUUID(),
    pay = { version: order.version, amount: 500, method: 'pix' };
  order = await a.ok(`/orders/${order.id}/payment`, pay, 'POST', paymentKey);
  await a.ok(`/orders/${order.id}/payment`, pay, 'POST', paymentKey);
  assert.equal(order.status, 'accepted');
  assert.equal(order.paid, 500);
  order = await a.ok(`/orders/${order.id}/deliver`, { version: order.version });
  assert.equal(order.status, 'delivered');
  assert.equal(order.paid, 500);
  assert.equal((await a.ok('/data')).payment.filter((p) => p.orderId === order.id).length, 1);
  const audit = await a.ok('/finance/audit');
  assert.ok(!audit.issues.some((x) => x.severity === 'error'));
});

test('preferências, empresa, lixeira de custos e nova empresa persistem sem contaminação', async () => {
  let current = await a.ok('/me');
  const prefs = await a.ok(
    '/preferences',
    { version: current.preferences.version, hideMoney: true },
    'PUT',
  );
  assert.equal(prefs.hideMoney, true);
  const cost = await a.ok('/finance/costs', {
    name: 'Custo descartável sintético',
    kind: 'rent',
    frequency: 'monthly',
    behavior: 'no',
    scope: 'business',
    includedInRecipe: 'no',
    amount: 12345,
    evidence: 'teste',
  });
  const trashed = await a.ok(`/finance/costs/${cost.id}/status`, {
    version: cost.version,
    status: 'trashed',
  });
  assert.equal(trashed.status, 'trashed');
  const restored = await a.ok(`/finance/costs/${cost.id}/status`, {
    version: trashed.version,
    status: 'active',
  });
  assert.equal(restored.status, 'active');
  await a.ok(
    '/company',
    {
      version: current.tenant.version,
      name: 'DEMONSTRAÇÃO · Teste Sites',
      displayName: 'Ateliê fictício',
      phone: '+5511999990000',
      showPhone: false,
    },
    'PUT',
  );
  const company = await a.ok('/tenants', { name: 'Outra empresa fictícia' });
  await a.ok('/tenants/switch', { tenantId: company.id });
  const switched = await a.ok('/me');
  assert.equal(switched.tenant.id, company.id);
  assert.equal((await a.ok('/data')).order.length, 0);
  assert.equal((await a.req('/records/product/' + product.id)).status, 404);
  await a.ok('/tenants/switch', { tenantId: me.tenant.id });
  assert.ok((await a.ok('/data')).order.length > 50);
});

test('cozinha: prévia reverte tudo; múltiplos equipamentos e referências exatas preservam fatos', async () => {
  const c = client('kitchen-owner'),
    other = client('kitchen-other');
  await c.ok('/me');
  await other.ok('/me');
  await c.ok(
    '/finance/settings',
    { version: 0, mode: 'direct', hourlyTarget: 2000, feesBps: 0, defaultMarginBps: 3000 },
    'PUT',
  );
  const baseRecipe = {
    journey: true,
    name: 'Brownie cozinha teste',
    preparation: 'baked',
    yield: 20,
    activeMinutes: 90,
    extra: 0,
    extraComplete: false,
    includedLabor: 0,
    costsReviewed: true,
    noHeating: false,
    equipmentUses: [],
    lines: [
      {
        name: 'Chocolate cozinha',
        unit: 'g',
        amount: 250000,
        reference: { amount: 1000000, total: 3600 },
      },
    ],
  };
  const before = await c.ok('/data');
  const revision = JSON.stringify(sql.prepare('SELECT revision FROM cloud_state').all());
  const preview = await c.ok('/recipes/guided/preview', baseRecipe);
  assert.equal(preview.cost.total, 900);
  assert.equal(preview.pricing.laborTarget, 3000);
  assert.equal(preview.pricing.variableUnitCost, 195);
  assert.equal(preview.recipe.energy.cost, null);
  assert.equal(preview.pricing.recommendation, null);
  assert.deepEqual(await c.ok('/data'), before);
  assert.equal(JSON.stringify(sql.prepare('SELECT revision FROM cloud_state').all()), revision);
  const config = (kind) => ({
    device: 'oven',
    name: 'Forno ' + kind,
    kind,
    rateMilli: kind === 'electric' ? 1500 : 107,
    unitPrice: 100,
    bottleMassMilli: 13000,
    bottlePrice: 12000,
    evidence: 'Hipótese identificada do teste, 07/11/2026',
  });
  const input = {
    ...baseRecipe,
    equipmentUses: [
      { configuration: config('electric'), minutes: 40 },
      { configuration: config('bottled_lpg'), minutes: 40 },
    ],
  };
  const key = randomUUID();
  const saved = await c.ok('/recipes/guided', input, 'POST', key);
  assert.equal((await c.ok('/recipes/guided', input, 'POST', key)).recipe.id, saved.recipe.id);
  assert.equal(saved.recipe.energy.cost, 166);
  assert.equal(saved.recipe.energy.uses[0].cost, 100);
  assert.equal(saved.recipe.energy.uses[1].cost, 66);
  assert.equal(saved.recipe.work.activeMinutes, 90);
  assert.equal(saved.recipe.energy.state, 'ESTIMADO');
  const data = await c.ok('/data');
  assert.equal(data.equipment.length, 2);
  for (const t of ['lot', 'payment', 'expense', 'production', 'finished'])
    assert.deepEqual(data[t], before[t]);
  const removed = await c.ok('/recipes/guided/preview', {
    ...baseRecipe,
    productId: saved.product.id,
    productVersion: saved.product.version,
    expectedRecipeId: saved.recipe.id,
    lines: saved.recipe.lines,
    equipmentUses: [],
  });
  assert.equal(removed.recipe.energy.cost, null);
  assert.equal((await c.ok('/data')).recipe.find((r) => r.id === saved.recipe.id).energy.cost, 166);
  baseRecipe.lines = saved.recipe.lines;
  const eq = data.equipment[0];
  const second = {
    ...baseRecipe,
    name: 'Outra receita cozinha',
    equipmentUses: [{ equipmentId: eq.id, version: eq.version, minutes: 30 }],
  };
  assert.ok((await c.ok('/recipes/guided/preview', second)).recipe.energy.cost > 0);
  assert.equal((await other.req('/recipes/guided/preview', second)).status, 404);
  assert.equal(
    (
      await c.req('/recipes/guided/preview', {
        ...second,
        equipmentUses: [{ equipmentId: eq.id, version: 99, minutes: 30 }],
      })
    ).status,
    409,
  );
  const none = await c.ok('/recipes/guided/preview', {
    ...baseRecipe,
    name: 'Sem aquecimento',
    noHeating: true,
  });
  assert.equal(none.recipe.energy.cost, 0);
  const refs = await c.ok('/kitchen/references');
  assert.equal(refs.rows.find((x) => x.minutes === 40).gas, 66);
  assert.equal(refs.rows.find((x) => x.minutes === 40).electric, 100);
  assert.equal((await c.ok('/data')).equipment.length, 2);
});

test('novos acessos exigem código no servidor; cadastro concorrente cria um único espaço', async () => {
  const c = client('gate-new', false);
  const rowsBefore = sql.prepare('SELECT count(*) AS n FROM cloud_state').get().n;
  for (const path of ['/me', '/data', '/records/product/unknown']) {
    const r = await c.req(path);
    assert.equal(r.status, 403);
    assert.equal(r.value.code, 'ACCESS_CODE_REQUIRED');
  }
  const bad = await c.req('/access/redeem', { code: 'incorrect' });
  assert.equal(bad.status, 403);
  assert.ok(!JSON.stringify(bad).includes(admissionFixture));
  assert.equal(sql.prepare('SELECT count(*) AS n FROM cloud_state').get().n, rowsBefore);
  const accepted = await Promise.all([
    c.req('/access/redeem', { code: admissionFixture }),
    c.req('/access/redeem', { code: admissionFixture }),
  ]);
  accepted.forEach((r) => assert.equal(r.status, 200));
  assert.equal(sql.prepare('SELECT count(*) AS n FROM cloud_state').get().n, rowsBefore + 1);
  const me = await c.ok('/me');
  assert.equal(me.role, 'owner');
  assert.ok((await c.ok('/data')).product.length > 0);
  assert.equal((await c.req('/access/redeem', { code: 'no-longer-required' })).status, 200);
});
test('código tem limite de tentativas, origem estrita, corpo limitado e falha fechada sem configuração', async () => {
  const c = client('gate-attempts', false);
  assert.equal(
    (
      await c.req('/access/redeem', { code: admissionFixture }, 'POST', randomUUID(), {
        Origin: 'https://evil.example',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await c.req('/access/redeem', { code: admissionFixture }, 'POST', randomUUID(), {
        'Content-Type': 'text/plain',
      })
    ).status,
    415,
  );
  for (let i = 0; i < 5; i++)
    assert.equal((await c.req('/access/redeem', { code: 'wrong' })).status, 403);
  assert.equal((await c.req('/access/redeem', { code: admissionFixture })).status, 429);
  const big = client('gate-big', false);
  assert.equal((await big.req('/access/redeem', { code: 'x'.repeat(2000) })).status, 400);
  const blocked = await worker.fetch(
    new Request(base + '/api/access/redeem', {
      method: 'POST',
      headers: {
        'oai-authenticated-user-id': 'gate-no-config',
        'oai-authenticated-user-email': 'check@example.test',
        Origin: base,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: admissionFixture }),
    }),
    { DB: env.DB },
  );
  assert.equal(blocked.status, 503);
  const previous = env.ACCESS_CODE_HASH;
  delete env.ACCESS_CODE_HASH;
  try {
    assert.equal((await a.req('/me')).status, 200);
  } finally {
    env.ACCESS_CODE_HASH = previous;
  }
});

test('Sites mantém lixeira e receitas com preços e texto sem alterar movimentos', async () => {
  const c = client('catalog-recipe-qa');
  await c.ok('/me');
  const p = await c.ok('/products', { name: 'Produto sem uso', price: 500 });
  const removed = await c.ok(`/products/${p.id}/lifecycle`, {
    version: p.version,
    action: 'remove',
  });
  assert.equal(removed.catalogStatus, 'trashed');
  assert.equal(
    (await c.ok(`/products/${p.id}/lifecycle`, { version: removed.version, action: 'restore' }))
      .catalogStatus,
    'active',
  );
  const r = await c.ok('/recipes/guided', {
    name: 'Receita editável',
    preparation: 'cold',
    yield: 20,
    journey: true,
    noHeating: true,
    equipmentUses: [],
    instructions: 'Misture e porcione.',
    lines: [
      {
        name: 'Chocolate QA exclusivo',
        unit: 'g',
        amount: 250000,
        reference: { amount: 1000000, total: 3600 },
      },
    ],
  });
  assert.equal(r.recipe.instructions, 'Misture e porcione.');
  assert.equal(r.cost.unit, 45);
  const before = await c.ok('/data');
  assert.equal(
    (
      await c.ok(`/products/${r.product.id}/lifecycle`, {
        version: r.product.version,
        action: 'remove',
      })
    ).catalogStatus,
    'archived',
  );
  const after = await c.ok('/data');
  for (const type of ['lot', 'payment', 'expense', 'production', 'finished', 'recipe'])
    assert.deepEqual(after[type], before[type]);
});

test('preparo compacto em Sites reutiliza hora, fonte técnica e rascunho sem gravar prévia', async () => {
  const c = client('compact-kitchen');
  const me = await c.ok('/me');
  assert.ok(me.energyProfiles.length >= 8);
  await c.ok('/kitchen/hour', {
    version: me.financialSettings.version,
    mode: 'direct',
    hourlyTarget: 2000,
  });
  const input = {
    name: 'Brownie compacto',
    preparation: 'baked',
    yield: 20,
    journey: true,
    activeMinutes: 90,
    includedLabor: 0,
    extra: 0,
    extraComplete: true,
    lines: [
      {
        name: 'Chocolate compacto',
        unit: 'g',
        amount: 250000,
        reference: { amount: 1000000, total: 3600 },
      },
    ],
    equipmentUses: [
      {
        configuration: {
          name: 'Batedeira nominal',
          device: 'mixer',
          kind: 'electric',
          mode: 'profile',
          profileId: 'mixer-700',
          unitPrice: 100,
          tariffSource: 'Conta fictícia',
        },
        minutes: 60,
      },
    ],
  };
  const before = await c.ok('/data'),
    out = await c.ok('/recipes/guided/preview', input);
  assert.equal(out.preparationSummary.total, 3970);
  assert.equal(out.preparationSummary.state, 'estimated');
  assert.deepEqual(await c.ok('/data'), before);
  const d = await c.ok(
    '/drafts/compact:new',
    {
      kind: 'guided-recipe',
      version: 0,
      data: {
        values: [
          { name: 'estimateMode', value: 'profile', checked: false },
          { name: 'profileId', value: 'mixer-700', checked: false },
          { name: 'equipmentVersion', value: '', checked: false },
        ],
        counts: { guided: 1, equipment: 1 },
        context: {},
        step: 1,
      },
    },
    'PUT',
  );
  assert.equal((await c.ok('/drafts/compact:new')).data.counts.equipment, 1);
  const saved = await c.ok('/recipes/guided', {
    ...input,
    draft: {
      key: d.key,
      version: d.version,
      scope: { tenantId: me.tenant.id, userId: me.user.id },
    },
  });
  assert.equal(saved.recipe.energy.uses[0].snapshot.profile.id, 'mixer-700');
  assert.equal((await c.ok('/data')).equipment.length, before.equipment.length + 1);
});

test('cliente externo acessa apenas o resumo por token, sem conta, código ou acesso empresarial', async () => {
  const customer = await a.ok('/customers', { name: 'Cliente externo sintético' });
  let order = await a.ok('/orders', {
    customerId: customer.id,
    items: [{ productId: product.id, quantity: 1, price: 500 }],
    dueAt: scenarioDay(7) + 'T16:00:00-03:00',
    mode: 'pickup',
  });
  const link = await a.ok(`/orders/${order.id}/link`, { version: order.version });
  const token = new URL(link.url).hash.slice(1);
  const rows = sql.prepare('SELECT count(*) n FROM cloud_state').get().n;
  const req = async (path, body, headers = {}) => {
    const response = await worker.fetch(
      new Request(base + path, {
        method: 'POST',
        headers: {
          Origin: base,
          'Content-Type': 'application/json',
          'cf-connecting-ip': '192.0.2.14',
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, value: await response.json() };
  };
  const before = await a.ok('/data');
  assert.equal((await worker.fetch(new Request(base + '/r'), env)).status, 200);
  assert.equal((await worker.fetch(new Request(base + '/api/me'), env)).status, 401);
  assert.equal((await req('/api/public/view', { token })).value.total, 500);
  assert.equal((await client('other-person', false).req('/public/view', { token })).status, 200);
  const first = await req('/api/public/confirm', { token, accept: true });
  assert.equal(first.status, 200);
  assert.equal(
    (await req('/api/public/confirm', { token, accept: true })).value.confirmedAt,
    first.value.confirmedAt,
  );
  assert.equal((await req('/api/public/view', { token: 'a'.repeat(43) })).status, 410);
  assert.equal(
    (await req('/api/public/view', { token }, { Origin: 'https://evil.test' })).status,
    403,
  );
  assert.equal((await req('/api/public/view', { token, padding: 'x'.repeat(2000) })).status, 400);
  assert.equal(sql.prepare('SELECT count(*) n FROM cloud_state').get().n, rows);
  const after = await a.ok('/data');
  for (const type of ['lot', 'production', 'payment', 'expense', 'finished'])
    assert.deepEqual(after[type], before[type]);
  order = await a.ok(`/records/order/${order.id}`);
  await a.ok(
    `/orders/${order.id}`,
    {
      ...order,
      notes: 'Resumo atualizado',
      items: [{ productId: product.id, quantity: 2, price: 500 }],
    },
    'PUT',
  );
  assert.equal((await req('/api/public/view', { token })).status, 410);
  assert.equal((await req('/api/public/confirm', { token, accept: true })).status, 410);
});

test('conta nova pode começar vazia sem apagar demonstrações ou exigir custos inexistentes', async () => {
  const c = client('empty-start', false);
  await c.ok('/access/redeem', { code: admissionFixture, workspace: 'empty' });
  const me = await c.ok('/me');
  assert.equal(me.tenant.demo, false);
  const data = await c.ok('/data');
  for (const type of ['product', 'ingredient', 'recipe', 'order', 'lot', 'payment'])
    assert.equal(data[type].length, 0);
  assert.ok((await c.ok('/insights')).costs.length === 0);
  assert.ok((await a.ok('/data')).product.length > 0);
});

test('importação em D1 mantém rollback CAS, repetição e preços pendentes sem operações', async () => {
  const c = client('sheet-isolated'),
    other = client('sheet-other');
  await c.ok('/me');
  await other.ok('/me');
  const bundle = {
    schema: 'docegestao-sheet-1',
    source: {
      url: 'https://docs.google.com/spreadsheets/d/EXEMPLO',
      title: 'Planilha fictícia',
      capturedAt: new Date().toISOString(),
      snapshotHash: 'c'.repeat(64),
    },
    ingredients: [
      {
        key: 'i',
        name: 'Chocolate importado de teste',
        unit: 'g',
        sourceRange: 'Estoque!A2:F2',
        prices: [
          {
            key: 'r',
            stockAmount: 1000000,
            amount: 1000000,
            total: 3600,
            supplier: 'Teste',
            sourceRange: 'Estoque!D2:F2',
          },
        ],
      },
    ],
    products: [
      { key: 'p', name: 'Doce da planilha fictícia', price: 650, sourceRange: 'Cardapio!A2:C2' },
    ],
    drafts: [
      {
        key: 'd',
        productKey: 'p',
        name: 'Doce da planilha fictícia',
        preparation: 'baked',
        yield: 20,
        instructions: 'Revisar origem.',
        sourceRange: 'Ficha!A2:C3',
        lines: [{ ingredientKey: 'i', amount: 250000 }],
      },
    ],
    observations: ['Saldo sem validade.'],
    warnings: ['Preço sem data.'],
  };
  const before = await c.ok('/data'),
    otherBefore = await other.ok('/data');
  const preview = await c.ok('/imports/spreadsheet/preview', bundle);
  assert.deepEqual(await c.ok('/data'), before);
  conflicting = true;
  const body = { bundle, previewToken: preview.previewToken, reviewed: true };
  assert.equal((await c.req('/imports/spreadsheet', body)).status, 409);
  assert.deepEqual(await c.ok('/data'), before);
  const saved = await c.ok('/imports/spreadsheet', body);
  const after = await c.ok('/data');
  for (const t of [
    'purchase',
    'lot',
    'production',
    'finished',
    'payment',
    'expense',
    'order',
    'recipe',
    'price-reference',
  ])
    assert.deepEqual(after[t], before[t]);
  assert.equal(after.product.length, before.product.length + 1);
  assert.equal(after.ingredient.length, before.ingredient.length + 1);
  const record = (await c.ok('/imports/spreadsheet')).find((x) => x.id === saved.id);
  assert.equal(record.prices[0].status, 'needs-review');
  assert.equal(record.prices[0].purchaseDate, null);
  assert.equal(record.averages[0].amount, 1000000);
  assert.equal(record.averages[0].total, 3600);
  assert.equal(
    (
      await other.req('/imports/spreadsheet/' + record.id + '/price', {
        version: record.version,
        priceKey: 'r',
        reviewed: true,
      })
    ).status,
    404,
  );
  const again = await c.ok('/imports/spreadsheet/preview', bundle);
  await c.ok('/imports/spreadsheet', { ...body, previewToken: again.previewToken });
  assert.deepEqual(await c.ok('/data'), after);
  assert.deepEqual(await other.ok('/data'), otherBefore);
  await c.ok('/imports/spreadsheet/' + record.id + '/price', {
    version: record.version,
    priceKey: record.averages[0].key,
    reviewed: true,
  });
  const referenced = await c.ok('/data');
  const ref = referenced['price-reference'].find((x) => x.ingredientId === record.ingredientIds[0]);
  assert.equal(ref.total, 3600);
  assert.equal(ref.provenance.origin, 'spreadsheet');
  assert.equal(ref.provenance.purchaseDate, null);
  assert.equal(ref.provenance.method, 'weighted-stock-declaration');
});
