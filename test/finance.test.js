import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pricingSimulation,
  financialOverview,
  financialAudit,
  paidExpense,
} from '../src/finance.js';
import { money, ratio, productData } from '../src/domain.js';
import { recipe, today } from '../src/operations.js';
import { insights, simulate } from '../src/intelligence.js';
import { selectOrders } from '../web/detail-model.js';
import { database, repository, transaction } from '../src/db.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const empty = {
  list: () => [],
  get: () => {
    throw Error('Sem acesso');
  },
};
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
const mock = (data) => ({
  list: (t) => data[t] || [],
  get: (t, id) => {
    const found = (data[t] || []).find((x) => x.id === id);
    if (!found) throw Error('Sem acesso');
    return found;
  },
});

test('preço cobre custo, fixos, hora e margem sobre receita, sem usar markup', () => {
  const s = pricingSimulation(empty, base);
  assert.equal(s.state, 'SIMULADO');
  assert.equal(s.laborTarget, 2000);
  assert.equal(s.floorPrice, 206); // (45 + 100 + 50) / .95 rounded upward
  assert.equal(s.targetPrice, 260); // (45 + 100 + 50) / .75
  const target = s.scenarios[2];
  assert.equal(target.revenue, 5200);
  assert.equal(target.fees, 260);
  assert.equal(target.fixedAllocated, 1000);
  assert.equal(target.economicProfit, 1040);
  assert.equal(target.marginBps, 2000);
  assert.equal(target.availableHourly, 3040);
  assert.equal(s.recommendation.price, 260);
  assert.ok(s.scenarios[3].economicProfit < target.economicProfit);
  assert.ok(s.scenarios[4].economicProfit < target.economicProfit);
});
test('trabalho incluído nunca é descontado duas vezes', () => {
  const a = pricingSimulation(empty, base),
    b = pricingSimulation(empty, { ...base, batchCost: 2900, includedLabor: 2000 });
  assert.equal(b.addedLabor, 0);
  assert.equal(a.targetPrice, b.targetPrice);
  assert.equal(a.scenarios[2].economicProfit, b.scenarios[2].economicProfit);
  assert.equal(a.scenarios[2].availableHourly, b.scenarios[2].availableHourly);
});
test('meta mensal usa horas produtivas e hora explícita tem precedência', () => {
  assert.equal(
    pricingSimulation(empty, {
      ...base,
      hourlyTarget: null,
      monthlyPay: 240000,
      productiveMinutes: 7200,
    }).inputs.hourlyTarget,
    2000,
  );
  assert.equal(
    pricingSimulation(empty, { ...base, monthlyPay: 999999, productiveMinutes: 1 }).inputs
      .hourlyTarget,
    2000,
  );
});
test('dados ausentes mantêm recomendação indisponível e zero confirmado é válido', () => {
  const s = pricingSimulation(empty, { ...base, feesBps: null, costsReviewed: false });
  assert.equal(s.state, 'INCOMPLETO');
  assert.equal(s.recommendation, null);
  assert.ok(s.missing.includes('taxas e tributos'));
  assert.equal(s.targetPrice, null);
  assert.equal(
    pricingSimulation(empty, {
      ...base,
      batchCost: 0,
      monthlyFixed: 0,
      hourlyTarget: 0,
      includedLabor: 0,
    }).state,
    'SIMULADO',
  );
});
test('taxas e margem inválidas, rendimento/volume nulos e valores inseguros são recusados', () => {
  for (const patch of [
    { feesBps: 5000, marginBps: 5000 },
    { yield: 0 },
    { monthlyUnits: 0 },
    { batchCost: NaN },
    { hourlyTarget: Infinity },
    { batchCost: -1 },
    { feesBps: 1.2 },
    { includedLabor: 901 },
  ])
    assert.throws(() => pricingSimulation(empty, { ...base, ...patch }));
});
test('preço usa custo total da receita antes de dividir, sem erro unitário acumulado', () => {
  const s = pricingSimulation(empty, {
    ...base,
    batchCost: 1,
    yield: 3,
    hourlyTarget: 0,
    monthlyFixed: 0,
    feesBps: 0,
    marginBps: 0,
  });
  assert.equal(s.floorPrice, 1);
  assert.equal(s.scenarios[1].variableCost, 1);
  assert.equal(s.scenarios[1].economicProfit, 2);
});
test('referência externa só produz cenário com comparabilidade confirmada; sem margem universal', () => {
  const a = pricingSimulation(empty, { ...base, marketId: 'demarchi-brownie-60' });
  assert.equal(a.market.price, 687);
  assert.equal(a.market.scenario, null);
  assert.equal(
    pricingSimulation(empty, { ...base, marketId: 'demarchi-brownie-60', marketComparable: true })
      .market.scenario.price,
    687,
  );
  assert.throws(() => pricingSimulation(empty, { ...base, marketId: 'inventada' }));
});
test('centenas de combinações mantêm margem e preço mínimo por centavo', () => {
  for (let i = 1; i <= 300; i++) {
    const b = {
      ...base,
      batchCost: i * 31,
      yield: 1 + (i % 30),
      monthlyFixed: i * 117,
      monthlyUnits: 1 + i * 3,
      feesBps: i % 1000,
      marginBps: i % 5000,
    };
    const s = pricingSimulation(empty, b),
      t = s.scenarios[2];
    assert.ok(BigInt(t.economicProfit) * 10000n >= BigInt(t.revenue) * BigInt(b.marginBps));
    const prev = pricingSimulation(empty, { ...b, price: s.targetPrice - 1 }).scenarios[0];
    assert.ok(
      BigInt(prev.economicProfit) * 10000n < BigInt(prev.revenue) * BigInt(b.marginBps) ||
        BigInt(prev.monthly.economicProfit) * 10000n <
          BigInt(prev.monthly.revenue) * BigInt(b.marginBps),
    );
  }
});
test('saldo, sinais, receita e estoque não duplicam compra paga no resultado', () => {
  const r = mock({
    order: [
      {
        id: 'o',
        status: 'delivered',
        deliveredAt: '2026-11-06T12:00:00Z',
        subtotal: 10000,
        discount: 1000,
        freight: 500,
        total: 9500,
        paid: 5000,
        deliveryCosts: [{ cost: 3000 }],
      },
      { id: 'open', status: 'accepted', total: 2000, paid: 1000 },
    ],
    payment: [{ amount: 6000, at: '2026-11-06T12:00:00Z' }],
    expense: [
      { category: 'purchase', purchaseId: 'p', amount: 4000, date: '2026-11-06' },
      { category: 'fixed', amount: 1000, date: '2026-11-06' },
    ],
    purchase: [
      {
        id: 'p',
        supplier: 'Teste',
        lines: [
          { category: 'ingredient', total: 5000 },
          { category: 'personal', total: 9000 },
        ],
      },
    ],
    loss: [{ cost: 100, at: '2026-11-06T12:00:00Z' }],
  });
  const f = financialOverview(r);
  assert.equal(f.cash, 1000);
  assert.equal(f.advances, 1000);
  assert.equal(f.productRevenue, 9000);
  assert.equal(f.partialResult, 4900);
  assert.equal(f.payable, 1000);
  assert.equal(f.freightRevenue, 500);
  assert.equal(f.state, 'INCOMPLETO');
});
test('auditoria encontra recebimento divergente, perda antiga e saldo impossível', () => {
  const r = mock({
    order: [
      {
        id: 'o',
        status: 'open',
        items: [{ quantity: 1, price: 100 }],
        subtotal: 100,
        total: 100,
        paid: 99,
        discount: 0,
        freight: 0,
      },
    ],
    lot: [{ id: 'l', initialAmount: 100, amount: 60, cost: 100 }],
    loss: [{ lotId: 'l', amount: 50 }],
    expense: [{ id: 'e', date: '9999-12-31' }],
  });
  const a = financialAudit(r);
  assert.equal(a.state, 'DIVERGENTE');
  for (const code of [
    'PAYMENT_BALANCE',
    'INGREDIENT_CONSERVATION',
    'LEGACY_LOSS_COST',
    'FUTURE_PAID_EXPENSE',
  ])
    assert.ok(a.issues.some((i) => i.code === code));
});
test('auditoria concilia produção e acabado, inclusive sem nenhuma entrega', () => {
  const r = mock({
    production: [
      {
        id: 'run',
        productId: 'p',
        output: 20,
        consumed: [{ cost: 100 }],
        costSnapshot: { ingredientCost: 90, energy: 0, extra: 0, total: 90 },
      },
    ],
    finished: [
      {
        id: 'f',
        productionId: 'run',
        productId: 'p',
        amount: 20,
        initialAmount: 20,
        totalCost: 999,
      },
    ],
  });
  const audit = financialAudit(r);
  assert.ok(audit.issues.some((i) => i.code === 'PRODUCTION_COST'));
  assert.ok(audit.issues.some((i) => i.code === 'PRODUCTION_FINISHED'));
});
test('money e ratio arredondam negativos simetricamente', () => {
  for (let i = -20; i <= 20; i++) assert.equal(money(i, 2), ratio(i, 1, 2));
  assert.equal(money(-5, 2), -3);
});
test('nova meta de produto é opcional e não assume 30%', () => {
  assert.equal(productData(null, null, { name: 'Teste' }).minMargin, null);
});
test('energia rateia ciclo antes do único arredondamento final', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doce-fin-energy-'));
  const db = database(dir),
    ctx = { tenantId: 't', userId: null },
    r = repository(db, ctx);
  try {
    db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run('t', 'Fictícia');
    const p = r.create('product', { name: 'Teste' }),
      i = r.create('ingredient', { name: 'I', unit: 'g' });
    const rec = recipe(db, ctx, {
      productId: p.id,
      lines: [{ ingredientId: i.id, amount: 1000 }],
      yield: 1,
      energy: {
        kind: 'electric',
        rateMilli: 1,
        minutes: 1,
        unitPrice: 36000,
        sharePercent: 50,
        evidence: 'Medição fictícia',
      },
      extra: 0,
    });
    assert.equal(rec.energy.cost, 0);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('dia financeiro de Brasília coincide com análise no limite UTC', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doce-fin-day-')),
    db = database(dir),
    ctx = { tenantId: 't', userId: null };
  try {
    db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run('t', 'Fictícia');
    const r = repository(db, ctx);
    r.create('payment', { at: '2026-11-07T01:00:00Z', amount: 123 });
    r.create('order', {
      status: 'delivered',
      deliveredAt: '2026-11-07T01:00:00Z',
      total: 100,
      paid: 0,
      subtotal: 100,
      discount: 0,
      freight: 0,
      items: [],
      deliveryCosts: [],
    });
    assert.equal(insights(db, ctx, '2026-11-06', '2026-11-06').finance.received, 123);
    assert.equal(insights(db, ctx, '2026-11-07', '2026-11-07').finance.received, 0);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('despesa futura, pagamento excessivo e vínculo incompatível não persistem', () => {
  let writes = 0;
  const r = {
    ...mock({
      purchase: [{ id: 'p', date: today(), lines: [{ category: 'ingredient', total: 100 }] }],
    }),
    create: () => writes++,
  };
  const b = {
    description: 'Teste',
    date: today(),
    category: 'purchase',
    purchaseId: 'p',
    amount: 101,
  };
  assert.throws(() => paidExpense(r, b));
  assert.throws(() => paidExpense(r, { ...b, amount: 1, date: '9999-01-01' }));
  assert.throws(() => paidExpense(r, { ...b, amount: 1, category: 'fixed' }));
  assert.equal(writes, 0);
});
test('desconto não esconde prejuízo de um centavo por receita no arredondamento unitário', () => {
  const r = mock({
    product: [{ id: 'p', price: 50 }],
    recipe: [
      {
        id: 'rec',
        productId: 'p',
        number: 1,
        yield: 20,
        extra: 1001,
        extraComplete: true,
        energy: { cost: 0, state: 'MEDIDO' },
        lines: [],
      },
    ],
  });
  const s = simulate(r, { productId: 'p', discountPercent: 0 });
  assert.equal(s.cost.unit, 50);
  assert.equal(s.batchContribution, -1);
  assert.equal(s.additionalUnitsFactor, null);
});
test('overview aplica período ao resultado e caixa mantendo saldos atuais explícitos', () => {
  const r = mock({
    order: [
      {
        id: 'o',
        status: 'delivered',
        deliveredAt: '2026-11-07T01:00:00Z',
        subtotal: 100,
        discount: 0,
        freight: 0,
        total: 100,
        paid: 50,
        deliveryCosts: [{ cost: 30 }],
      },
    ],
    payment: [{ at: '2026-11-07T01:00:00Z', amount: 50 }],
    expense: [],
    loss: [],
  });
  const f = financialOverview(r, { from: '2026-11-07', to: '2026-11-07' });
  assert.equal(f.received, 0);
  assert.equal(f.productRevenue, 0);
  assert.equal(f.partialResult, 0);
  assert.equal(f.receivable, 50);
  assert.match(f.balanceScope, /atual/);
});
test('link de falta receber seleciona pedidos com saldo, inclusive entregues, sem cancelados', () => {
  const data = [
    { id: 'a', status: 'delivered', total: 100, paid: 50, dueAt: '2026-11-06T12:00:00Z' },
    { id: 'b', status: 'accepted', total: 100, paid: 100, dueAt: '2026-11-06T12:00:00Z' },
    { id: 'c', status: 'cancelled', total: 100, paid: 0, dueAt: '2026-11-06T12:00:00Z' },
  ];
  assert.deepEqual(
    selectOrders(data, { status: 'receivable' }).map((o) => o.id),
    ['a'],
  );
});
