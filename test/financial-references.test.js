import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceObservations, compareObservationPrices } from '../src/references.js';

const repository = (purchases, references = []) => ({
  list: (type) => (type === 'purchase' ? purchases : references),
});
const observation = (id, amount, total, date, sequence = 1) => ({
  id,
  date,
  supplier: 'Fornecedor de teste',
  createdAt: `${date}T12:00:00Z`,
  sequence,
  lines: [{ ingredientId: 'chocolate', amount, total }],
});

test('radar distingue R$40/kg de R$36/kg sem empate por arredondamento de grama', () => {
  const r = repository([
    observation('p1', 400000, 1600, '2026-11-01'),
    observation('p2', 1000000, 3600, '2026-11-02'),
  ]);
  const prices = priceObservations(r, 'chocolate', false);
  assert.equal(prices[0].perBase, prices[1].perBase);
  assert.equal(prices[0].perThousandBase, 3600);
  assert.equal(prices[1].perThousandBase, 4000);
  assert.equal(prices[0].comparisonToPrevious, -1);
  assert.equal(prices[1].comparisonToPrevious, null);
  assert.equal(
    prices.reduce((a, b) => (compareObservationPrices(a, b) <= 0 ? a : b)).purchaseId,
    'p2',
  );
});

test('comparação detecta aumento inferior a um centavo na unidade de exibição', () => {
  const prices = priceObservations(
    repository([
      observation('p1', 1000000000, 10000000, '2026-11-01'),
      observation('p2', 1000000000, 10000001, '2026-11-02'),
    ]),
    'chocolate',
  );
  assert.equal(prices[0].perThousandBase, prices[1].perThousandBase);
  assert.equal(prices[0].comparisonToPrevious, 1);
  assert.equal(compareObservationPrices(prices[1], prices[0]), -1);
  assert.equal(compareObservationPrices({ total: 1, amount: 3 }, { total: 2, amount: 6 }), 0);
});

test('radar preserva valores originais e separa referências manuais do histórico de compras', () => {
  const purchases = [observation('p1', 400000, 1600, '2026-11-01')];
  const references = [
    {
      id: 'manual',
      ingredientId: 'chocolate',
      amount: 1000000,
      total: 3600,
      date: '2026-11-02',
      createdAt: '2026-11-02T12:00:00Z',
      sequence: 2,
    },
  ];
  const r = repository(purchases, references);
  const before = JSON.stringify({ purchases, references });
  const prices = priceObservations(r, 'chocolate');
  assert.equal(prices[0].sourceKind, 'manual');
  assert.equal(prices[0].amount, 1000000);
  assert.equal(prices[0].total, 3600);
  assert.equal(prices[0].comparisonToPrevious, -1);
  assert.equal(priceObservations(r, 'chocolate', false).length, 1);
  assert.equal(JSON.stringify({ purchases, references }), before);
});
