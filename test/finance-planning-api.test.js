import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { today } from '../src/operations.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docegestao-plan-'));
let system, server, origin, a, b, viewer, operator, manager, product;
function client() {
  return {
    cookie: '',
    csrf: '',
    async req(url, body, method = 'POST', key = randomUUID(), extra = {}) {
      const res = await fetch(origin + '/api' + url, {
        method: body === undefined ? 'GET' : method,
        headers: {
          Origin: origin,
          Cookie: this.cookie,
          'Content-Type': 'application/json',
          'X-CSRF-Token': this.csrf,
          'Idempotency-Key': key,
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (res.headers.has('set-cookie')) this.cookie = res.headers.get('set-cookie').split(';')[0];
      const data = await res.json();
      if (data.csrf) this.csrf = data.csrf;
      return { status: res.status, data };
    },
    async ok(...args) {
      const out = await this.req(...args);
      assert.ok(out.status < 300, JSON.stringify(out));
      return out.data;
    },
  };
}
before(async () => {
  system = await createApp({ dataDir: dir });
  server = system.app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  system.config.origin = origin;
  [a, b, viewer, operator, manager] = Array.from({ length: 5 }, client);
  for (const [index, c] of [a, b, viewer, operator, manager].entries())
    await c.ok('/auth/register', {
      name: 'Pessoa fictícia ' + index,
      company: 'Empresa fictícia ' + index,
      email: `plan-${index}@example.test`,
      password: 'Ficticio-Finance-2026!',
    });
  for (const [c, role] of [
    [viewer, 'viewer'],
    [operator, 'operator'],
    [manager, 'manager'],
  ]) {
    const me = await c.ok('/me');
    await a.ok('/members', { email: me.user.email, role });
    const owner = await a.ok('/me');
    await c.ok('/tenants/switch', { tenantId: owner.tenant.id });
  }
  product = await a.ok('/products', { name: 'Brownie fictício', shelfDays: 3, price: 100 });
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  system?.db.close();
  const resolved = path.resolve(dir);
  assert.ok(
    resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(resolved).startsWith('docegestao-plan-'),
  );
  fs.rmSync(resolved, { recursive: true, force: true });
});
const payload = (extra = {}) => ({
  name: 'Assinatura fictícia',
  kind: 'subscription',
  frequency: 'monthly',
  behavior: 'no',
  scope: 'business',
  includedInRecipe: 'no',
  amount: 10001,
  productId: product.id,
  evidence: 'Contrato fictício',
  ...extra,
});

test('fontes financeiras reutilizáveis exigem papel, empresa e versão sem criar pagamentos', async () => {
  const before = await a.ok('/data');
  const input = {
    version: 0,
    mode: 'direct',
    hourlyTarget: 2000,
    feesBps: 0,
    defaultMarginBps: 3000,
  };
  for (const c of [viewer, operator]) {
    assert.equal((await c.req('/finance/settings', input, 'PUT')).status, 403);
    assert.equal((await c.req('/finance/simple-simulate', { productId: product.id })).status, 403);
    assert.equal(
      (await c.req('/finance/apply-price', { productId: product.id, confirm: true })).status,
      403,
    );
    assert.equal(
      (
        await c.req(
          `/products/${product.id}/pricing`,
          { version: product.version, desiredMarginBps: 3000 },
          'PUT',
        )
      ).status,
      403,
    );
    assert.equal((await c.ok('/me')).financialSettings, undefined);
  }
  const settings = await manager.ok('/finance/settings', input, 'PUT');
  assert.equal(settings.hourlyTarget, 2000);
  assert.equal((await manager.req('/finance/settings', input, 'PUT')).status, 409);
  assert.equal((await b.ok('/me')).financialSettings.version, 0);
  assert.equal((await b.req('/finance/simple-simulate', { productId: product.id })).status, 404);
  const p = await manager.ok(
    `/products/${product.id}/pricing`,
    { version: product.version, desiredMarginBps: 3500 },
    'PUT',
  );
  const edited = await a.ok(`/products/${p.id}`, { ...p, name: p.name + ' revisado' }, 'PUT');
  assert.equal(edited.desiredMarginBps, 3500);
  product = edited;
  const after = await a.ok('/data');
  for (const type of ['lot', 'payment', 'expense', 'production', 'finished'])
    assert.deepEqual(after[type], before[type]);
});

test('custo previsto é idempotente e não cria caixa, estoque, receita ou pagamento', async () => {
  const before = await a.ok('/data'),
    key = randomUUID();
  const created = await a.ok('/finance/costs', payload(), 'POST', key);
  assert.equal((await a.ok('/finance/costs', payload(), 'POST', key)).id, created.id);
  assert.equal(created.classification, 'fixed');
  assert.equal((await a.ok(`/finance/costs/${created.id}/history`)).length, 1);
  const after = await a.ok('/data');
  for (const t of [
    'expense',
    'payment',
    'recipe',
    'order',
    'production',
    'lot',
    'finished',
    'product',
  ])
    assert.deepEqual(after[t], before[t], t);
  assert.equal((await a.req('/finance/costs', payload({ amount: 1 }), 'POST', key)).status, 409);
});

test('revisões, conflitos e ciclo da lixeira preservam o histórico de premissas', async () => {
  const first = await a.ok('/finance/costs', payload());
  const edited = await a.ok(
    `/finance/costs/${first.id}`,
    payload({ version: first.version, amount: 25000 }),
    'PUT',
  );
  assert.equal(edited.version, 2);
  assert.equal(
    (await a.req(`/finance/costs/${first.id}`, payload({ version: first.version }), 'PUT')).status,
    409,
  );
  let history = await a.ok(`/finance/costs/${first.id}/history`);
  assert.equal(history.find((x) => x.costVersion === 1).snapshot.amount, 10001);
  const trashed = await a.ok(`/finance/costs/${first.id}/status`, {
    version: edited.version,
    status: 'trashed',
  });
  assert.equal(
    (await a.req(`/finance/costs/${first.id}`, payload({ version: trashed.version }), 'PUT'))
      .status,
    409,
  );
  const restored = await a.ok(`/finance/costs/${first.id}/status`, {
    version: trashed.version,
    status: 'active',
  });
  assert.equal(restored.amount, 25000);
  assert.equal(restored.version, 4);
  history = await a.ok(`/finance/costs/${first.id}/history`);
  assert.equal(history.length, 4);
});

test('pagamento explícito guarda snapshot da revisão; custo vinculado só pode ser arquivado', async () => {
  const cost = await a.ok('/finance/costs', payload());
  const body = {
    description: 'Pagamento fictício',
    amount: 10001,
    date: today(),
    costId: cost.id,
    costVersion: cost.version,
  };
  const key = randomUUID(),
    expense = await a.ok('/expenses', body, 'POST', key);
  assert.equal((await a.ok('/expenses', body, 'POST', key)).id, expense.id);
  assert.equal(expense.category, 'fixed');
  const edited = await a.ok(
    `/finance/costs/${cost.id}`,
    payload({ version: cost.version, amount: 10 }),
    'PUT',
  );
  assert.equal((await a.req('/expenses', body)).status, 409);
  assert.equal(
    (
      await a.req(`/finance/costs/${cost.id}/status`, {
        version: edited.version,
        status: 'trashed',
      })
    ).status,
    409,
  );
  await a.ok(`/finance/costs/${cost.id}/status`, { version: edited.version, status: 'archived' });
  const stored = (await a.ok('/data')).expense.find((e) => e.id === expense.id);
  assert.equal(stored.costSnapshot.amount, 10001);
  assert.equal(stored.costSnapshot.version, 1);
});

test('investimento e conta compartilhada não viram despesas operacionais automaticamente', async () => {
  for (const patch of [
    { kind: 'equipment', frequency: 'once' },
    { kind: 'energy', scope: 'shared', businessShareBps: 5000, fixedPart: 3000 },
  ]) {
    const cost = await a.ok('/finance/costs', payload(patch));
    const expense = await a.ok('/expenses', {
      description: 'Exemplo fictício',
      amount: 100,
      date: today(),
      costId: cost.id,
      costVersion: 1,
    });
    assert.equal(expense.category, 'other');
  }
});

test('metas por mês têm versão, idempotência e histórico sem alterar fatos', async () => {
  const before = await a.ok('/data'),
    key = randomUUID();
  const body = { month: '2026-11', version: 0, revenue: 100000, profit: 30000 };
  const goal = await a.ok('/finance/goals', body, 'PUT', key);
  assert.equal((await a.ok('/finance/goals', body, 'PUT', key)).id, goal.id);
  assert.equal((await a.req('/finance/goals', body, 'PUT')).status, 409);
  await a.ok('/finance/goals', { ...body, version: goal.version, profit: null }, 'PUT');
  const d = await a.ok('/finance/dashboard?month=2026-11');
  assert.equal(d.revenue.target, 100000);
  assert.equal(d.profit.target, null);
  assert.equal(d.profit.actual, null);
  const other = await a.ok('/finance/dashboard?month=2026-12');
  assert.equal(other.goal, null);
  const after = await a.ok('/data');
  for (const t of ['payment', 'expense', 'order', 'recipe', 'product'])
    assert.deepEqual(after[t], before[t]);
  assert.equal((await a.req('/finance/dashboard?month=2026-13')).status, 400);
});

test('isolamento de empresa, papéis, origem e CSRF protegem custos, metas, histórico e simulações', async () => {
  const cost = await a.ok('/finance/costs', payload());
  assert.equal((await b.req(`/finance/costs/${cost.id}/history`)).status, 404);
  assert.equal(
    (await b.req(`/finance/costs/${cost.id}/status`, { version: 1, status: 'trashed' })).status,
    404,
  );
  assert.equal((await b.req('/finance/costs', payload())).status, 404);
  assert.equal((await b.ok('/finance/dashboard?month=2026-11')).goal, null);
  for (const c of [viewer, operator]) {
    const data = await c.ok('/data');
    assert.equal(data['financial-cost'], undefined);
    assert.equal(data['financial-goal'], undefined);
    for (const url of [
      '/finance/dashboard',
      `/finance/costs/${cost.id}/history`,
      `/records/financial-cost/${cost.id}`,
    ])
      assert.equal((await c.req(url)).status, 403);
    assert.equal((await c.req('/finance/costs', payload())).status, 403);
    assert.equal(
      (await c.req('/finance/goals', { month: '2026-11', version: 2 }, 'PUT')).status,
      403,
    );
    assert.equal((await c.req('/finance/simulate', {})).status, 403);
  }
  assert.equal((await manager.req('/finance/costs', payload())).status, 200);
  assert.equal(
    (await a.req('/finance/costs', payload(), 'POST', randomUUID(), { 'X-CSRF-Token': 'wrong' }))
      .status,
    403,
  );
  assert.equal(
    (
      await a.req('/finance/costs', payload(), 'POST', randomUUID(), {
        Origin: 'http://example.invalid',
      })
    ).status,
    403,
  );
});

test('falha de gravação do histórico reverte custo, auditoria e idempotência na mesma transação', async () => {
  const count = () => system.db.prepare('SELECT count(*) n FROM records').get().n;
  const auditCount = () => system.db.prepare('SELECT count(*) n FROM audit').get().n;
  const before = count(),
    beforeAudit = auditCount(),
    key = randomUUID();
  system.db.exec(
    `CREATE TRIGGER reject_plan_revision BEFORE INSERT ON records WHEN NEW.type='financial-cost-revision' BEGIN SELECT RAISE(ABORT,'fixture rollback'); END;`,
  );
  try {
    assert.equal((await a.req('/finance/costs', payload(), 'POST', key)).status, 500);
  } finally {
    system.db.exec('DROP TRIGGER reject_plan_revision');
  }
  assert.equal(count(), before);
  assert.equal(auditCount(), beforeAudit);
  const result = await a.ok('/finance/costs', payload(), 'POST', key);
  assert.equal(result.version, 1);
});

test('consulta e simulação não gravam registros, revisões nem auditoria comercial', async () => {
  const before = system.db.prepare('SELECT count(*) n FROM records').get().n;
  const auditBefore = system.db.prepare('SELECT count(*) n FROM audit').get().n;
  await a.ok('/finance/dashboard');
  const sim = await a.ok('/finance/simulate', {
    batchCost: 100,
    yield: 3,
    monthlyFixed: 0,
    monthlyUnits: 100,
    workMinutes: 30,
    hourlyTarget: 1000,
    feesBps: 0,
    marginBps: null,
    monthlyProfitTarget: 1000,
    includedLabor: 0,
    costsReviewed: true,
  });
  assert.equal(sim.state, 'SIMULADO');
  assert.ok(sim.goalPrice > 0);
  assert.equal(system.db.prepare('SELECT count(*) n FROM records').get().n, before);
  assert.equal(system.db.prepare('SELECT count(*) n FROM audit').get().n, auditBefore);
});

test('prévia financeira rejeita troca concorrente de empresa ou usuário sem expor dados', async () => {
  const me = await a.ok('/me'),
    before = await a.ok('/data');
  for (const expected of [
    { expectedTenantId: 'outra-empresa' },
    { expectedUserId: 'outro-usuario' },
  ]) {
    const out = await a.req('/finance/simulate', { ...expected, month: '2026-11' });
    assert.equal(out.status, 409);
    assert.equal(out.data.scenarios, undefined);
  }
  const s = await a.ok('/finance/simulate', {
    expectedTenantId: me.tenant.id,
    expectedUserId: me.user.id,
    month: '2026-11',
    batchCost: 900,
    yield: 20,
    price: 500,
  });
  assert.equal(s.knownUnitCost, 45);
  assert.equal(s.recommendation, null);
  assert.deepEqual(await a.ok('/data'), before);
});
