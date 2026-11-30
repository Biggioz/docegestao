import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { today } from '../src/operations.js';
import { fieldState } from '../web/field-engine.js';
let system, server, base, a, b;
const parent = os.tmpdir(),
  dir = fs.mkdtempSync(path.join(parent, 'docegestao-adaptive-'));
function client() {
  return {
    cookie: '',
    csrf: '',
    async req(url, body, method = 'POST', key = randomUUID()) {
      const response = await fetch(base + '/api' + url, {
        method: body === undefined ? 'GET' : method,
        headers: {
          Origin: base,
          Cookie: this.cookie,
          'Content-Type': 'application/json',
          'X-CSRF-Token': this.csrf,
          'Idempotency-Key': key,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.headers.has('set-cookie'))
        this.cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      if (data.csrf) this.csrf = data.csrf;
      return { status: response.status, data };
    },
    async ok(...args) {
      const r = await this.req(...args);
      assert.ok(r.status < 300, JSON.stringify(r));
      return r.data;
    },
  };
}
before(async () => {
  system = await createApp({ dataDir: dir });
  server = system.app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  system.config.origin = base;
  a = client();
  b = client();
  for (const [c, name] of [
    [a, 'A'],
    [b, 'B'],
  ])
    await c.ok('/auth/register', {
      name,
      company: `Empresa ${name}`,
      email: `${name.toLowerCase()}@adaptive.test`,
      password: 'Ficticio-Password-2026!',
    });
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  system.db.close();
  const target = path.resolve(dir);
  if (
    path.dirname(target) !== path.resolve(parent) ||
    !path.basename(target).startsWith('docegestao-adaptive-')
  )
    throw new Error('Unsafe cleanup target');
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
});
const draft = (value = 'Brownie') => ({
  kind: 'guided-recipe',
  version: 0,
  data: {
    values: [{ name: 'name', value, checked: false }],
    counts: { guided: 1 },
    context: {},
    step: 1,
    focus: 'name',
  },
});
const recipe = () => ({
  name: 'Brownie ' + randomUUID(),
  preparation: 'baked',
  yield: 20,
  lines: [
    {
      name: 'Chocolate ' + randomUUID(),
      unit: 'g',
      amount: 250000,
      reference: { amount: 1000000, total: 3600 },
    },
  ],
});

test('migration 003 é incremental e rascunhos persistem etapa sem criar eventos materiais', async () => {
  const before = await a.ok('/data');
  const saved = await a.ok('/drafts/guided-recipe:new', draft(), 'PUT');
  assert.equal(saved.version, 1);
  assert.equal(saved.data.step, 1);
  assert.deepEqual((await a.ok('/drafts/guided-recipe:new')).data.values, draft().data.values);
  assert.deepEqual(await a.ok('/data'), before);
  assert.ok(system.db.prepare('SELECT 1 FROM migrations WHERE version=3').get());
});
test('rascunho é pessoal, isolado por empresa e não aceita campos de autenticação', async () => {
  assert.equal((await b.req('/drafts/guided-recipe:new')).status, 404);
  assert.deepEqual(await b.ok('/drafts'), []);
  const bad = draft();
  bad.data.values.push({ name: 'password', value: 'not-a-real-secret', checked: false });
  assert.equal((await a.req('/drafts/bad', bad, 'PUT')).status, 400);
  const member = await b.ok('/me');
  await a.ok('/members', { email: member.user.email, role: 'operator' });
  const tenants = (await b.ok('/me')).memberships;
  const owner = await a.ok('/me');
  assert.ok(tenants.some((t) => t.id === owner.tenant.id));
  await b.ok('/tenants/switch', { tenantId: owner.tenant.id });
  assert.equal((await b.req('/drafts/guided-recipe:new')).status, 404);
  await b.ok('/tenants/switch', { tenantId: member.tenant.id });
});
test('rascunho concorre por versão, repetição é idempotente e descarte pode ser restaurado', async () => {
  const old = await a.ok('/drafts/guided-recipe:new'),
    payload = { ...draft('Brownie editado'), version: old.version },
    key = randomUUID();
  const results = await Promise.all([
    a.req('/drafts/guided-recipe:new', payload, 'PUT', key),
    a.req('/drafts/guided-recipe:new', payload, 'PUT', key),
  ]);
  assert.deepEqual(results[0].data, results[1].data);
  assert.equal((await a.req('/drafts/guided-recipe:new', payload, 'PUT')).status, 409);
  const saved = results[0].data;
  const discarded = await a.ok('/drafts/guided-recipe:new/discard', { version: saved.version });
  assert.equal(discarded.status, 'discarded');
  assert.equal(
    (await a.req('/drafts/guided-recipe:new', { ...draft(), version: discarded.version }, 'PUT'))
      .status,
    409,
  );
  const restored = await a.ok('/drafts/guided-recipe:new/restore', { version: discarded.version });
  assert.equal(restored.data.values[0].value, 'Brownie editado');
});
test('leitor não salva/restaura rascunhos e outro usuário da mesma empresa não conclui rascunho alheio', async () => {
  const owner = await a.ok('/me'),
    other = await b.ok('/me');
  await a.ok('/members', { email: other.user.email, role: 'operator' });
  await b.ok('/tenants/switch', { tenantId: owner.tenant.id });
  const before = await b.ok('/data');
  const ownDraft = await a.ok('/drafts/guided-recipe:new');
  assert.equal(
    (
      await b.req('/recipes/guided', {
        ...recipe(),
        draft: { key: ownDraft.key, version: ownDraft.version },
      })
    ).status,
    404,
  );
  assert.deepEqual(await b.ok('/data'), before);
  await b.ok('/tenants/switch', { tenantId: other.tenant.id });
  await a.ok('/members', { email: other.user.email, role: 'viewer' });
  await b.ok('/tenants/switch', { tenantId: owner.tenant.id });
  assert.equal((await b.req('/drafts/viewer', draft(), 'PUT')).status, 403);
  assert.equal((await b.req('/drafts/guided-recipe:new/restore', { version: 1 })).status, 403);
  await b.ok('/tenants/switch', { tenantId: other.tenant.id });
});
test('precondição de empresa/usuário impede salvar preenchimento após troca de sessão', async () => {
  const me = await a.ok('/me'),
    data = draft();
  data.scope = { tenantId: 'outra-empresa', userId: me.user.id };
  assert.equal((await a.req('/drafts/scope', data, 'PUT')).status, 409);
  data.scope = { tenantId: me.tenant.id, userId: 'outro-usuario' };
  assert.equal((await a.req('/drafts/scope', data, 'PUT')).status, 409);
  data.scope.userId = me.user.id;
  assert.equal((await a.req('/drafts/scope', data, 'PUT')).status, 200);
});
test('receita guiada cria produto sem preço e calcula 45 centavos de chocolate sem nota ou estoque fictício', async () => {
  const before = await a.ok('/data'),
    body = recipe(),
    key = randomUUID();
  const saved = await a.ok('/recipes/guided', body, 'POST', key);
  assert.equal(saved.cost.total, 900);
  assert.equal(saved.cost.unit, 45);
  assert.equal(saved.cost.state, 'INCOMPLETO');
  assert.equal(saved.product.price, null);
  assert.equal(saved.cost.provenance.origin, 'calculation');
  assert.equal(saved.cost.provenance.completeness, 'partial');
  assert.equal(saved.recipe.provenance.yield.review, 'confirmed');
  assert.equal(saved.cost.components[0].sourceKind, 'manual');
  assert.deepEqual(await a.ok('/recipes/guided', body, 'POST', key), saved);
  const data = await a.ok('/data');
  for (const type of ['lot', 'purchase', 'production', 'payment', 'expense', 'finished'])
    assert.deepEqual(data[type], before[type]);
  const insights = await a.ok('/insights');
  assert.equal(insights.costs.find((x) => x.productId === saved.product.id).cost.unit, 45);
  assert.equal(insights.margins.find((x) => x.productId === saved.product.id).margin, null);
  assert.equal(
    (await a.req('/simulate', { productId: saved.product.id, discountPercent: 10 })).status,
    400,
  );
});
test('falha de validação reverte produto, ingredientes e referências criados no mesmo comando', async () => {
  const before = await a.ok('/data'),
    body = recipe();
  body.yield = 0;
  assert.equal((await a.req('/recipes/guided', body)).status, 400);
  assert.deepEqual(await a.ok('/data'), before);
});
test('concluir rascunho e salvar receita é atômico; conflito não cria produto duplicado', async () => {
  const key = 'guided-recipe:' + randomUUID(),
    saved = await a.ok('/drafts/' + key, draft(), 'PUT');
  const body = { ...recipe(), draft: { key, version: saved.version - 1 } },
    before = await a.ok('/data');
  assert.equal((await a.req('/recipes/guided', body)).status, 409);
  assert.deepEqual(await a.ok('/data'), before);
  body.draft.version = saved.version;
  await a.ok('/recipes/guided', body);
  assert.equal((await a.ok('/drafts/' + key)).status, 'completed');
});
test('mesmo ingrediente não é mesclado por nome; usuário deve escolher o registro existente', async () => {
  const first = await a.ok('/recipes/guided', recipe()),
    data = await a.ok('/data');
  const i = data.ingredient.find((i) => i.id === first.recipe.lines[0].ingredientId),
    body = recipe();
  body.lines[0].name = i.name;
  assert.equal((await a.req('/recipes/guided', body)).status, 409);
  body.lines[0].ingredientId = i.id;
  const saved = await a.ok('/recipes/guided', body);
  assert.equal(saved.recipe.lines[0].ingredientId, i.id);
});
test('preço de referência de outra empresa é recusado; custo histórico tem desempate estável', async () => {
  const saved = await a.ok('/recipes/guided', recipe()),
    id = saved.recipe.lines[0].ingredientId;
  assert.equal(
    (await b.req('/price-references', { ingredientId: id, amount: 1000000, total: 100 })).status,
    404,
  );
  await a.ok('/price-references', { ingredientId: id, amount: 1000000, total: 4000 });
  const me = await a.ok('/me');
  system.db
    .prepare(
      "UPDATE records SET created_at='2026-11-06T12:00:00.000Z' WHERE tenant_id=? AND type='price-reference'",
    )
    .run(me.tenant.id);
  const cost = (await a.ok('/insights')).costs.find((c) => c.productId === saved.product.id).cost;
  assert.equal(cost.unit, 50);
});
test('nova versão exige produto/receita esperados e preserva a ficha anterior', async () => {
  const body = recipe(),
    first = await a.ok('/recipes/guided', body);
  const next = {
    ...body,
    productId: first.product.id,
    productVersion: first.product.version,
    expectedRecipeId: first.recipe.id,
    lines: first.recipe.lines,
    yield: 25,
  };
  const second = await a.ok('/recipes/guided', next);
  assert.equal(second.recipe.number, first.recipe.number + 1);
  assert.equal((await a.req('/recipes/guided', next)).status, 409);
  assert.equal((await a.ok('/records/recipe/' + first.recipe.id)).yield, 20);
});
test('editar ingredientes pela jornada preserva energia e custos já conferidos', async () => {
  const first = await a.ok('/recipes/guided', recipe());
  const original = await a.ok('/recipes', {
    productId: first.product.id,
    yield: 20,
    lines: first.recipe.lines,
    energy: { kind: 'none' },
    extra: 200,
    extraComplete: true,
  });
  const edited = await a.ok('/recipes/guided', {
    name: first.product.name,
    productId: first.product.id,
    productVersion: first.product.version,
    expectedRecipeId: original.id,
    preparation: 'baked',
    yield: 20,
    lines: first.recipe.lines,
  });
  assert.equal(edited.recipe.extra, 200);
  assert.equal(edited.recipe.energy.kind, 'none');
  assert.equal(edited.cost.unit, 55);
  assert.equal(edited.cost.state, 'MEDIDO');
});
test('encomenda sem receita usa preço confirmado no item; preço ausente não vira zero', async () => {
  const p = await a.ok('/products', {
    name: 'Revenda ' + randomUUID(),
    price: null,
    kind: 'resale',
  });
  const c = await a.ok('/customers', { name: 'Cliente do pedido' });
  const body = {
    customerId: c.id,
    items: [{ productId: p.id, quantity: 2 }],
    dueAt: new Date(Date.now() + 86400000).toISOString(),
  };
  assert.equal((await a.req('/orders', body)).status, 400);
  body.items[0].price = 1500;
  const order = await a.ok('/orders', body);
  assert.equal(order.total, 3000);
  assert.equal(order.status, 'open');
  assert.equal((await a.ok('/records/product/' + p.id)).price, null);
});
test('motor condicional e dia de Brasília respeitam contexto e limite UTC', () => {
  assert.equal(fieldState({ goal: 'order', mode: 'pickup' }).address, false);
  assert.equal(fieldState({ goal: 'order', mode: 'delivery' }).address, true);
  assert.equal(fieldState({ preparation: 'resale' }).recipe, false);
  assert.equal(fieldState({ preparation: 'heated' }).heating, true);
  assert.equal(today('2026-11-07T01:00:00Z'), '2026-11-06');
});

test('catálogo: lixeira recuperável, arquivo com vínculos, concorrência e isolamento preservam operações', async () => {
  const p = await a.ok('/products', { name: 'Produto descartável', price: 500 });
  assert.equal(
    (await b.req(`/products/${p.id}/lifecycle`, { version: p.version, action: 'remove' })).status,
    404,
  );
  const command = { version: p.version, action: 'remove' },
    key = randomUUID();
  const removed = await a.ok(`/products/${p.id}/lifecycle`, command, 'POST', key);
  assert.equal(removed.catalogStatus, 'trashed');
  assert.equal(
    (await a.ok(`/products/${p.id}/lifecycle`, command, 'POST', key)).version,
    removed.version,
  );
  assert.equal((await a.req(`/products/${p.id}/lifecycle`, command)).status, 409);
  const restored = await a.ok(`/products/${p.id}/lifecycle`, {
    version: removed.version,
    action: 'restore',
  });
  assert.equal(restored.catalogStatus, 'active');
  const made = await a.ok('/recipes/guided', {
    ...recipe(),
    instructions: 'Misture e asse. Não confundir tempo de espera com trabalho.',
  });
  const before = await a.ok('/data');
  const archived = await a.ok(`/products/${made.product.id}/lifecycle`, {
    version: made.product.version,
    action: 'remove',
  });
  assert.equal(archived.catalogStatus, 'archived');
  const after = await a.ok('/data');
  for (const type of ['recipe', 'lot', 'payment', 'expense', 'production', 'finished', 'order'])
    assert.deepEqual(after[type], before[type]);
  const customer = await a.ok('/customers', { name: 'Cliente fictício' });
  assert.equal(
    (
      await a.req('/orders', {
        customerId: customer.id,
        items: [{ productId: archived.id, quantity: 1, price: 500 }],
        mode: 'pickup',
      })
    ).status,
    409,
  );
});

test('receita unificada guarda texto, preserva versão e calcula preço informado sem nota', async () => {
  const d = draft();
  d.data.values.push({
    name: 'instructions',
    value: 'Modo de preparo. '.repeat(200),
    checked: false,
  });
  await a.ok('/drafts/instructions-check', d, 'PUT');
  assert.equal(
    (await a.ok('/drafts/instructions-check')).data.values[1].value,
    d.data.values[1].value,
  );
  const payload = {
    ...recipe(),
    journey: true,
    noHeating: true,
    equipmentUses: [],
    instructions: 'Misture o chocolate. Porcione em vinte unidades.',
  };
  const out = await a.ok('/recipes/guided', payload);
  assert.equal(out.recipe.instructions, payload.instructions);
  assert.equal(out.cost.total, 900);
  assert.equal(out.cost.unit, 45);
  const updated = await a.ok('/recipes/guided', {
    ...payload,
    lines: out.recipe.lines,
    productId: out.product.id,
    productVersion: out.product.version,
    expectedRecipeId: out.recipe.id,
    instructions: 'Nova versão do preparo.',
  });
  assert.equal(updated.recipe.instructions, 'Nova versão do preparo.');
  assert.equal((await a.ok(`/records/recipe/${out.recipe.id}`)).instructions, payload.instructions);
});

test('preparo minimalista: hora reutilizável, referências, snapshot e prévia sem efeitos', async () => {
  const old = (await a.ok('/me')).financialSettings;
  const settings = await a.ok('/kitchen/hour', {
    version: old.version,
    mode: 'direct',
    hourlyTarget: 2000,
  });
  const data = recipe();
  Object.assign(data, {
    journey: true,
    minimal: true,
    activeMinutes: 90,
    extra: 0,
    extraComplete: true,
    includedLabor: 0,
    costsReviewed: true,
    equipmentUses: [
      {
        configuration: {
          name: 'Forno aproximado',
          device: 'oven',
          kind: 'bottled_lpg',
          mode: 'profile',
          profileId: 'oven-lpg-63',
          bottleMassMilli: 13000,
          bottlePrice: 12000,
          tariffSource: 'Recarga fictícia confirmada',
          tariffDate: '2026-11-07',
        },
        minutes: 45,
        sharePercent: 100,
      },
    ],
  });
  const before = await a.ok('/data'),
    preview = await a.ok('/recipes/guided/preview', data);
  assert.equal(
    preview.preparationSummary.rows.find((r) => r.label === 'Trabalho a acrescentar').value,
    3000,
  );
  assert.equal(preview.recipe.energy.uses[0].minutes, 45);
  assert.equal(preview.recipe.work.activeMinutes, 90);
  assert.equal(preview.recipe.energy.uses[0].cost, 73);
  assert.equal(preview.preparationSummary.total, 3973);
  assert.equal(preview.preparationSummary.unit, 199);
  assert.equal(preview.preparationSummary.state, 'estimated');
  assert.deepEqual(await a.ok('/data'), before);
  const saved = await a.ok('/recipes/guided', data),
    equipment = (await a.ok('/data')).equipment.find(
      (e) => e.id === saved.recipe.energy.uses[0].equipmentId,
    );
  const revised = {
    ...data,
    productId: saved.product.id,
    productVersion: saved.product.version,
    expectedRecipeId: saved.recipe.id,
    lines: saved.recipe.lines,
    equipmentUses: [
      {
        equipmentId: equipment.id,
        version: equipment.version,
        configuration: {
          ...equipment,
          mode: 'manual',
          rateMilli: 200,
          bottlePrice: 15000,
          evidence: 'Medição posterior',
        },
        updateConfiguration: true,
        minutes: 45,
      },
    ],
  };
  const newer = await a.ok('/recipes/guided', revised);
  assert.equal((await a.ok(`/records/recipe/${saved.recipe.id}`)).energy.uses[0].cost, 73);
  assert.notEqual(newer.recipe.energy.cost, 73);
  assert.equal((await b.req('/recipes/guided/preview', revised)).status, 404);
  const next = await a.ok('/kitchen/hour', {
    version: settings.version,
    mode: 'monthly',
    monthlyPay: 240000,
    productiveMinutes: 7200,
  });
  assert.equal(next.productiveMinutes, 7200);
  assert.equal(next.monthlyPay, 240000);
  assert.equal(next.feesBps, settings.feesBps);
  assert.equal(
    (
      await a.req('/kitchen/hour', {
        version: settings.version,
        mode: 'direct',
        hourlyTarget: 1000,
      })
    ).status,
    409,
  );
});

test('custo completo de referência é igual no resumo e nos cartões sem alterar a base histórica', async () => {
  const settings = (await a.ok('/me')).financialSettings;
  await a.ok('/kitchen/hour', { version: settings.version, mode: 'direct', hourlyTarget: 2000 });
  const saved = await a.ok('/recipes/guided', {
    ...recipe(),
    journey: true,
    activeMinutes: 90,
    includedLabor: 0,
    extra: 0,
    extraComplete: true,
    noHeating: true,
    equipmentUses: [],
  });
  const c = (await a.ok('/insights')).costs.find((x) => x.productId === saved.product.id);
  assert.equal(c.cost.total, 900);
  assert.equal(c.cost.unit, 45);
  assert.equal(c.preparation.total, 3900);
  assert.equal(c.preparation.unit, 195);
  assert.equal(c.preparation.unit, saved.preparationSummary.unit);
  assert.equal(c.preparation.work, 3000);
  assert.equal((await a.ok(`/records/recipe/${saved.recipe.id}`)).extra, 0);
});

const sheetFixture = (suffix = '') => ({
  schema: 'docegestao-sheet-1',
  source: {
    url: 'https://docs.google.com/spreadsheets/d/EXEMPLO_' + suffix,
    title: 'Origem fictícia',
    capturedAt: new Date().toISOString(),
    snapshotHash: 'a'.repeat(64),
  },
  ingredients: [
    {
      key: 'choc',
      name: 'Chocolate importado ' + suffix,
      unit: 'g',
      sourceRange: 'Insumos!A2:F2',
      prices: [
        {
          key: 'price',
          amount: 1000000,
          total: 3600,
          supplier: 'Fornecedor fictício',
          sourceRange: 'Insumos!D2:F2',
        },
      ],
    },
  ],
  products: [
    {
      key: 'brownie',
      name: 'Doce importado ' + suffix,
      price: 650,
      sourceRange: 'Cardapio!A2:C2',
      description: 'Descrição da fonte',
    },
  ],
  drafts: [
    {
      key: 'draft',
      productKey: 'brownie',
      name: 'Doce importado ' + suffix,
      preparation: 'baked',
      yield: 20,
      instructions: 'Confira antes de produzir.',
      sourceRange: 'Ficha!A2:D9',
      lines: [{ ingredientKey: 'choc', amount: 250000 }],
    },
  ],
  observations: ['Saldo informado, sem validade.'],
  warnings: ['Preço sem data de compra.'],
});
test('planilha: prévia não grava, importação é isolada, atômica e repetição não duplica', async () => {
  const bundle = sheetFixture('principal'),
    before = await a.ok('/data'),
    otherBefore = await b.ok('/data');
  const p = await a.ok('/imports/spreadsheet/preview', bundle);
  assert.deepEqual(await a.ok('/data'), before);
  const body = { bundle, previewToken: p.previewToken, reviewed: true };
  const imported = await a.ok('/imports/spreadsheet', body);
  const data = await a.ok('/data');
  assert.equal(data.ingredient.length, before.ingredient.length + 1);
  assert.equal(data.product.length, before.product.length + 1);
  for (const type of [
    'purchase',
    'lot',
    'production',
    'finished',
    'order',
    'expense',
    'payment',
    'recipe',
    'price-reference',
  ])
    assert.deepEqual(data[type], before[type]);
  const entry = (await a.ok('/imports/spreadsheet')).find((x) => x.id === imported.id);
  assert.equal(entry.prices[0].purchaseDate, null);
  const draft = await a.ok('/drafts/' + entry.drafts[0].key);
  assert.equal(draft.data.values.find((v) => v.name === 'amount').value, '250');
  assert.equal(draft.data.context.productId, entry.productIds[0]);
  const p2 = await a.ok('/imports/spreadsheet/preview', bundle);
  assert.equal(p2.alreadyImported, true);
  assert.equal(
    (await a.ok('/imports/spreadsheet', { bundle, previewToken: p2.previewToken, reviewed: true }))
      .alreadyImported,
    true,
  );
  assert.deepEqual(await a.ok('/data'), data);
  assert.deepEqual(await b.ok('/data'), otherBefore);
  assert.equal(
    (
      await b.req('/imports/spreadsheet/' + entry.id + '/price', {
        version: entry.version,
        priceKey: 'price',
        reviewed: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await a.req('/imports/spreadsheet/' + entry.id + '/price', {
        version: entry.version,
        priceKey: 'price',
        reviewed: false,
      })
    ).status,
    400,
  );
  await a.ok('/imports/spreadsheet/' + entry.id + '/price', {
    version: entry.version,
    priceKey: 'price',
    reviewed: true,
  });
  const after = await a.ok('/data');
  const ref = after['price-reference'].find((r) => r.ingredientId === entry.ingredientIds[0]);
  assert.equal(ref.total, 3600);
  assert.equal(ref.amount, 1000000);
  assert.equal(ref.provenance.review, 'confirmed');
  assert.equal(ref.provenance.origin, 'spreadsheet');
  assert.equal(ref.provenance.purchaseDate, null);
  for (const type of ['purchase', 'lot', 'production', 'finished', 'order', 'expense', 'payment'])
    assert.deepEqual(after[type], before[type]);
  const latest = (await a.ok('/imports/spreadsheet')).find((x) => x.id === entry.id);
  await a.ok('/imports/spreadsheet/' + entry.id + '/price', {
    version: latest.version,
    priceKey: 'price',
    reviewed: true,
  });
  assert.equal((await a.ok('/data'))['price-reference'].length, after['price-reference'].length);
});
test('planilha: versão da prévia, duplicidade e validação impedem gravação parcial', async () => {
  const bundle = sheetFixture('conflito'),
    p = await a.ok('/imports/spreadsheet/preview', bundle);
  await a.ok('/ingredients', { name: 'Registro concorrente importação', unit: 'g' });
  const before = await a.ok('/data');
  assert.equal(
    (await a.req('/imports/spreadsheet', { bundle, previewToken: p.previewToken, reviewed: true }))
      .status,
    409,
  );
  assert.deepEqual(await a.ok('/data'), before);
  const invalid = sheetFixture('rollback');
  invalid.products[0].price = 50000000;
  const ip = await a.ok('/imports/spreadsheet/preview', invalid);
  assert.equal(
    (
      await a.req('/imports/spreadsheet', {
        bundle: invalid,
        previewToken: ip.previewToken,
        reviewed: true,
      })
    ).status,
    400,
  );
  assert.deepEqual(await a.ok('/data'), before);
  const duplicate = sheetFixture('principal');
  duplicate.source.url += '-different';
  assert.ok((await a.ok('/imports/spreadsheet/preview', duplicate)).conflicts.length > 0);
  const malformed = sheetFixture('malformed');
  malformed.drafts[0].lines[0].ingredientKey = 'another-company';
  assert.equal((await a.req('/imports/spreadsheet/preview', malformed)).status, 400);
  assert.equal(
    (
      await a.req('/imports/spreadsheet/preview', {
        ...bundle,
        source: { ...bundle.source, url: 'https://evil.test/file' },
      })
    ).status,
    400,
  );
  const owner = await a.ok('/me'),
    member = await b.ok('/me');
  await a.ok('/members', { email: member.user.email, role: 'viewer' });
  await b.ok('/tenants/switch', { tenantId: owner.tenant.id });
  assert.equal((await b.req('/imports/spreadsheet/preview', bundle)).status, 403);
  assert.equal(
    (await b.req('/imports/spreadsheet', { bundle, previewToken: p.previewToken, reviewed: true }))
      .status,
    403,
  );
  assert.equal((await b.req('/imports/spreadsheet')).status, 403);
  await b.ok('/tenants/switch', { tenantId: member.tenant.id });
});
