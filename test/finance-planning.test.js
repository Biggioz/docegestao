import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyCost, costAmounts, productPlan, financeMonth } from '../src/finance-plan.js';
import { pricingSimulation, financialDashboard } from '../src/finance.js';
import { renderGoals, renderCosts } from '../web/finance-planning.js';
import { renderPricingResult } from '../web/finance.js';

const mock = (data = {}) => ({
  list: (t) => data[t] || [],
  get: (t, id) => {
    const x = (data[t] || []).find((v) => v.id === id);
    if (!x) throw Error('Registro não encontrado');
    return x;
  },
});
const base = {
  batchCost: 900,
  yield: 20,
  price: 500,
  workMinutes: 60,
  hourlyTarget: 2000,
  monthlyFixed: 10000,
  monthlyUnits: 200,
  feesBps: 500,
  marginBps: 2000,
  includedLabor: 0,
  costsReviewed: true,
};
const cost = (patch = {}) => ({
  id: 'cost',
  name: 'Conta',
  status: 'active',
  productId: 'p',
  amount: 101,
  businessShareBps: 5000,
  fixedPart: 1,
  classification: 'mixed',
  facts: { scope: 'shared', frequency: 'monthly', includedInRecipe: 'no' },
  ...patch,
});

test('classificação usa fatos cotidianos, sem confundir compra, investimento e retirada com despesa', () => {
  for (const [facts, expected] of [
    [{ kind: 'rent', scope: 'business', behavior: 'no' }, 'fixed'],
    [{ kind: 'employee', scope: 'business', behavior: 'yes' }, 'variable'],
    [{ kind: 'energy', scope: 'shared', behavior: 'unknown' }, 'mixed'],
    [{ kind: 'equipment', scope: 'business', behavior: 'yes' }, 'investment'],
    [{ kind: 'supplies', scope: 'business', behavior: 'yes' }, 'inventory'],
    [{ kind: 'owner', scope: 'business', behavior: 'no' }, 'personal'],
    [{ kind: 'other', scope: 'business', behavior: 'unknown' }, 'unknown'],
    [{ kind: 'rent', scope: 'personal', behavior: 'no' }, 'personal'],
  ])
    assert.equal(classifyCost(facts).classification, expected);
});

test('conta mista compartilhada conserva centavos no residual, inclusive subcentavos no rateio', () => {
  assert.deepEqual(costAmounts(cost()), { fixed: 1, variable: 50, excluded: false, missing: [] });
  for (let amount = 0; amount < 100; amount++) {
    for (const share of [0, 1, 3333, 5000, 10000]) {
      const a = costAmounts(
        cost({ amount, businessShareBps: share, fixedPart: Math.floor(amount / 2) }),
      );
      assert.equal(a.fixed + a.variable, Math.round((amount * share) / 10000));
    }
  }
});

test('desconhecido não vira zero, custo embutido não duplica e gasto avulso não ganha competência inventada', () => {
  assert.equal(costAmounts(cost({ amount: null, fixedPart: null })).fixed, null);
  assert.ok(costAmounts(cost({ fixedPart: null })).missing.includes('parte fixa da conta'));
  assert.equal(
    costAmounts(cost({ facts: { frequency: 'once', includedInRecipe: 'no' } })).variable,
    null,
  );
  assert.equal(costAmounts(cost({ facts: { includedInRecipe: 'yes' } })).excluded, true);
  assert.equal(costAmounts(cost({ classification: 'investment' })).excluded, true);
  assert.deepEqual(costAmounts(cost({ amount: 0, fixedPart: 0 })).missing, []);
});

test('custos sem produto exigem distribuição explícita; arquivados e lixeira não entram', () => {
  const r = mock({
    product: [{ id: 'p' }],
    'financial-cost': [
      cost(),
      cost({ id: 'shared', productId: '' }),
      cost({ status: 'archived', amount: 9000 }),
    ],
  });
  const before = JSON.stringify(r.list('financial-cost'));
  const p = productPlan(r, 'p');
  assert.equal(p.fixed, 1);
  assert.equal(p.variable, 50);
  assert.ok(p.missing.some((v) => v.includes('atribuir a um produto')));
  assert.equal(JSON.stringify(r.list('financial-cost')), before);
  assert.ok(productPlan(mock({ product: [{ id: 'p' }] }), 'p').missing.length);
});

