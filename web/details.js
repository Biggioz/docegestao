import { icon } from './icons.js';
import { routeHref, returnHref, periodValues } from './routes.js';
import { deliveredDetails, selectOrders } from './detail-model.js';
import { productionView } from './ui-model.js';
const fmt = (n) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(n);
export function renderDetail(c, kind) {
  switch (kind) {
    case 'sales':
      return sales(c);
    case 'result':
      return result(c);
    case 'cost':
      return cost(c);
    case 'order':
      return order(c);
    case 'allocated':
      return allocated(c);
    default:
      return c.empty('Página não encontrada');
  }
}
function link(c, label, href, cls = 'text-link') {
  return `<a class="${cls}" href="${c.h(href)}">${label}</a>`;
}
function frame(c, title, subtitle, body, fallback = '#home') {
  const back = returnHref(c.params.get('returnTo'), fallback);
  return `<nav class="detail-breadcrumb" aria-label="Caminho da página">${link(c, 'Início', '#home')}<span aria-hidden="true">/</span><span aria-current="page">${c.h(title)}</span></nav><div class="page-title"><div><h1>${c.h(title)}</h1><p>${subtitle}</p></div>${link(c, '← Voltar', back, 'button secondary detail-back')}</div>${body}`;
}
function periodForm(c, name) {
  const p = periodValues(c.params);
  return `<form data-form="detail-period" data-destination="${name}" class="detail-filter"><label>De<input type="date" name="from" value="${p.from}"></label><label>Até<input type="date" name="to" value="${p.to}"></label><button class="secondary" type="submit">Aplicar período</button>${link(c, 'Todos os registros', routeHref(name), 'text-link')}<div class="form-error" role="alert"></div></form>`;
}
function periodCaption(period) {
  return !period.from && !period.to
    ? 'Todos os registros'
    : `${period.from ? period.from.split('-').reverse().join('/') : 'Início do histórico'} a ${period.to ? period.to.split('-').reverse().join('/') : 'data mais recente'}`;
}
function total(label, value, hint = '') {
  return `<div class="detail-total"><span>${label}</span><strong>${value}</strong><small>${hint}</small></div>`;
}
function orderLink(c, o, back) {
  return link(
    c,
    c.h(c.state.data.customer.find((x) => x.id === o.customerId)?.name || 'Cliente'),
    routeHref('order', { id: o.id, returnTo: back }),
    'record-link',
  );
}
function sales(c) {
  const { state, cash, h, table, empty } = c,
    p = periodValues(c.params),
    d = deliveredDetails(state.data, p),
    back = routeHref('sales', p);
  const rows = d.rows.map(
    (r) =>
      `<tr><td>${orderLink(c, r.order, back)}<p>${h(r.order.items.map((i) => `${i.quantity} × ${i.name}`).join(', '))}</p></td><td>${c.date(r.order.deliveredAt)}</td><td>${cash(r.products)}</td><td>${cash(r.freight)}</td><td>${r.order.paid === r.order.total ? c.badge('Recebido') : c.badge('Saldo ' + cash(r.order.total - r.order.paid), true)}</td><td>${link(c, 'Ver encomenda ' + icon('arrow'), routeHref('order', { id: r.order.id, returnTo: back }), 'button small')}</td></tr>`,
  );
  return frame(
    c,
    'Vendas entregues',
    'O número do painel, aberto em entregas e valores que você consegue conferir.',
    `<section class="card">${periodForm(c, 'sales')}<p class="scope-caption">${periodCaption(p)} · data da entrega em Brasília</p><div class="detail-totals">${total('Produtos vendidos', d.count ? cash(d.revenue) : '—', 'Após descontos; frete separado')}${total('Encomendas entregues', d.count || '—', d.count ? `${d.units} unidade(s) de produtos` : 'Sem entregas no período')}${total('Frete dos pedidos', d.count ? cash(d.freight) : '—', 'Fora do indicador de produtos')}</div>${rows.length ? table(['Cliente e produtos', 'Entregue em', 'Produtos', 'Frete', 'Pagamento', ''], rows) : empty('Ainda não há entregas neste período', 'Encomendas registradas ou aceitas não contam como entregues. Pagamento é um evento separado.')}<div class="actions">${link(c, 'Ver encomendas em aberto', routeHref('orders', { status: 'active', returnTo: back }), 'button secondary')}${d.count ? link(c, 'Entender o resultado destas entregas', routeHref('result', p), 'button secondary') : ''}</div><details class="cost-detail"><summary>O que este valor considera?</summary><p>Somamos os produtos das encomendas efetivamente entregues, após os descontos. Frete, pedidos cancelados e entregas fora do período ficam fora do indicador. O saldo do cliente não altera o fato da entrega.</p></details></section>`,
  );
}
function result(c) {
  const { state, cash, table, empty } = c,
    p = periodValues(c.params),
    d = deliveredDetails(state.data, p),
    back = routeHref('result', p);
  return frame(
    c,
    'Entenda o resultado parcial',
    'Receita das entregas e custos históricos conhecidos. Caixa e despesas continuam separados.',
    `<section class="card">${periodForm(c, 'result')}<p class="scope-caption">${periodCaption(p)} · mesma base das vendas entregues</p><div class="result-equation">${total('Vendas de produtos', d.count ? cash(d.revenue) : '—', 'Descontos já considerados')}<span aria-hidden="true">−</span>${total('Custos conhecidos', d.count ? cash(d.cost) : '—', 'Custo registrado na produção')}<span aria-hidden="true">=</span>${total('Resultado parcial', d.count ? cash(d.contribution) : '—', 'Antes das despesas do período')}</div>${
      d.count
        ? `<div class="notice ${d.incomplete ? '' : 'success'}">${d.incomplete ? 'Há componentes de custo incompletos nos lotes entregues. O valor é parcial e pode diminuir ao considerar custos ausentes.' : 'Os componentes registrados foram considerados. Despesas do período, tributos e outras obrigações exigem conferência própria.'} Este valor não é lucro líquido.</div>${table(
            ['Entrega', 'Venda de produtos', 'Custo conhecido', 'Diferença parcial'],
            d.rows.map(
              (r) =>
                `<tr><td>${orderLink(c, r.order, back)}<p>${c.date(r.order.deliveredAt)}</p></td><td>${cash(r.products)}</td><td>${cash(r.knownCost)} ${r.incomplete ? c.badge('Custo parcial', true) : ''}</td><td>${cash(r.products - r.knownCost)}</td></tr>`,
            ),
          )}`
        : empty(
            'Faltam entregas para compor este resultado',
            'Registre os fatos da operação. Um pagamento antecipado entra no caixa, mas não cria uma entrega.',
          )
    }<div class="detail-grid"><div class="explanation-box"><h2>${icon('receipt')} De onde vem o custo?</h2><p>Dos lotes de produtos usados na entrega. Alterar uma receita ou registrar uma compra mais recente não reescreve o custo histórico.</p>${link(c, 'Consultar custos das receitas', routeHref('cost', { returnTo: back }))}</div><div class="explanation-box"><h2>${icon('wallet')} E o dinheiro recebido?</h2><p>Receber do cliente e pagar uma compra são movimentos de caixa. Não subtraímos novamente a compra que já compõe o custo dos produtos entregues.</p>${link(c, 'Ver recebimentos e despesas', '#finance')}</div></div>${link(c, 'Conferir as vendas deste período', routeHref('sales', p), 'button secondary')}</section>`,
  );
}
// Display only: use the existing engine's known cents and reconcile before showing shares.
export function rankedKnownCostRows(rows, total) {
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  if (rows.some((r) => r.cost != null && (!Number.isSafeInteger(r.cost) || r.cost < 0))) return null;
  const known = rows.filter((r) => r.cost != null);
  if (known.reduce((sum, r) => sum + BigInt(r.cost), 0n) !== BigInt(total)) return null;
  return [...known.sort((a, b) => b.cost - a.cost), ...rows.filter((r) => r.cost == null)].map((r) => ({
    ...r,
    shareTenths: r.cost == null ? null : Number((BigInt(r.cost) * 1000n + BigInt(total) / 2n) / BigInt(total)),
  }));
}

