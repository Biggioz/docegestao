import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  onboarding,
  pendingForRoute,
  renderSetupRibbon,
  renderSetupGuide,
  renderSetupHint,
} from '../web/onboarding.js';
const h = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const state = () => ({
  me: { role: 'owner' },
  data: { product: [], recipe: [], customer: [], order: [], purchase: [] },
  insights: { costs: [] },
  drafts: [],
});
const context = (s, route = 'home') => ({
  state: s,
  route,
  h,
  button: (label, action, id = '', cls = '') =>
    `<button class="${cls}" data-action="${action}" data-id="${h(id)}">${label}</button>`,
});

test('primeiros passos partem de fatos e não exigem nota, pagamento ou estoque inicial', () => {
  const s = state(),
    before = structuredClone(s),
    model = onboarding(s);
  assert.deepEqual(
    model.tasks.map((t) => t.id),
    ['recipe', 'customer', 'order'],
  );
  assert.equal(pendingForRoute(model, 'stock').length, 0);
  assert.equal(pendingForRoute(model, 'finance').length, 0);
  assert.deepEqual(s, before);
});
test('revenda com clientes e encomendas não recebe pendência de receita de fabricação', () => {
  const s = state();
  s.data.product = [{ id: 'p', kind: 'resale', price: 1500 }];
  s.data.customer = [{ id: 'c' }];
  s.data.order = [{ id: 'o', status: 'open' }];
  assert.equal(onboarding(s).tasks.length, 0);
  assert.match(renderSetupRibbon(context(s)), /Primeiros passos organizados/);
});
test('custo parcial e preço ausente apontam à fonte e deixam de sinalizar quando os fatos mudam', () => {
  const s = state();
  s.data.product = [{ id: 'p', name: 'Brownie', price: null }];
  s.data.recipe = [{ productId: 'p', yield: 20, lines: [{ amount: 250000 }] }];
  s.data.customer = [{ id: 'c' }];
  s.data.order = [{ status: 'open' }];
  s.insights.costs = [{ productId: 'p', name: 'Brownie', cost: { missing: ['energia/gás'] } }];
  const model = onboarding(s);
  assert.deepEqual(
    model.tasks.map((t) => t.id),
    ['costs', 'pricing'],
  );
  assert.equal(pendingForRoute(model, 'production', true).length, 2);
  assert.equal(model.tasks[0].action, 'recipe');
  assert.equal(model.tasks[0].entityId, 'p');
  assert.equal(model.tasks[0].optional, true);
  s.insights.costs[0].cost.missing = [];
  s.data.product[0].price = 1500;
  assert.equal(onboarding(s).tasks.length, 0);
});
test('estoque sinaliza recebimento material pendente, sem converter nota pessoal em obrigação de entrada', () => {
  const s = state();
  s.data.purchase = [
    { id: 'personal', lines: [{ category: 'personal', amount: 1000, received: 0 }] },
  ];
  assert.equal(pendingForRoute(onboarding(s), 'stock').length, 0);
  s.data.purchase.push({
    id: 'physical',
    lines: [{ category: 'ingredient', amount: 1000000, received: 400000 }],
  });
  const task = pendingForRoute(onboarding(s), 'stock')[0];
  assert.equal(task.entityId, 'physical');
  assert.equal(task.action, 'receive');
  s.data.purchase[1].lines[0].received = 1000000;
  assert.equal(pendingForRoute(onboarding(s), 'stock').length, 0);
});
test('faixa inicial não abre o guia e rascunhos vazios não ocupam o painel', () => {
  const s = state();
  s.drafts = [
    {
      key: 'blank',
      kind: 'guided-recipe',
      status: 'active',
      data: { values: [{ name: 'preparation', value: 'baked' }] },
    },
    {
      key: 'mine',
      kind: 'guided-recipe',
      status: 'active',
      data: { step: 1, values: [{ name: 'name', value: 'Brownie' }] },
    },
  ];
  const c = context(s),
    ribbon = renderSetupRibbon(c);
  assert.match(ribbon, /Configurar primeiros passos/);
  assert.doesNotMatch(ribbon, /journey-options|<details|Continue de onde parou/);
  assert.match(ribbon, /data-id="mine"/);
  const guide = renderSetupGuide(c);
  assert.match(guide, /etapa 2/);
  assert.doesNotMatch(guide, /data-id="blank"/);
  assert.match(guide, /Receita · recomendado/);
  assert.match(guide, /Encomenda/);
  assert.match(guide, /Compra/);
});
test('consulta mostra uma orientação por contexto, escapa dados e não ativa módulos futuros', () => {
  const s = state();
  s.data.product = [{ id: 'p', name: '<img src=x onerror=alert(1)>', price: null }];
  assert.equal((renderSetupHint(context(s, 'products')).match(/<aside/g) || []).length, 1);
  assert.match(renderSetupGuide(context(s)), /&lt;img/);
  assert.equal(renderSetupHint(context(s, 'future-0')), '');
  assert.equal(renderSetupHint(context(s, 'finance')), '');
  s.me.role = 'viewer';
  assert.equal(renderSetupRibbon(context(s)), '');
  assert.equal(renderSetupHint(context(s, 'products')), '');
});
