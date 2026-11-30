import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeHref, readRoute, returnHref, periodValues } from '../web/routes.js';
import { selectOrders, deliveredDetails } from '../web/detail-model.js';
import { metric, renderHome, renderProduction } from '../web/experience.js';
import { renderDetail } from '../web/details.js';
const h = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const order = {
  id: 'o',
  customerId: 'c',
  status: 'delivered',
  dueAt: '2026-11-07T01:00:00Z',
  deliveredAt: '2026-11-07T01:00:00Z',
  subtotal: 3000,
  discount: 300,
  freight: 200,
  total: 2900,
  paid: 0,
  items: [{ productId: 'p', name: 'Brownie', price: 1500, quantity: 2 }],
  deliveryCosts: [{ cost: 1000, state: 'INCOMPLETO' }],
};
function context(params = '') {
  return {
    params: new URLSearchParams(params),
    state: {
      me: { role: 'owner', user: { name: 'Teste' } },
      data: {
        customer: [{ id: 'c', name: 'Cliente de teste' }],
        product: [{ id: 'p', name: 'Brownie', price: 1500 }],
        order: [structuredClone(order)],
        ingredient: [{ id: 'i', name: 'Chocolate', unit: 'g' }],
        recipe: [
          {
            id: 'r',
            productId: 'p',
            number: 2,
            yield: 10,
            lines: [{ ingredientId: 'i', amount: 100000 }],
            energy: { cost: null, state: 'INCOMPLETO' },
            extra: 0,
            extraComplete: false,
          },
        ],
        purchase: [{ id: 'purchase', supplier: 'Loja de teste', documentKey: 'NF-1' }],
        finished: [],
        lot: [],
        production: [],
      },
      insights: {
        plans: [],
        alerts: [],
        costs: [
          {
            productId: 'p',
            name: 'Brownie',
            cost: {
              unit: 203,
              total: 2030,
              state: 'INCOMPLETO',
              recipeId: 'r',
              recipeNumber: 2,
              missing: ['energia/gás'],
              components: [
                {
                  ingredientId: 'i',
                  amount: 100000,
                  cost: 2030,
                  source: 'purchase',
                  date: '2026-11-01',
                },
              ],
            },
          },
        ],
        ranking: [{ revenue: 2700, cost: 1000, contribution: 1700 }],
        finance: { received: 0, spent: 9000, receivable: 2900 },
      },
    },
    view: { productionTab: 'plan', productionScope: 'tomorrow' },
    h,
    cash: (n) =>
      new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n / 100),
    date: (v) => v,
    button: () => '<button type="button">Ação explícita</button>',
    empty: (name, detail = '') => `<div>${h(name)} ${h(detail)}</div>`,
    table: (heads, rows) => `<table>${rows.join('')}</table>`,
    badge: (v) => `<span>${h(v)}</span>`,
    photo: () => '',
    orderRows: () => '',
    recipesContent: () => '',
  };
}
test('indicador navega com link nativo inclusive sem valores, sem botão aninhado', () => {
  const html = metric(
    'Vendas',
    '—',
    'Ainda sem entregas',
    'cart',
    'green',
    '#sales',
    'Ver entregas',
  );
  assert.match(html, /^<a /);
  assert.match(html, /href="#sales"/);
  assert.match(html, /Ver entregas/);
  assert.doesNotMatch(html, /<button|onclick|role="button"/);
});
test('cada indicador inicial aponta para seu contexto específico', () => {
  const html = renderHome(context());
  for (const href of ['#sales', '#result', '#cost?product=p', '#orders?status=active'])
    assert.ok(html.includes(`href="${h(href)}"`), href);
});
test('rota mantém filtros, produto e retorno sem redirecionamento externo', () => {
  const url = routeHref('order', {
      id: 'o',
      returnTo: routeHref('sales', { from: '2026-11-01', to: '2026-11-06' }),
    }),
    r = readRoute(url);
  assert.equal(r.name, 'order');
  assert.equal(r.params.get('id'), 'o');
  assert.equal(returnHref(r.params.get('returnTo')), '#sales?from=2026-11-01&to=2026-11-06');
  for (const bad of [
    'https://evil.test',
    'javascript:alert(1)',
    '#unknown',
    '#sales?returnTo=%23home',
  ])
    assert.equal(returnHref(bad), '#home');
  assert.equal(readRoute('#not-available').name, 'not-found');
});
test('filtro de encomendas abertas exclui entregues/canceladas e usa prazo em Brasília', () => {
  const rows = [
      { ...order, status: 'open' },
      { ...order, id: 'a', status: 'accepted' },
      order,
      { ...order, id: 'cancel', status: 'cancelled' },
    ],
    before = JSON.stringify(rows);
  assert.equal(selectOrders(rows, { status: 'active' }).length, 2);
  assert.equal(
    selectOrders(rows, { status: 'accepted', from: '2026-11-06', to: '2026-11-06' })[0].id,
    'a',
  );
  assert.equal(selectOrders(rows, { status: 'accepted', from: '2026-11-07' }).length, 0);
  assert.equal(JSON.stringify(rows), before);
});
test('detalhes conciliam produtos, descontos, frete e custo sem confundir pagamento com entrega', () => {
  const data = {
      order: [
        order,
        { ...order, id: 'pending', status: 'accepted' },
        { ...order, id: 'cancelled', status: 'cancelled' },
      ],
    },
    d = deliveredDetails(data, { from: '2026-11-06', to: '2026-11-06' });
  assert.equal(d.count, 1);
  assert.equal(d.units, 2);
  assert.equal(d.revenue, 2700);
  assert.equal(d.freight, 200);
  assert.equal(d.cost, 1000);
  assert.equal(d.contribution, 1700);
  assert.equal(d.incomplete, true);
  assert.equal(deliveredDetails(data, { from: '2026-11-07' }).count, 0);
});
test('data inválida é descartada e contexto conhecido permanece consultável', () => {
  assert.deepEqual(periodValues(new URLSearchParams('from=2026-02-31&to=2026-11-06')), {
    from: '',
    to: '2026-11-06',
  });
});
test('consultas de vendas, resultado, custo e encomenda não alteram registros', () => {
  for (const name of ['sales', 'result', 'cost', 'order', 'allocated']) {
    const c = context(name === 'cost' ? 'product=p' : name === 'order' ? 'id=o' : '');
    const before = JSON.stringify(c.state);
    const html = renderDetail(c, name);
    assert.ok(html.includes('<h1>'));
    assert.equal(JSON.stringify(c.state), before, name);
  }
});
test('custo de produto inexistente não abre silenciosamente outro produto', () => {
  const c = context('product=foreign');
  const html = renderDetail(c, 'cost');
  assert.match(html, /Produto não encontrado/);
  assert.doesNotMatch(html, /R\$\s*2,03|Custo de Brownie/);
});
test('composição do custo mostra versão, origem e componentes ausentes', () => {
  const html = renderDetail(context('product=p'), 'cost');
  for (const text of [
    'Receita v2',
    'Loja de teste',
    'NF-1',
    'energia/gás',
    'Não informado',
    '2,03',
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /produções passadas preservam/);
});
test('encomenda detalhada retorna ao filtro que originou a consulta', () => {
  const html = renderDetail(context('id=o&returnTo=%23orders%3Fstatus%3Dactive'), 'order');
  assert.match(html, /href="#orders\?status=active"/);
  assert.match(html, /Pagamento declarado/);
  assert.match(html, /ação específica/);
});
test('indicadores e abas de produção têm destinos preservando o período', () => {
  const c = context();
  const html = renderProduction(c);
  assert.match(html, /href="#allocated\?scope=tomorrow"/);
  assert.ok(html.includes('href="#production?tab=history&scope=tomorrow"'));
  assert.ok(html.includes('href="#production?tab=runs&amp;scope=tomorrow"'));
});