test('hora mensal preserva a fração original até o custo do trabalho, sem arredondar duas vezes', () => {
  const s = pricingSimulation(mock(), {
    ...base,
    hourlyTarget: null,
    monthlyPay: 100,
    productiveMinutes: 180,
    workMinutes: 180,
    monthlyUnits: 20,
  });
  assert.equal(s.inputs.hourlyTarget, 33);
  assert.equal(s.laborTarget, 100); // 100 cents for all 180 minutes, not 102 from a rounded hourly rate.
  const three = pricingSimulation(mock(), {
    ...base,
    batchCost: 0,
    yield: 1,
    monthlyFixed: 0,
    hourlyTarget: null,
    monthlyPay: 100,
    productiveMinutes: 3,
    workMinutes: 1,
    monthlyUnits: 3,
    feesBps: 0,
    marginBps: 0,
  });
  assert.equal(three.laborTarget, 33);
  assert.equal(three.scenarios[0].monthly.costs, 100); // Not 33 × 3 = 99 cents.
});

test('preço e margem podem ser derivados de meta de lucro própria sem margem universal', () => {
  const s = pricingSimulation(mock(), { ...base, marginBps: null, monthlyProfitTarget: 10000 });
  assert.equal(s.state, 'SIMULADO');
  assert.equal(s.goalPrice, 258);
  assert.equal(s.recommendation.price, 258);
  assert.ok(s.scenarios.some((x) => x.label === 'Custo da receita +10%'));
  assert.ok(s.scenarios.some((x) => x.label === 'Metade do volume mensal (arredondada)'));
  const goal = s.scenarios.at(-1);
  assert.equal(goal.monthly.economicProfit, 10020);
  assert.equal(goal.monthly.revenue, 51600);
  const prior = pricingSimulation(mock(), { ...base, price: 257 }).scenarios[0];
  assert.ok(prior.monthly.economicProfit < 10000);
  assert.throws(() => pricingSimulation(mock(), { ...base, monthlyProfitTarget: -1 }));
});

test('capacidade usa receitas inteiras e bloqueia recomendação acima das horas disponíveis', () => {
  const s = pricingSimulation(mock(), {
    ...base,
    yield: 2,
    monthlyUnits: 3,
    workMinutes: 1,
    productiveMinutes: 1,
  });
  assert.equal(s.capacity.requiredMinutes, 2);
  assert.equal(s.capacity.feasible, false);
  assert.equal(s.recommendation, null);
  assert.equal(s.state, 'INCOMPLETO');
  const partialBatch = pricingSimulation(mock(), {
    ...base,
    monthlyUnits: 1,
    productiveMinutes: 5,
  });
  assert.equal(partialBatch.capacity.requiredMinutes, 60);
  assert.equal(partialBatch.capacity.feasible, false);
});

test('meta de lucro mensal preserva mínimo em centavos em 300 combinações de custo, taxas e volume', () => {
  for (let n = 1; n <= 300; n++) {
    const input = {
      ...base,
      batchCost: n * 31,
      yield: (n % 31) + 1,
      monthlyUnits: n * 7,
      feesBps: n % 9999,
      marginBps: null,
      monthlyProfitTarget: n * 113,
    };
    const s = pricingSimulation(mock(), input);
    assert.ok(s.scenarios.at(-1).monthly.economicProfit >= input.monthlyProfitTarget);
    if (s.goalPrice > 0)
      assert.ok(
        pricingSimulation(mock(), { ...input, price: s.goalPrice - 1 }).scenarios[0].monthly
          .economicProfit < input.monthlyProfitTarget,
      );
  }
});