function renderKnownCostRanking(c, recipe, value, estimate) {
  // A composed product or ambiguous line mapping must not manufacture a breakdown.
  const lines = recipe.lines, components = value.components;
  if (!Array.isArray(lines) || !Array.isArray(components) ||
      new Set(lines.map((x) => x.ingredientId)).size !== lines.length ||
      new Set(components.map((x) => x.ingredientId)).size !== components.length ||
      components.some((x) => !lines.some((l) => l.ingredientId === x.ingredientId))) return '';
  const rows = lines.map((line) => ({
    label: c.state.data.ingredient.find((i) => i.id === line.ingredientId)?.name || 'Ingrediente',
    cost: components.find((x) => x.ingredientId === line.ingredientId)?.cost ?? null,
    ingredientId: line.ingredientId,
  }));
  rows.push({ label: 'Gás / eletricidade', cost: recipe.energy?.cost ?? null });
  rows.push({ label: 'Outros custos', cost: recipe.extra ?? null });
  if (estimate) rows.push({ label: 'Trabalho adicional', cost: estimate.work ?? null });
  const total = estimate?.total ?? value.total;
  const ranked = rankedKnownCostRows(rows, total);
  if (!ranked) return '';
  const hidden = c.state.me.preferences?.hideMoney;
  const partial = (estimate?.missing ?? value.missing ?? []).length > 0 || ranked.some((r) => r.cost == null);
  return `<section class="explanation-box"><h2>O que mais pesa no custo</h2><p class="small-note">${c.cash(total)} por receita · ${partial ? 'custo conhecido, parcial' : 'custo conhecido'} · ${estimate ? 'com trabalho adicional conhecido' : 'antes do trabalho adicional'}. Sem rateio de despesas fixas ou taxas de venda.</p><div class="finance-weight-rows">${ranked.map((r) => `<div class="finance-weight-row"><span>${c.h(r.label)}</span>${hidden || r.cost == null ? '<span>—</span>' : `<meter min="0" max="1000" value="${r.shareTenths}" aria-label="${c.h(r.label)}: participação no custo conhecido"></meter>`}<strong>${r.cost == null ? 'A conferir' : c.cash(r.cost) + (hidden ? '' : ' · ' + (r.shareTenths / 10).toLocaleString('pt-BR') + '%')}</strong></div>`).join('')}</div><p class="small-note">Percentuais sobre o custo conhecido da receita, arredondados para exibição.</p></section>`;
}

