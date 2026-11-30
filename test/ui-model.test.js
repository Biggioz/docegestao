import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  productionView,
  dayInSaoPaulo,
  nextDay,
  searchRecords,
  setupProgress,
  productionCheck,
} from '../web/ui-model.js';
import { today } from '../src/operations.js';
import { renderHome } from '../web/experience.js';
test('planejamento seleciona o dia em São Paulo e não mistura insumos de outros períodos', () => {
  const data = {
      finished: [
        { amount: 6, expires: '2026-11-07' },
        { amount: 50, expires: '2026-11-05' },
      ],
    },
    insights = {
      plans: [
        {
          orderId: 'a',
          dueAt: '2026-11-07T01:00:00Z',
          requested: 3,
          units: 3,
          fromStock: 0,
          requirements: [
            {
              ingredientId: 'i',
              name: 'Chocolate',
              unit: 'g',
              required: 100000,
              available: 50000,
              missing: 50000,
            },
          ],
        },
        {
          orderId: 'b',
          dueAt: '2026-11-07T13:00:00Z',
          requested: 30,
          units: 24,
          fromStock: 6,
          requirements: [
            {
              ingredientId: 'i',
              name: 'Chocolate',
              unit: 'g',
              required: 720000,
              available: 720000,
              missing: 0,
            },
          ],
        },
      ],
    };
  const tomorrow = productionView(data, insights, 'tomorrow', '2026-11-06');
  assert.equal(tomorrow.requested, 30);
  assert.equal(tomorrow.toProduce, 24);
  assert.equal(tomorrow.fromStock, 6);
  assert.equal(tomorrow.shopping[0].required, 720000);
  assert.equal(tomorrow.finished, 6);
  const today = productionView(data, insights, 'today', '2026-11-06');
  assert.equal(today.requested, 3);
  assert.equal(today.shopping[0].missing, 50000);
  assert.equal(dayInSaoPaulo('2026-11-07T01:00:00Z'), '2026-11-06');
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
});
test('busca normaliza acentos sem consultar API e inclui somente cadastros carregados', () => {
  const data = {
    product: [{ id: 'a', name: 'Pão de mel' }],
    customer: [{ id: 'b', name: 'Maria', phone: '+55119999' }],
    ingredient: [{ id: 'c', name: 'Açúcar refinado' }],
  };
  assert.equal(searchRecords(data, 'pao')[0].id, 'a');
  assert.equal(searchRecords(data, 'acucar')[0].id, 'c');
  assert.equal(searchRecords(data, '1199')[0].id, 'b');
  assert.deepEqual(searchRecords(data, 'x'), []);
  assert.deepEqual(searchRecords(data, 'inexistente'), []);
});
test('onboarding descreve tarefas reais sem usar porcentagens arbitrárias', () => {
  const steps = setupProgress({ product: [{}], ingredient: [], recipe: [], order: [] });
  assert.equal(steps.filter((s) => s.done).length, 1);
  assert.equal(steps.find((s) => !s.done).action, 'ingredient');
});
test('revisão de produção exclui lotes vencidos e mostra a falta antes de confirmar', () => {
  const data = {
    recipe: [{ id: 'r', lines: [{ ingredientId: 'i', amount: 120000 }] }],
    ingredient: [{ id: 'i', name: 'Manteiga', unit: 'g' }],
    lot: [
      { ingredientId: 'i', status: 'available', amount: 140000, expires: '2026-11-08' },
      { ingredientId: 'i', status: 'available', amount: 999000, expires: '2026-11-05' },
    ],
  };
  const check = productionCheck(data, 'r', 2, '2026-11-06');
  assert.equal(check[0].available, 140000);
  assert.equal(check[0].missing, 100000);
  assert.equal(productionCheck(data, 'r', 1, '2026-11-06')[0].missing, 0);
  assert.equal(today('2026-11-07T01:00:00Z'), '2026-11-06');
});
test('painel não desconta novamente o pagamento da compra dos custos das entregas', () => {
  const html = renderHome({
    state: {
      me: { user: { name: 'Teste' } },
      data: { product: [{ id: 'p' }], ingredient: [], recipe: [], order: [], lot: [] },
      insights: {
        alerts: [],
        costs: [],
        ranking: [{ revenue: 3000, cost: 1000, contribution: 2000 }],
        finance: { spent: 5000, received: 0, receivable: 0 },
      },
    },
    h: (v) => String(v ?? ''),
    cash: (v) => 'VALOR_' + v,
    button: () => '',
    empty: () => '',
  });
  const metric = html.match(/Resultado parcial[\s\S]*?metric-detail/)[0];
  assert.match(metric, /VALOR_2000/);
  assert.doesNotMatch(metric, /VALOR_-3000/);
});
