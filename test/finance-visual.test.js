import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  financialCostSummary,
  revenueGoalPath,
  financialDashboard,
  pricingSimulation,
} from '../src/finance.js';
import {
  renderFinanceVisual,
  renderLiveSummary,
  renderWeightChart,
  renderGoalPath,
} from '../web/finance-visual.js';
import { renderPricingForm, pricingInput } from '../web/finance.js';

const mock = (data = {}) => ({
  list: (type) => data[type] || [],
  get: (type, id) => data[type]?.find((x) => x.id === id),
});
const cost = (patch = {}) => ({
  id: 'c',
  name: 'Custo fictício',
  status: 'active',
  classification: 'fixed',
  amount: 10001,
  businessShareBps: 10000,
  fixedPart: null,
  facts: { frequency: 'monthly', scope: 'business', includedInRecipe: 'no' },
  ...patch,
});
const base = {
  batchCost: 1001,
  yield: 20,
  price: 500,
  monthlyFixed: 0,
  monthlyUnits: 200,
  workMinutes: 0,
  hourlyTarget: 0,
  feesBps: 0,
  marginBps: 2000,
  includedLabor: 0,
  costsReviewed: true,
  month: '2026-11',
};
const h = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
const c = {
  month: '2026-11',
  productId: 'p',
  state: {
    data: { product: [{ id: 'p', name: '<Brownie>', price: 500 }], recipe: [], order: [] },
    insights: { costs: [] },
  },
  h,
  cash: (v) => (v == null ? 'Não informado' : `BRL ${v}`),
  button: (text, action) => `<button data-action="${action}">${text}</button>`,
  formStart: () => '<form>',
  field: () => '',
  select: () => '',
  formEnd: () => '</form>',
};

test('resumo visual soma apenas premissas mensais conferidas e conserva rateio misto', () => {
  const data = {
    'financial-cost': [
      cost(),
      cost({ classification: 'mixed', amount: 101, businessShareBps: 5000, fixedPart: 1 }),
      cost({ amount: null }),
      cost({ classification: 'investment' }),
      cost({ facts: { includedInRecipe: 'yes' } }),
      cost({ status: 'archived', amount: 99999 }),
    ],
  };
  const before = JSON.stringify(data),
    s = financialCostSummary(mock(data));
  assert.equal(s.fixed, 10002);
  assert.equal(s.variable, 50);
  assert.equal(s.total, 10052);
  assert.equal(s.knownCount, 2);
  assert.equal(s.pendingCount, 1);
  assert.equal(s.excludedCount, 2);
  assert.equal(s.fixedBps + s.variableBps, 10000);
  assert.equal(JSON.stringify(data), before);
  assert.equal(financialCostSummary(mock()).fixedKnown, false);
  assert.equal(
    financialCostSummary(mock({ 'financial-cost': [cost({ amount: 0 })] })).fixedKnown,
    true,
  );
});

test('caminho da meta usa teto em centavos, entregas líquidas locais e nunca presume demanda', () => {
  const data = {
    'financial-goal': [{ month: '2026-11', revenue: 20001 }],
    order: [
      {
        status: 'delivered',
        deliveredAt: '2026-12-01T01:00:00Z',
        subtotal: 10001,
        discount: 1,
        freight: 800,
        total: 10800,
        paid: 0,
        deliveryCosts: [],
      },
    ],
  };
  const before = JSON.stringify(data),
    r = mock(data),
    goal = revenueGoalPath(r, '2026-11', 260);
  assert.equal(goal.remaining, 10001);
  assert.equal(goal.units, 39);
  assert.match(goal.basis, /Não prevê/);
  assert.equal(revenueGoalPath(r, '2026-12', 260), null);
  assert.equal(revenueGoalPath(r, '2026-11', 0), null);
  assert.equal(JSON.stringify(data), before);
  assert.equal(
    revenueGoalPath(mock({ 'financial-goal': [{ month: '2026-11', revenue: 0 }] }), '2026-11', 260)
      .units,
    0,
  );
});

