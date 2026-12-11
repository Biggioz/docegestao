import { renderSimpleSimulator } from './simple-finance.js';
import { renderFinanceVisual } from './finance-visual.js';
import { routeHref } from './routes.js';

export const costKinds = [
  ['rent', 'Aluguel'],
  ['subscription', 'Assinatura / conta recorrente'],
  ['energy', 'Energia / gás'],
  ['water', 'Água'],
  ['employee', 'Pessoa que trabalha comigo'],
  ['service', 'Serviço / taxa de venda'],
  ['supplies', 'Ingrediente / embalagem'],
  ['equipment', 'Equipamento / investimento'],
  ['owner', 'Retirada para mim'],
  ['other', 'Outro gasto'],
];
// GAST-ADAPT-001: shortcuts to the existing cost register; never create a fact on selection.
export const commonCostSuggestions = [
  { id: 'electricity', kind: 'energy', name: 'Energia elétrica' },
  { id: 'gas', kind: 'energy', name: 'Gás' },
  { id: 'water-bill', kind: 'water', name: 'Água' },
  { id: 'rent-bill', kind: 'rent', name: 'Aluguel' },
  { id: 'internet', kind: 'subscription', name: 'Internet' },
  { id: 'accounting', kind: 'subscription', name: 'Contador' },
  { id: 'employee-pay', kind: 'employee', name: 'Mão de obra' },
  { id: 'cleaning', kind: 'other', name: 'Limpeza' },
  { id: 'transport', kind: 'other', name: 'Transporte' },
  { id: 'maintenance', kind: 'other', name: 'Manutenção' },
];
const normalizeCostName = (name) => String(name ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function suggestedCosts(active) {
  return commonCostSuggestions.filter((suggestion) => !active.some(
    (x) => x.facts?.kind === suggestion.kind && normalizeCostName(x.name) === normalizeCostName(suggestion.name),
  ));
}

// A selection is only an in-memory navigation queue. Each record uses the normal cost form.
export function pendingCostSelection(ids, all) {
  const available = new Set(suggestedCosts(all.filter((x) => x.status === 'active')).map((x) => x.id));
  return [...new Set(ids)].filter((id) => available.has(id));
}
export function renderCostSelection(c) {
  const { state, button, h } = c;
  const items = suggestedCosts((state.data['financial-cost'] || []).filter((x) => x.status === 'active'));
  return `<fieldset class="fields" data-cost-selection><legend>Quais gastos fazem parte do seu negócio?</legend>${items.map((x) => `<label class="check"><input type="checkbox" value="${h(x.id)}"> ${h(x.name)}</label>`).join('') || '<p>Os gastos comuns já estão cadastrados.</p>'}</fieldset><div class="form-actions">${button('Outro gasto', 'financial-cost-new', 'other', 'ghost')}${items.length ? button('Continuar', 'financial-cost-choose', '', 'primary') : ''}</div>`;
}

const labels = {
  fixed: 'Fixo',
  variable: 'Variável',
  mixed: 'Misto',
  inventory: 'Estoque',
  investment: 'Investimento',
  personal: 'Pessoal / retirada',
  unknown: 'A conferir',
};
const moneyValue = (v) => (v == null ? '' : v / 100);

export function renderGoals(d, c) {
  const { h, cash, button, field, formStart } = c;
  const back = routeHref('finance', { month: d.period.month });
  const sales = routeHref('sales', { from: d.period.from, to: d.period.to, returnTo: back });
  const result = routeHref('result', { from: d.period.from, to: d.period.to, returnTo: back });
  return `<section class="finance-goals" id="goals" aria-label="Metas e realizado do mês">
    <div class="section-head"><div><p class="eyebrow">MEU NEGÓCIO NESTE MÊS</p><h2>Para onde quero chegar</h2></div>${button(d.goal ? 'Editar metas' : 'Definir metas', 'financial-goals', d.period.month, 'small')}</div>
    ${formStart('finance-month')}<div class="filters">${field('Mês dos resultados · Brasília', 'month', d.period.month, 'month', 'required min="2000-01" max="2100-12"')}<button type="submit">Consultar</button></div></form>
    <div class="grid two"><a class="card goal-card" href="${h(sales)}"><span>Faturamento de produtos entregues</span><strong>${cash(d.revenue.actual)}</strong><p>Meta: ${cash(d.revenue.target)}</p>${!c.hiddenMoney && d.revenue.target > 0 ? `<meter min="0" max="${d.revenue.target}" value="${Math.min(d.revenue.actual, d.revenue.target)}" aria-label="Faturamento realizado em relação à meta"></meter>` : ''}<small>${d.revenue.gap == null ? 'Escolha sua meta mensal.' : d.revenue.gap > 0 ? `Faltam ${cash(d.revenue.gap)} em entregas.` : 'Meta alcançada nos registros.'} Ver entregas →</small></a>
    <a class="card goal-card" href="${h(result)}"><span>Meta de lucro após pagar meu trabalho</span><strong>${cash(d.profit.target)}</strong><p>Realizado: ainda não apurado</p><small>Resultado parcial conhecido: ${cash(d.profit.partial)}. Faltam ${d.profit.missing.map(h).join(', ')}. Conferir composição →</small></a></div>
    <div class="finance-next"><div><strong>${h(d.nextAction.title)}</strong><p>${h(d.nextAction.reason)}</p><small>${d.overview.completeness.deliveries} entregas no mês · ${d.overview.completeness.incompleteDeliveries} com custo incompleto.</small></div>${d.nextAction.action === 'goals' ? button('Escolher minhas metas', 'financial-goals', d.period.month, 'small') : `<a class="button small" href="${h(routeHref('finance', { month: d.period.month, section: 'simulator' }))}">Simular um produto</a>`}</div>
    <p class="muted small-note">Faturamento desconta descontos e exclui frete. Receber dinheiro e entregar produtos são fatos diferentes. Nenhuma previsão de vendas é presumida.</p>
  </section>`;
}

export function renderGoalForm(d, c) {
  const { field, formStart, formEnd } = c;
  return (
    formStart('financial-goals') +
    `<p>Escolha suas próprias metas para ${d.period.month}. Elas orientam comparações, sem alterar preços ou fatos registrados.</p><div class="form-grid">${field('Faturamento de produtos no mês (R$)', 'revenue', moneyValue(d.goal?.revenue), 'number', 'min="0" max="1000000" step="0.01"')}${field('Lucro desejado após pagar meu trabalho (R$)', 'profit', moneyValue(d.goal?.profit), 'number', 'min="0" max="1000000" step="0.01"')}</div><p class="muted">Em branco significa meta ainda não definida. O lucro realizado continuará parcial enquanto faltarem custos e critérios de apuração.</p>` +
    formEnd('Salvar minhas metas')
  );
}

export function renderCosts(c) {
  const { state, h, cash, button, empty } = c;
  const all = state.data['financial-cost'] || [];
  const row = (x) => {
    const linked = state.data.expense?.some((e) => e.costId === x.id);
    return `<article class="cost-row"><div><strong>${h(x.name)}</strong><p>${x.amount == null ? 'Valor a definir' : cash(x.amount)} ${x.facts.frequency === 'monthly' ? '/ mês previsto' : '· gasto avulso previsto'} · ${labels[x.classification]}</p><small>${x.productId ? h(state.data.product.find((p) => p.id === x.productId)?.name) : 'Sem atribuição a produto'}</small><details><summary>Como consideramos este valor</summary><p>${h(x.reason)}</p><p>Origem: ${h(x.source.evidence || 'Informação manual')}. Revisão ${x.version}. ${x.facts.includedInRecipe === 'yes' ? 'Já incluído na receita: não somar outra vez.' : x.facts.includedInRecipe === 'unknown' ? 'Falta conferir se já aparece na receita.' : 'Informado como adicional à receita.'}</p>${button('Ver histórico', 'financial-cost-history', x.id, 'small ghost')}</details></div><div class="actions">${x.status === 'active' ? `${button('Editar', 'financial-cost-edit', x.id, 'small')}${button('Registrar pagamento', 'financial-cost-pay', x.id, 'small ghost')}${button('Arquivar', 'financial-cost-archive', x.id, 'small ghost')}${!linked ? button('Lixeira', 'financial-cost-trash', x.id, 'small ghost') : '<small>Pagamento vinculado: apenas arquivar.</small>'}` : button('Restaurar', 'financial-cost-restore', x.id, 'small')}</div></article>`;
  };
  const active = all.filter((x) => x.status === 'active');
  return `<section class="card" id="costs"><div class="section-head"><div><h2 tabindex="-1">Meus custos, organizados</h2><p class="muted">Você conta o que gasta. A gente separa e explica.</p></div>${button('+ Incluir custo', 'financial-cost-select', '', 'primary')}</div>
    ${active.map(row).join('') || empty('Quais gastos seu negócio tem?', 'Comece com uma conta ou um custo. Você não precisa saber classificar.')}
    <details class="optional"><summary>Arquivados e lixeira (${all.length - active.length})</summary>${
      all
        .filter((x) => x.status !== 'active')
        .map(row)
        .join('') || '<p>Nenhum custo arquivado ou na lixeira.</p>'
    }<p class="muted">A restauração volta a considerar o custo em novas simulações. O histórico permanece disponível.</p></details>
    <p class="muted small-note">São premissas para planejar preços. Cadastrar, editar ou arquivar não registra pagamento nem muda receitas, produções ou entregas anteriores. Investimentos não são depreciados automaticamente.</p></section>`;
}

export function renderCostForm(x, kind, c) {
  const { state, field, select, formStart, formEnd } = c;
  const f = x?.facts;
  const suggestion = !x && commonCostSuggestions.find((item) => item.id === kind);
  if (suggestion) kind = suggestion.kind;
  return (
    formStart('financial-cost') +
    `<div class="fields">${field('Como você chama esse gasto?', 'name', x?.name || suggestion?.name || '', 'text', 'required maxlength="120"')}${select('O que você paga?', 'kind', costKinds, f?.kind || kind)}${field('Valor da conta / gasto (R$) · pode informar depois', 'amount', moneyValue(x?.amount), 'number', 'min="0" max="1000000" step="0.01"')}${select(
      'Esse gasto chega todo mês?',
      'frequency',
      [
        ['monthly', 'Sim, todo mês'],
        ['once', 'Foi uma vez'],
      ],
      f?.frequency || (kind === 'equipment' ? 'once' : 'monthly'),
    )}${select(
      'O valor aumenta quando você produz ou vende mais?',
      'behavior',
      [
        ['unknown', 'Ainda não sei'],
        ['no', 'Não'],
        ['yes', 'Sim'],
        ['partly', 'Uma parte sim, outra não'],
      ],
      f?.behavior ||
        (['rent', 'subscription'].includes(kind) ? 'no' : kind === 'service' ? 'yes' : 'unknown'),
    )}${select(
      'Você usa isso onde?',
      'scope',
      [
        ['business', 'Só no negócio'],
        ['shared', 'Em casa e no negócio'],
        ['personal', 'Só uso pessoal'],
      ],
      f?.scope || 'business',
    )}
    <div data-shared-cost>${field('Quanto dessa conta pertence ao negócio? (%)', 'businessSharePercent', moneyValue(x?.businessShareBps), 'number', 'min="0" max="100" step="0.01"')}<p class="muted">Use uma medida ou hipótese que você possa explicar. Sem ela, o custo fica parcial.</p></div>
    <div data-mixed-cost>${field('Deste total, quanto é a parte fixa? (R$)', 'fixedPart', moneyValue(x?.fixedPart), 'number', 'min="0" step="0.01"')}<p class="muted">O restante será consumo variável. Valor desconhecido permanece em branco.</p></div>
    <details class="optional" open><summary>Usar no preço sem contar duas vezes</summary>${select(
      'Esse valor já aparece no custo da receita?',
      'includedInRecipe',
      [
        ['unknown', 'Preciso conferir'],
        ['yes', 'Sim, já está incluído'],
        ['no', 'Não, é um gasto adicional'],
      ],
      f?.includedInRecipe || 'unknown',
    )}${select('A qual produto este valor mensal pertence?', 'productId', [['', 'Ainda preciso distribuir'], ...state.data.product.map((p) => [p.id, p.name])], x?.productId || '')}<p class="muted">Atribua somente a parcela deste produto. Para dividir uma conta, cadastre parcelas identificadas que somem o total uma única vez. Ingredientes entram pela receita; equipamentos não viram custo direto.</p></details>
    ${field('De onde veio o valor? · opcional', 'evidence', x?.source.evidence || '', 'text', 'maxlength="300"')}<div class="notice">Salvar organiza uma premissa. O pagamento precisa de confirmação separada, quando acontecer.</div></div>` +
    formEnd(x ? 'Salvar nova revisão do custo' : 'Incluir custo previsto')
  );
}

export function syncCostForm(form) {
  const shared = form.elements.scope.value === 'shared';
  const mixed =
    ['energy', 'water'].includes(form.elements.kind.value) ||
    form.elements.behavior.value === 'partly';
  form.querySelector('[data-shared-cost]').hidden = !shared;
  form.elements.businessSharePercent.disabled = !shared;
  form.querySelector('[data-mixed-cost]').hidden = !mixed;
  form.elements.fixedPart.disabled = !mixed;
}

export function renderFinanceDashboard(d, c) {
  const {
    state,
    h,
    cash,
    button,
    metric,
    date,
    orderViewLink,
    empty,
    renderPricingForm,
    pricingContext,
  } = c;
  const f = d.overview;
  const link = (section) => routeHref('finance', { month: d.period.month, section });
  const receipts = (state.data.payment || []).filter((p) => {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(p.at));
    return day >= d.period.from && day <= d.period.to;
  });
  const expenses = (state.data.expense || []).filter(
    (e) => e.date >= d.period.from && e.date <= d.period.to,
  );
  return (
    renderFinanceVisual(d, c, renderSimpleSimulator(c)) +
    `<details class="card finance-records" id="result"><summary>Composição do resultado e pendências</summary><div class="section-head"><h2 tabindex="-1">O que já sabemos do resultado</h2></div><dl class="finance-result"><div><dt>Faturamento de produtos entregues</dt><dd>${cash(f.productRevenue)}</dd></div><div><dt>Custo histórico das entregas</dt><dd>− ${cash(f.deliveredCost)}</dd></div><div><dt>Contribuição conhecida</dt><dd>${cash(f.contribution)}</dd></div><div><dt>Perdas e despesas operacionais pagas</dt><dd>− ${cash(f.lossCost + f.operatingPaid)}</dd></div><div><dt>Resultado parcial</dt><dd>${cash(f.partialResult)}</dd></div></dl><p class="muted">Não é lucro líquido. ${h(f.label)}</p><h3>Falta conferir para apurar o lucro</h3><ul>${f.missing.map((m) => `<li>${h(m)}</li>`).join('')}</ul></details>
    <details class="card finance-records"><summary>Precificação completa · rateios e cenários avançados</summary>${renderPricingForm(
      { ...pricingContext(c.productId), expanded: false },
    )
      .replace('id="simulator"', 'id="advanced-simulator"')
      .replace(
        '<div id="financial-simulation" aria-live="polite"></div>',
        '',
      )}</details><details class="card finance-records" data-finance-full-analysis><summary>Análise completa de preço, trabalho e cenários</summary><div id="financial-simulation" aria-live="polite"><p class="muted">Preencha a calculadora para consultar fontes, fórmulas e cenários.</p></div></details>
    <details class="finance-cost-registers"><summary>Gerenciar custos, pagamentos e histórico</summary>${renderCosts(c)}</details>
    <details class="card" id="balance"><summary>Meu caixa e os compromissos atuais</summary><h2 tabindex="-1">De onde vem o saldo</h2><p>${cash(f.received)} recebidos − ${cash(f.spent)} pagos = ${cash(f.cash)} no mês, sem saldo inicial ou conciliação bancária.</p><p>Posição atual, em todos os períodos: sinais de pedidos não entregues ${cash(f.advances)}; <a href="#orders?status=receivable">falta receber ${cash(f.receivable)}</a>.</p><p>Frete cobrado nas entregas deste mês: ${cash(f.freightRevenue)}, separado do faturamento de produtos.</p><h3>Saldo documental de compras: ${cash(f.payable)}</h3><p>${h(f.payableNotice)}</p>${f.payables
      .filter((p) => p.balance > 0)
      .map((p) => `<p><a href="#stock">${h(p.supplier)}</a> · ${cash(p.balance)}</p>`)
      .join('')}</details>
    <div class="grid two"><details class="card" id="receipts"><summary>Recebimentos neste mês (${receipts.length})</summary><h2 tabindex="-1">Entradas declaradas</h2>${receipts.map((p) => `<div class="row"><div><strong>${cash(p.amount)}</strong><p>${date(p.at)} · ${h(p.method)}</p></div>${orderViewLink(p.orderId, 'Ver encomenda', 'button small')}</div>`).join('') || empty('Sem recebimentos no mês')}</details><details class="card" id="expenses"><summary>Despesas pagas neste mês (${expenses.length})</summary><h2 tabindex="-1">Saídas declaradas</h2>${expenses.map((e) => `<div class="row"><div><strong>${h(e.description)}</strong><p>${h(e.date)}${e.costSnapshot ? ` · custo revisão ${e.costVersion}` : ''}</p></div><strong>${cash(e.amount)}</strong></div>`).join('') || empty('Sem despesas pagas no mês')}${button('Registrar uma despesa já paga', 'expense', '', 'small')}</details></div>
    <details class="card"><summary>Conferir a consistência dos registros</summary><p>A verificação consulta registros; não altera dados históricos.</p>${button('Conferir registros', 'financial-audit', '', 'small')}</details>`
  );
}