test('custos mensais cadastrados conservam o valor no agregado sem escalar centavos arredondados por fornada', () => {
  const r = mock({
    product: [{ id: 'p', price: 100 }],
    recipe: [
      {
        id: 'recipe',
        productId: 'p',
        number: 1,
        yield: 3,
        extra: 0,
        extraComplete: true,
        energy: { cost: 0, state: 'CONFIRMADO' },
        lines: [],
      },
    ],
    'financial-cost': [cost({ amount: 1, businessShareBps: 10000, fixedPart: 0 })],
  });
  const s = pricingSimulation(r, {
    ...base,
    productId: 'p',
    usePlan: true,
    hourlyTarget: 0,
    monthlyUnits: 10,
    feesBps: 0,
    marginBps: null,
    monthlyProfitTarget: 1,
  });
  assert.equal(s.plan.variable, 1);
  assert.equal(s.knownUnitCost, 0); // Base da receita, sem ocultar premissas mensais dentro do componente.
  assert.equal(s.scenarios.at(-1).monthly.costs, 1);
  assert.equal(s.scenarios.at(-1).monthly.fixed, 0);
  assert.ok(s.scenarios.at(-1).monthly.economicProfit >= 1);
});

test('metas usam mês de Brasília, entregas líquidas e não fingem apuração de lucro completo', () => {
  const data = {
    order: [
      {
        status: 'delivered',
        deliveredAt: '2026-12-01T01:00:00Z',
        subtotal: 10001,
        discount: 1,
        freight: 500,
        total: 10500,
        paid: 300,
        deliveryCosts: [{ cost: 2000, state: 'INCOMPLETO' }],
      },
    ],
    payment: [{ at: '2026-12-01T01:00:00Z', amount: 300 }],
    'financial-goal': [{ month: '2026-11', revenue: 20000, profit: 5000 }],
  };
  const r = mock(data),
    before = JSON.stringify(data);
  const d = financialDashboard(r, '2026-11');
  assert.equal(d.revenue.actual, 10000);
  assert.equal(d.revenue.gap, 10000);
  assert.equal(d.revenue.progressBps, 5000);
  assert.equal(d.overview.received, 300);
  assert.equal(d.profit.actual, null);
  assert.equal(d.profit.progressBps, null);
  assert.equal(d.overview.completeness.incompleteDeliveries, 1);
  assert.equal(financialDashboard(r, '2026-12').revenue.actual, 0);
  assert.equal(JSON.stringify(data), before);
  assert.equal(financeMonth('2028-02').to, '2028-02-29');
  for (const m of ['2026-13', '2026-00', '26-01', 'javascript:alert(1)', '1900-01'])
    assert.throws(() => financeMonth(m));
});

test('tela mantém metas no topo, lucro incompleto, gráficos consultáveis e valores ocultáveis', () => {
  const d = financialDashboard(mock(), '2026-11');
  const h = (v) =>
    String(v ?? '')
      .replaceAll('<', '&lt;')
      .replaceAll('"', '&quot;');
  const c = {
    h,
    cash: (v) => (v == null ? 'Não informado' : `BRL ${v}`),
    button: () => '<button>Editar</button>',
    field: () => '',
    formStart: () => '<form>',
  };
  const html = renderGoals(d, c);
  assert.match(html, /Realizado: ainda não apurado/);
  assert.match(html, /from=2026-11-01/);
  assert.doesNotMatch(html, /<meter/);
  const s = pricingSimulation(mock(), base);
  const result = renderPricingResult(s, c);
  assert.match(result, /financial-scenario/);
  assert.match(result, /financial-edit-input/);
  assert.match(result, /<meter/);
  assert.doesNotMatch(renderPricingResult(s, { ...c, hiddenMoney: true }), /<meter/);
  const costs = renderCosts({
    ...c,
    state: { data: { product: [], expense: [], 'financial-cost': [] } },
    empty: () => 'Comece',
  });
  assert.match(costs, /não registra pagamento/);
});
