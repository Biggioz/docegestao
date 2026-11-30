import { icon } from './icons.js';
import { routeHref } from './routes.js';

const pct = (bps) =>
  bps == null
    ? 'A conferir'
    : (bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const link = (c, section) =>
  routeHref('finance', { month: c.month, product: c.productId, section });
const costLink = (c) => routeHref('cost', { product: c.productId, returnTo: link(c, 'simulator') });
export function financeProduct(c) {
  return c.state.data.product.find((p) => p.id === c.productId) || null;
}
export function renderFinanceHeading(month, c) {
  return `<div class="page-title finance-page-title"><h1 class="sr-only">Finanças</h1>${c.formStart('finance-month')}<label class="finance-period"><span>Mês</span><input aria-label="Mês dos resultados" name="month" type="month" value="${c.h(month)}" required min="2000-01" max="2100-12"><button type="submit" aria-label="Consultar mês">${icon('arrow')}</button></label></form></div>`;
}
function progress(revenue, c) {
  if (c.hiddenMoney) return '<span class="finance-progress-note">Valores ocultos</span>';
  if (revenue.target == null)
    return '<span class="finance-progress-note">Defina sua meta para acompanhar</span>';
  if (revenue.target === 0)
    return '<span class="finance-progress-note">Meta definida em zero</span>';
  return `<div class="finance-progress"><meter min="0" max="${revenue.target}" value="${Math.min(revenue.actual, revenue.target)}" aria-label="Faturamento realizado em relação à meta"></meter><span>${pct(revenue.progressBps)}</span></div>`;
}
export function renderFinanceMetrics(d, c) {
  const { h, cash, button } = c,
    f = d.overview;
  const sales = routeHref('sales', { from: d.period.from, to: d.period.to, returnTo: link(c) });
  const pending = routeHref('orders', { status: 'receivable', returnTo: link(c) });
  return `<div class="finance-goal-strip" id="goals"><span class="finance-goal-caption">${icon('trend')} Minha meta do mês</span>${!c.hiddenMoney && d.revenue.target > 0 ? `<meter min="0" max="${d.revenue.target}" value="${Math.min(d.revenue.actual, d.revenue.target)}" aria-label="Progresso da meta mensal de faturamento"></meter>` : ''}<span class="finance-goal-rest">${d.revenue.target === 0 ? 'Meta definida em zero.' : d.revenue.gap == null ? 'Um objetivo, no seu ritmo.' : d.revenue.gap > 0 ? `Faltam <strong>${cash(d.revenue.gap)}</strong> em entregas` : 'Meta de faturamento alcançada nos registros'}</span>${button(d.goal ? 'Ajustar meta' : 'Definir meta', 'financial-goals', d.period.month, 'small ghost')}</div>
  <div class="finance-indicators">
    <a href="${h(sales)}" class="card finance-indicator"><span class="finance-kpi-icon green">${icon('trend')}</span><div><h2>Meta de faturamento</h2><p>Meta: <strong>${cash(d.revenue.target)}</strong></p><p>Atual: <strong>${cash(d.revenue.actual)}</strong></p></div><span class="finance-card-detail">Ver entregas ${icon('arrow')}</span>${progress(d.revenue, c)}</a>
    <a href="${h(link(c, 'result'))}" class="card finance-indicator"><span class="finance-kpi-icon peach">${icon('sparkle')}</span><div><h2>Meta de lucro</h2><p>Meta: <strong>${cash(d.profit.target)}</strong></p><p>Parcial: <strong>${cash(d.profit.partial)}</strong></p></div><span class="finance-card-detail">Ver composição ${icon('arrow')}</span><span class="finance-progress-note">Realizado: ainda não apurado</span></a>
    <a href="${h(link(c, 'balance'))}" class="card finance-indicator"><span class="finance-kpi-icon lavender">${icon('wallet')}</span><div><h2>Movimentação registrada</h2><strong class="finance-kpi-value">${cash(f.cash)}</strong><small>Fluxo registrado no mês</small></div><span class="finance-card-detail">Ver movimentos ${icon('arrow')}</span></a>
    <a href="${h(pending)}" class="card finance-indicator"><span class="finance-kpi-icon pink">${icon('calendar')}</span><div><h2>Falta receber</h2><strong class="finance-kpi-value">${cash(f.receivable)}</strong><small>Posição atual · todos os períodos</small></div><span class="finance-card-detail">Ver pedidos ${icon('arrow')}</span></a>
  </div>`;
}
export function renderFinanceAdvice(d, c) {
  const p = financeProduct(c),
    costs = c.state.insights.costs?.find((x) => x.productId === p?.id)?.cost;
  const incomplete = costs?.missing?.length;
  const title = incomplete ? 'Conheça o custo antes de decidir seu preço.' : d.nextAction.title;
  const reason = incomplete
    ? `O custo de ${p.name} está parcial. Confira os componentes que faltam para comparar preços com segurança.`
    : d.nextAction.reason;
  return `<section class="finance-advice" aria-label="Recomendação financeira"><div class="finance-advice-copy"><span>${icon('sparkle')} Recomendação do DoceGestão</span><h2>${c.h(title)}</h2><p>${c.h(reason)}</p></div><div class="finance-advice-actions">${d.nextAction.action === 'goals' && !incomplete ? c.button('Definir minha meta', 'financial-goals', d.period.month, 'finance-advice-button') : `<a class="button finance-advice-button" href="${c.h(link(c, 'simulator'))}">${icon('trend')} Analisar preço</a>`}<div><button type="button" data-action="finance-explain" class="finance-advice-text">Por quê?</button>${p ? `<a href="${c.h(costLink(c))}">Ver composição</a>` : ''}</div></div>${p?.photoId ? `<img data-finance-product-photo class="finance-advice-photo" src="/api/assets/${c.h(p.photoId)}" alt="Foto cadastrada de ${c.h(p.name)}">` : ''}</section>`;
}
export function renderCostOverview(d, c) {
  const x = d.costs || {};
  return `<section class="card finance-cost-overview" aria-label="Seus custos"><div class="finance-panel-heading"><h2>Meus gastos do negócio</h2>${c.button('Adicionar gasto', 'financial-cost-new', 'other', 'small ghost')}</div><a class="simple-expense" href="${c.h(link(c, 'costs'))}"><span>Contas do negócio · fixas</span><strong>${x.fixedKnown ? c.cash(x.fixed) : 'A informar'}</strong></a><a class="simple-expense" href="${c.h(link(c, 'costs'))}"><span>Custos de produção · variáveis</span><strong>${x.variableKnown ? c.cash(x.variable) : 'A informar'}</strong></a><p class="finance-small-note">Premissas mensais atuais, não pagamentos. ${x.pendingCount ? x.pendingCount + ' gasto(s) para conferir.' : ''} <a href="${c.h(link(c, 'costs'))}">Editar e consultar registros</a></p></section>`;
}
export function renderLiveSummary(s, c) {
  const { cash, h } = c,
    p = financeProduct(c),
    selected = s?.scenarios.find((x) => x.label === 'Preço escolhido'),
    suggestion = s?.recommendation,
    target =
      suggestion &&
      s.scenarios.find((x) => x.price === suggestion.price && x.label !== 'Preço escolhido');
  const current = s?.inputs.price ?? p?.price,
    max = Math.max(1, current || 0, suggestion?.price || 0);
  const bar = (value, label, tone) =>
    '<svg viewBox="0 0 42 70" role="img" aria-label="' +
    label +
    '" class="finance-price-column ' +
    tone +
    '"><rect x="3" y="' +
    (70 - Math.round(((value || 0) / max) * 68)) +
    '" width="36" height="' +
    Math.round(((value || 0) / max) * 68) +
    '" rx="5"/></svg>';
  return `<div class="finance-price-figures"><div class="finance-price-pair"><div><span>Preço atual${s?.inputs.price !== p?.price && s?.inputs.price != null ? ' testado' : ''}</span><strong>${cash(current)}</strong></div><div class="finance-price-suggested"><span>${suggestion ? 'Preço sugerido' : 'Preço a conferir'}</span><strong>${suggestion ? cash(suggestion.price) : '—'}</strong></div></div><div class="finance-price-bottom"><div class="finance-price-bars">${c.hiddenMoney ? '<small>Valores ocultos</small>' : `<a href="${h(link(c, 'simulator'))}"><strong>${cash(current)}</strong>${bar(current, 'Preço atual testado', 'current')}<span>Atual</span></a><a href="${h(link(c, 'simulator'))}"><strong>${suggestion ? cash(suggestion.price) : '—'}</strong>${bar(suggestion?.price, 'Preço sugerido somente com dados conferidos', 'suggested')}<span>Sugerido</span></a>`}</div><div class="finance-unit-result"><span>Resultado simulado<br>após meu trabalho</span><strong>${target ? cash(target.unitEconomicProfit) : 'A conferir'}</strong><small>${suggestion ? 'Conforme premissas' : 'Complete os dados'}</small></div></div><p class="finance-preview-note">${s ? (suggestion ? 'Simulação. O catálogo não foi alterado.' : `Falta conferir: ${h(s.missing.slice(0, 3).join(', '))}${s.missing.length > 3 ? ' e outras premissas' : ''}.`) : 'Escolha o produto e informe suas premissas. Atualizamos o cálculo enquanto você preenche.'}</p>${selected && selected.economicProfit < 0 ? '<p class="finance-preview-warning">O preço testado não cobre as premissas informadas.</p>' : ''}</div>`;
}
export function renderUnitCost(s, c) {
  const known = s
    ? s.knownUnitCost
    : c.state.insights?.costs?.find((x) => x.productId === c.productId)?.cost?.unit;
  return c.productId
    ? `<a class="finance-unit-cost" href="${c.h(costLink(c))}"><span>Custo base por unidade</span><strong>${c.cash(known)}</strong></a>`
    : '<span class="finance-unit-cost">Escolha um produto ou informe uma receita avulsa.</span>';
}
export function renderWeightChart(s, c) {
  const p = financeProduct(c),
    ref = c.state.insights.costs?.find((x) => x.productId === p?.id)?.cost;
  const selected = c.simpleFinance
    ? s?.selected
    : s?.scenarios.find((x) => x.label === 'Preço escolhido');
  const rows = s
    ? [
        ...s.breakdown,
        ...(selected
          ? [{ label: 'Taxas no preço testado', value: selected.fees, source: 'fees' }]
          : []),
      ]
    : ref
      ? [
          ...ref.components.map((x) => ({ label: x.name, value: x.cost, source: 'stock' })),
          {
            label: 'Energia',
            value:
              ref.state === 'INCOMPLETO' && ref.missing.includes('energia/gás')
                ? null
                : c.state.data.recipe.find((r) => r.id === ref.recipeId)?.energy.cost,
            source: 'cost',
          },
        ]
      : [];
  const positive = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value),
    max = Math.max(1, ...positive.map((r) => r.value));
  return `<div class="finance-weight-rows">${
    positive.length
      ? positive
          .slice(0, 6)
          .map((r) => {
            const body = `<span>${c.h(r.label)}</span>${!c.hiddenMoney ? `<meter min="0" max="${max}" value="${r.value}" aria-label="${c.h(r.label)} entre os componentes conhecidos"></meter>` : '<span>••••</span>'}<strong>${c.cash(r.value)}</strong>`;
            if (c.simpleFinance) {
              if (r.source === 'work')
                return `<button type="button" data-action="recipe-work" data-id="${c.h(c.productId)}" class="finance-weight-row">${body}</button>`;
              if (r.source === 'stock' && r.ingredientId)
                return `<button type="button" data-action="ingredient-source" data-id="${c.h(r.ingredientId)}" class="finance-weight-row">${body}</button>`;
              return `<a href="${c.h(r.source === 'fees' ? routeHref('settings', { section: 'finance-settings', returnTo: link(c, 'simulator') }) : costLink(c))}" class="finance-weight-row">${body}</a>`;
            }
            const input =
              r.source === 'fees'
                ? 'feesPercent'
                : r.source === 'work'
                  ? 'hourlyTarget'
                  : r.source === 'plan' && !s?.plan
                    ? 'monthlyFixed'
                    : !p
                      ? 'batchCost'
                      : null;
            return input
              ? `<button type="button" data-action="financial-edit-input" data-id="${input}" class="finance-weight-row">${body}</button>`
              : `<a href="${c.h(r.source === 'plan' ? link(c, 'costs') : costLink(c))}" class="finance-weight-row">${body}</a>`;
          })
          .join('')
      : '<p class="finance-empty">Cadastre uma receita ou informe os custos no simulador para ver a composição.</p>'
  }</div><p class="finance-small-note">Valores conhecidos por receita${selected ? (c.simpleFinance ? ', com taxas no preço do cenário' : ', com taxas no preço testado') : ', antes das taxas sobre venda'}.${s?.intent === 'cost' ? ' Barras mostram a composição cadastrada, antes da redução hipotética.' : ''}${rows.some((r) => r.value == null) ? ' Há componentes ainda não informados.' : ''} ${ref?.state === 'INCOMPLETO' || s?.state === 'INCOMPLETO' ? 'Custo ou premissas parciais.' : ''}</p>`;
}
export function renderGoalPath(s, d, c) {
  if (s?.goalPath?.month !== d.period.month) s = null;
  const receivables = (c.state.data.order || []).filter(
    (o) => o.status !== 'cancelled' && o.total > o.paid,
  ).length;
  const row = (text, href) =>
    `<a class="finance-path-row" href="${c.h(href)}">${icon('arrow')}<span>${text}</span></a>`;
  return `${d.revenue.target === 0 ? row('Meta de faturamento definida em zero. Ajuste quando quiser acompanhar outro objetivo.', link(c, 'goals')) : s?.goalPath ? row(s.goalPath.units ? `Se somente este produto cobrir o restante, seriam <strong>${c.h(s.goalPath.units)} unidades a ${c.cash(s.goalPath.price)}</strong>. É um cenário, sem previsão de vendas.` : 'A meta de faturamento já está alcançada nas entregas registradas.', link(c, 'simulator')) : row(d.revenue.gap == null ? 'Defina sua meta para acompanhar o que falta.' : d.revenue.gap > 0 ? `Faltam <strong>${c.cash(d.revenue.gap)}</strong> em produtos entregues neste mês.` : 'Meta de faturamento alcançada nos registros.', link(c, 'goals'))}${row('Compare preço, custos e tempo antes de decidir. O lucro realizado ainda precisa de apuração.', link(c, 'simulator'))}${row(receivables ? `<strong>${receivables} pedido(s)</strong> têm valor a receber. Pagamento e entrega são registros separados.` : 'Nenhum valor a receber nos pedidos registrados.', routeHref('orders', { status: 'receivable', returnTo: link(c) }))}`;
}
export function renderFinanceVisual(d, c, pricingMarkup) {
  const f = d.overview,
    result = link(c, 'result');
  return `<div class="finance-dashboard">${renderFinanceMetrics(d, c)}${renderFinanceAdvice(d, c)}<div class="finance-main-grid">${pricingMarkup}<section class="card finance-weights"><div class="finance-panel-heading"><h2>Composição do custo</h2></div><div data-finance-weights>${renderWeightChart(null, c)}</div></section></div><div class="finance-analysis-grid">${renderCostOverview(d, c)}<section class="card finance-goal-path"><div class="finance-panel-heading"><h2>${icon('trend')} Como chegar na meta</h2></div><div data-finance-goal-path>${renderGoalPath(null, d, c)}</div></section></div><div class="card finance-quick-summary"><a href="${c.h(routeHref('sales', { from: d.period.from, to: d.period.to, returnTo: link(c) }))}">${icon('cart')}<span>Quanto vendi<strong>${c.cash(f.productRevenue)}</strong></span></a><a href="${c.h(result)}">${icon('box')}<span>Custo conhecido das entregas<strong>${c.cash(f.deliveredCost)}</strong><small>Custo histórico conhecido</small></span></a><a href="${c.h(result)}">${icon('wallet')}<span>Quanto sobrou<strong>${c.cash(f.partialResult)}</strong><small>Resultado parcial</small></span></a><a href="${c.h(link(c, 'simulator'))}">${icon('sparkle')}<span>Meu trabalho está sendo remunerado?<strong class="finance-pay-check">Ainda a conferir</strong></span></a></div></div>`;
}
