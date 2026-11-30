import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockCostReference } from '../src/references.js';
import { costRecipe } from '../src/operations.js';
const lot = (id, amount, cost, extra = {}) => ({
  id,
  version: 1,
  ingredientId: 'chocolate',
  amount,
  initialAmount: amount,
  cost,
  status: 'available',
  expires: '9999-01-01',
  ...extra,
});
const recipe = {
  id: 'recipe',
  version: 1,
  number: 1,
  yield: 20,
  extra: 0,
  extraComplete: true,
  energy: { kind: 'none', state: 'MEDIDO', cost: 0 },
  lines: [{ ingredientId: 'chocolate', amount: 250000 }],
};
function repo(lots, references = []) {
  return {
    list(type) {
      return { lot: lots, 'price-reference': references, purchase: [] }[type] || [];
    },
    get(type, id) {
      assert.equal(type, 'ingredient');
      assert.equal(id, 'chocolate');
      return { id, name: 'Chocolate', unit: 'g' };
    },
  };
}
test('média ponderada usa custo residual e quantidade, sem média simples dos preços nem movimentação', () => {
  const lots = [
    lot('a', 1000000, 3600),
    lot('b', 2000000, 6000),
    lot('expired', 9000000, 1, { expires: '2000-01-01' }),
    lot('blocked', 9000000, 1, { status: 'blocked' }),
  ];
  const before = structuredClone(lots),
    r = repo(lots),
    stock = stockCostReference(r, 'chocolate', '2026-11-23');
  assert.equal(stock.amount, 3000000);
  assert.equal(stock.total, 9600);
  assert.equal(stock.lots.length, 2);
  const cost = costRecipe(r, recipe);
  assert.equal(cost.total, 800);
  assert.equal(cost.unit, 40);
  assert.equal(cost.components[0].sourceKind, 'stock-average');
  assert.equal(cost.provenance.dependencies.length, 2);
  assert.deepEqual(lots, before);
});
test('lotes parcialmente consumidos conservam centavos residuais e não usam o custo inicial inteiro', () => {
  const r = repo([lot('a', 500000, 3600, { initialAmount: 1000000 }), lot('b', 2000000, 6000)]);
  const average = stockCostReference(r, 'chocolate', '2026-11-23');
  assert.equal(average.total, 7800);
  assert.equal(average.amount, 2500000);
  assert.equal(costRecipe(r, recipe).total, 780);
  const residual = stockCostReference(
    repo([lot('cent', 2000, 1, { initialAmount: 3000 })]),
    'chocolate',
    '2026-11-23',
  );
  assert.equal(residual.total, 1);
  assert.equal(residual.amount, 2000);
});
test('sem saldo apto usa referência identificada e preserva o exemplo de chocolate a 45 centavos', () => {
  const references = [
    {
      id: 'reference',
      ingredientId: 'chocolate',
      amount: 1000000,
      total: 3600,
      date: '2026-11-01',
      createdAt: '2026-11-01T12:00:00Z',
      sequence: 1,
    },
  ];
  const r = repo([lot('empty', 0, 3600, { initialAmount: 1000000 })], references);
  assert.equal(stockCostReference(r, 'chocolate', '2026-11-23'), null);
  const cost = costRecipe(r, recipe);
  assert.equal(cost.total, 900);
  assert.equal(cost.unit, 45);
  assert.equal(cost.components[0].sourceKind, 'manual');
});