function cost(c) {
  const { state, h, cash, table, empty, button } = c,
    selected = c.params.get('product'),
    products = state.data.product,
    back = returnHref(c.params.get('returnTo'), '#home');
  const p = selected ? products.find((x) => x.id === selected) : null;
  if (selected && !p)
    return frame(
      c,
      'Produto não encontrado',
      'Esse produto não está disponível na empresa ativa.',
      `<section class="card">${empty('Não foi possível consultar esse custo', 'Escolha um produto da empresa atual.')}${link(c, 'Ver os produtos disponíveis', routeHref('cost', { returnTo: back }), 'button secondary')}</section>`,
    );
  const options = `<form data-form="cost-select" class="detail-filter"><label>Qual produto você quer entender?<select name="product" required><option value="">Escolha um produto</option>${products.map((x) => `<option value="${h(x.id)}" ${x.id === selected ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></label><input type="hidden" name="returnTo" value="${h(back)}"><button class="secondary" type="submit">Consultar composição</button></form>`;
  if (!p)
    return frame(
      c,
      'Custo por doce',
      'Escolha um produto para ver ingredientes, rendimento, energia e o que falta conferir.',
      `<section class="card">${products.length ? options : empty('Seu custo começa pelo produto', 'Cadastre seu doce e monte a receita para calcular com os preços das compras.')}<div class="cost-selector-grid">${products
        .map((p) => {
          const value = state.insights.costs.find((x) => x.productId === p.id)?.preparation;
          return link(
            c,
            `<strong>${h(p.name)}</strong><span>${value ? cash(value.unit) + ' / un.' : 'Receita pendente'}</span><small>${value?.state === 'partial' ? 'Custo parcial' : value ? 'Referência da receita' : 'Faltam ingredientes e rendimento'}</small>${icon('arrow')}`,
            routeHref('cost', { product: p.id, returnTo: back }),
            'cost-choice',
          );
        })
        .join(
          '',
        )}</div>${!products.length ? button('Cadastrar meu produto', 'product', '', 'primary') : ''}</section>`,
    );
  const entry = state.insights.costs.find((x) => x.productId === p.id),
    value = entry?.cost,
    recipe = value ? state.data.recipe.find((r) => r.id === value.recipeId) : null;
  if (!value || !recipe)
    return frame(
      c,
      'Custo de ' + p.name,
      'Veja o que falta para chegar a um custo verificável.',
      `<section class="card">${options}${empty('Este produto ainda não tem receita calculada', 'Precisamos dos ingredientes usados e do rendimento. Sem isso, não estimamos um número.')}${['owner', 'manager', 'operator'].includes(state.me.role) ? button('Montar receita deste produto', 'recipe', p.id, 'primary') : ''}${link(c, 'Conferir ingredientes e compras', '#stock', 'button secondary')}</section>`,
    );
  const estimate = state.insights.costs.find((x) => x.productId === p.id)?.preparation;
  const missing = estimate?.missing ?? value.missing;
  const ingredients = [...recipe.lines].sort((a, b) => {
    const ca = value.components.find((x) => x.ingredientId === a.ingredientId)?.cost;
    const cb = value.components.find((x) => x.ingredientId === b.ingredientId)?.cost;
    return ca == null ? (cb == null ? 0 : 1) : cb == null ? -1 : cb - ca;
  }).map((line) => {
    const i = state.data.ingredient.find((i) => i.id === line.ingredientId),
      component = value.components.find((x) => x.ingredientId === line.ingredientId),
      purchase = component && state.data.purchase.find((p) => p.id === component.source);
    return `<tr><td><strong>${h(i?.name || 'Ingrediente')}</strong></td><td>${fmt(line.amount / 1000)} ${h(i?.unit || '')}</td><td>${component ? cash(component.cost) : c.badge('Sem preço', true)}</td><td>${component ? `${h(purchase?.supplier || (component.sourceKind === 'stock-average' ? 'Média ponderada do saldo apto · custo residual dos lotes' : component.sourceKind === 'manual' ? 'Preço manual confirmado · não é compra' : 'Compra registrada'))}<p>${h(component.date.split('-').reverse().join('/'))} · ${h(purchase?.documentKey || '')}</p>` : 'Informe um preço de referência na receita ou confira uma compra equivalente.'}</td></tr>`;
  });
  return frame(
    c,
    'Custo de ' + p.name,
    'Composição da receita atual; produções passadas preservam seus próprios custos.',
    `<section class="card">${options}<div class="origin-note">${icon('book')} Receita v${recipe.number} · rendimento informado: ${recipe.yield} unidades</div><div class="detail-totals">${total('Custo por unidade', cash(estimate?.unit ?? value.unit), estimate?.state === 'partial' ? 'Custo parcial' : 'Inclui trabalho adicional conhecido')}${total('Custo por receita', cash(estimate?.total ?? value.total), `Dividido por ${recipe.yield} unidades`)}${total('Preço no catálogo', cash(p.price), 'O preço não é alterado nesta consulta')}</div>${missing.length ? `<div class="notice"><strong>O que falta conferir:</strong> ${h(missing.join(', '))}. Você pode completar os dados sem alterar o estoque.</div>` : ''}<p class="muted">Base de materiais e preparo: ${cash(value.total)}. Trabalho adicional: ${cash(estimate?.work)}. Sua referência de trabalho é reutilizada da empresa; não é pagamento realizado.</p>${renderKnownCostRanking(c, recipe, value, estimate)}<h2 class="detail-section-heading">Ingredientes e embalagens</h2>${table(['Item', 'Usado por receita', 'Custo conhecido', 'Origem do preço'], ingredients)}<div class="detail-grid"><section class="explanation-box"><h2>${icon('chef')} Energia e outros custos</h2><dl class="detail-list"><div><dt>Gás / eletricidade</dt><dd>${recipe.energy.cost === null ? 'Não informado' : cash(recipe.energy.cost)} ${c.badge(recipe.energy.state, recipe.energy.state === 'INCOMPLETO')}</dd></div><div><dt>Outros custos por receita</dt><dd>${cash(recipe.extra)} ${recipe.extraComplete ? '' : c.badge('A conferir', true)}</dd></div></dl></section><section class="explanation-box"><h2>${icon('receipt')} Como chegamos ao valor</h2><p>Ingredientes conhecidos + energia informada + outros custos registrados = ${cash(value.total)} por receita.</p><p>${cash(value.total)} ÷ ${recipe.yield} unidades = <strong>${cash(value.unit)} por unidade somente de materiais e preparo</strong>, antes do trabalho adicional.</p><p>Com o trabalho adicional conhecido, a referência é <strong>${cash(estimate?.total ?? value.total)} por receita · ${cash(estimate?.unit ?? value.unit)} por unidade</strong>.</p><p class="small-note">Preços vêm de referências manuais confirmadas ou compras equivalentes; confira a origem de cada item. Não são cotações atuais nem garantia de custo completo.</p></section></div><div class="actions">${['owner', 'manager', 'operator'].includes(state.me.role) ? button(missing.length ? 'Completar dados da receita' : 'Revisar receita', 'recipe', p.id, 'primary') : ''}${link(c, 'Conferir compras e ingredientes', '#stock', 'button secondary')}${p.price == null ? button('Definir preço de venda', 'product', p.id, 'secondary') : link(c, 'Simular preço', routeHref('finance', { product: p.id, section: 'simulator', returnTo: routeHref('cost', { product: p.id }) }), 'button secondary')} ${button('Revisar ingredientes e referências', 'guided-recipe', p.id, 'secondary')}</div></section>`,
  );
}
function order(c) {
  const { state, h, cash, empty, button } = c,
    id = c.params.get('id'),
    o = state.data.order.find((o) => o.id === id),
    back = returnHref(c.params.get('returnTo'), '#orders');
  if (!o)
    return frame(
      c,
      'Encomenda não encontrada',
      'O registro não está disponível na empresa ativa.',
      `<section class="card">${empty('Não foi possível abrir esta encomenda', 'Volte à lista da empresa atual.')}${link(c, 'Ver encomendas', '#orders', 'button secondary')}</section>`,
      '#orders',
    );
  const customer = state.data.customer.find((x) => x.id === o.customerId),
    statuses = {
      open: 'Registrada',
      accepted: 'Aceita para atendimento',
      delivered: 'Entregue',
      cancelled: 'Cancelada',
    };
  return frame(
    c,
    'Encomenda de ' + (customer?.name || 'cliente'),
    'Itens, valores e eventos do mesmo pedido, sem alterar nada ao consultar.',
    `<section class="card"><div class="section-head"><h2>${c.date(o.dueAt)} · ${o.mode === 'delivery' ? 'Entrega' : 'Retirada'}</h2>${c.badge(statuses[o.status], o.status === 'open')}</div><div class="detail-totals">${total('Total combinado', cash(o.total), 'Produtos − desconto + frete')}${total('Já recebido', cash(o.paid), 'Pagamento declarado')}${total('Saldo do cliente', cash(o.total - o.paid), 'Entrega e pagamento são separados')}</div>${c.table(
      ['Produto', 'Quantidade', 'Preço da unidade', 'Total de produtos'],
      o.items.map(
        (i) =>
          `<tr><td>${h(i.name)}</td><td>${i.quantity}</td><td>${cash(i.price)}</td><td>${cash(i.quantity * i.price)}</td></tr>`,
      ),
    )}<dl class="detail-list"><div><dt>Desconto</dt><dd>${cash(o.discount)}</dd></div><div><dt>Frete</dt><dd>${cash(o.freight)}</dd></div>${o.address ? `<div><dt>Endereço combinado</dt><dd>${h(o.address)}</dd></div>` : ''}${o.notes ? `<div><dt>Observações</dt><dd>${h(o.notes)}</dd></div>` : ''}</dl><div class="order-event-list"><p>${icon(o.summaryConfirmedAt ? 'check' : 'clock')} ${o.summaryConfirmedAt ? 'Resumo confirmado em ' + c.date(o.summaryConfirmedAt) : 'Resumo ainda sem confirmação registrada'}</p><p>${icon(o.deliveredAt ? 'check' : 'clock')} ${o.deliveredAt ? 'Entrega registrada em ' + c.date(o.deliveredAt) : 'Entrega ainda não registrada'}</p></div><div class="actions">${button('Abrir ações desta encomenda', 'order-detail', o.id, 'primary')}<a class="button secondary" href="/api/orders/${h(o.id)}/calendar.ics" download>Adicionar à agenda do celular</a>${link(c, 'Voltar à lista de origem', back, 'button secondary')}</div><p class="review-caption">Alterar valores, registrar pagamento ou confirmar entrega exige uma ação específica e sua revisão.</p></section>`,
    '#orders',
  );
}
function allocated(c) {
  const { state, h, table, empty } = c,
    scope = ['today', 'tomorrow', 'all'].includes(c.params.get('scope'))
      ? c.params.get('scope')
      : 'tomorrow',
    v = productionView(state.data, state.insights, scope),
    back = routeHref('production', { scope });
  const rows = v.plans.filter((p) => p.fromStock > 0);
  return frame(
    c,
    'Produtos prontos alocados ao plano',
    'Entenda quais encomendas já podem usar o acabado apto registrado.',
    `<section class="card"><div class="detail-totals">${total('Unidades alocadas', v.plans.length ? fmt(v.fromStock) + ' un.' : '—', 'Alocação de cálculo; não é reserva física')}${total('Produtos prontos aptos', fmt(v.finished) + ' un.', 'Total de lotes aptos na data selecionada')}</div>${
      rows.length
        ? table(
            ['Produto', 'Alocado', 'Encomenda'],
            rows.map(
              (p) =>
                `<tr><td>${h(p.product)}</td><td>${fmt(p.fromStock)} un.</td><td>${orderLink(
                  c,
                  state.data.order.find((o) => o.id === p.orderId),
                  routeHref('allocated', { scope }),
                )}</td></tr>`,
            ),
          )
        : empty(
            'Nenhum acabado alocado neste período',
            'Confira pedidos aceitos, lotes prontos e suas validades.',
          )
    }<details class="cost-detail"><summary>Como o plano distribui os produtos?</summary><p>Os pedidos aceitos são considerados por prazo. Somente lotes aptos na data de entrega entram na alocação; o mesmo saldo não é contado duas vezes. Consultar este plano não entrega pedido nem movimenta estoque.</p></details>${link(c, 'Voltar ao planejamento', back, 'button secondary')}</section>`,
    back,
  );
}