test('conversor mantém branco desconhecido, zero confirmado e mesmas escalas do simulador', () => {
  const b = pricingInput({
    price: '8.50',
    hourlyTarget: '20',
    productiveHours: '1.5',
    feesPercent: '3.25',
    marginPercent: '',
    monthlyFixed: '0',
    costsReviewed: 'on',
  });
  assert.equal(b.price, 850);
  assert.equal(b.hourlyTarget, 2000);
  assert.equal(b.productiveMinutes, 90);
  assert.equal(b.feesBps, 325);
  assert.equal(b.marginBps, null);
  assert.equal(b.monthlyFixed, 0);
  assert.equal(b.includedLabor, null);
  assert.equal(b.costsReviewed, true);
});

test('resultado unitário exibido deriva do agregado e cenário de meta exige completude', () => {
  const r = mock({ 'financial-goal': [{ month: '2026-11', revenue: 10001 }] });
  const s = pricingSimulation(r, base),
    chosen = s.scenarios.find((x) => x.label === 'Preço escolhido');
  assert.equal(s.knownUnitCost, 50);
  assert.equal(chosen.economicProfit, 8999);
  assert.equal(chosen.unitEconomicProfit, 450);
  assert.equal(s.goalPath.price, 63);
  assert.equal(s.goalPath.units, 159);
  assert.equal(s.inputs.price, 500);
  const partial = pricingSimulation(r, { ...base, costsReviewed: false });
  assert.equal(partial.goalPath, null);
  assert.equal(partial.recommendation, null);
});

test('nova composição conserva links, mês, lucro desconhecido, custos e formulário canônico', () => {
  const d = financialDashboard(
    mock({ 'financial-goal': [{ month: '2026-11', revenue: 20000, profit: 4000 }] }),
    c.month,
  );
  const html = renderFinanceVisual(d, c, renderPricingForm({ ...c, compactFinance: true }));
  for (const title of [
    'Minha meta do mês',
    'Meta de faturamento',
    'Meta de lucro',
    'Movimentação registrada',
    'Falta receber',
    'Recomendação do DoceGestão',
    'Seus custos',
    'Calculadora de preço',
    'Composição do custo',
    'Como chegar na meta',
    'Quanto vendi',
  ])
    assert.ok(html.includes(title), title);
  assert.match(html, /Progresso da meta mensal de faturamento/);
  assert.match(html, /Realizado: ainda não apurado/);
  assert.match(html, /Posição atual · todos os períodos/);
  assert.match(html, /month=2026-11/);
  assert.match(html, /returnTo=/);
  assert.doesNotMatch(html, /lucro realizado.*<meter|value="35"/);
  assert.match(html, /name="costsReviewed"/);
  assert.match(html, /name="usePlan"/);
  assert.match(html, /Conferir custos, taxas e outras premissas/);
});

test('privacidade oculta valores e gráficos; ação na origem distingue taxas, trabalho e receita', () => {
  const s = pricingSimulation(mock(), {
    ...base,
    workMinutes: 30,
    hourlyTarget: 1000,
    feesBps: 500,
  });
  const chart = renderWeightChart(s, c);
  assert.match(chart, /data-id="feesPercent"/);
  assert.match(chart, /data-id="hourlyTarget"/);
  assert.match(chart, /returnTo=/);
  assert.match(chart, /com taxas no preço testado/);
  const hidden = { ...c, hiddenMoney: true, cash: () => '••••' },
    d = financialDashboard(mock(), c.month);
  const html = renderFinanceVisual(d, hidden, renderLiveSummary(s, hidden));
  assert.doesNotMatch(html, /<meter/);
  assert.doesNotMatch(html, /BRL \d/);
  assert.match(html, /Valores ocultos/);
  assert.doesNotMatch(
    renderGoalPath({ goalPath: { month: '2026-12', units: 999, price: 500 } }, d, c),
    /999 unidades/,
  );
});
