import { icon } from './icons.js';
import { routeHref } from './routes.js';
const shortDate = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
export function analyticsCSV(report) {
  const cell = (value) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const lines = [
    [
      'Data',
      'Produtos entregues (R$)',
      'Custo conhecido (R$)',
      'Pedidos entregues',
      'Unidades',
      ...(report.finance ? ['Recebido (R$)', 'Despesas pagas (R$)'] : []),
    ],
    ...report.series.map((s) => [
      s.date,
      (s.revenue / 100).toFixed(2),
      (s.cost / 100).toFixed(2),
      s.orders,
      s.units,
      ...(report.finance ? [(s.received / 100).toFixed(2), (s.spent / 100).toFixed(2)] : []),
    ]),
  ];
  return '\uFEFF' + lines.map((row) => row.map(cell).join(';')).join('\r\n');
}
export function renderTrend(c, report, compact = false) {
  const { h, cash } = c,
    series = report.series,
    max = Math.max(...series.map((x) => x.revenue), 1),
    w = 680,
    height = compact ? 130 : 190,
    pad = 18,
    x = (i) =>
      pad + (series.length === 1 ? (w - 2 * pad) / 2 : (i * (w - 2 * pad)) / (series.length - 1)),
    y = (v) => height - pad - ((height - 2 * pad) * v) / max,
    points = series.map((s, i) => `${x(i)},${y(s.revenue)}`).join(' '),
    area = `${pad},${height - pad} ${points} ${w - pad},${height - pad}`;
  return `<figure class="trend-chart ${compact ? 'compact' : ''}"><svg viewBox="0 0 ${w} ${height}" role="img" aria-label="Evolução das vendas entregues entre ${h(shortDate(report.period.from))} e ${h(shortDate(report.period.to))}. Consulte também a tabela de dados."><path class="chart-baseline" d="M${pad} ${height - pad}H${w - pad}"/><polygon class="chart-area" points="${area}"/><polyline class="chart-line" points="${points}"/>${series.map((s, i) => `<circle class="chart-point" cx="${x(i)}" cy="${y(s.revenue)}" r="3"><title>${h(s.date)} · ${h(cash(s.revenue))} · ${s.orders} entrega(s)</title></circle>`).join('')}</svg><figcaption><span>${h(shortDate(report.period.from))}</span><span>Produtos entregues · descontos considerados</span><span>${h(shortDate(report.period.to))}</span></figcaption></figure>`;
}
export function renderAnalytics(c, report) {
  const { h, cash, table, empty, state } = c,
    { summary: s, period: p } = report,
    link = (label, name, params = {}) =>
      `<a class="text-link" href="${h(routeHref(name, params))}">${label} ${icon('arrow')}</a>`,
    total = (label, value, note, href = '', action = 'Ver detalhes') =>
      `<${href ? 'a' : 'div'} class="analytics-kpi ${href ? 'analytics-link' : ''}" ${href ? `href="${h(href)}"` : ''}><span>${label}</span><strong>${value}</strong><small>${note}</small>${href ? `<span class="analytics-open">${action} ${icon('arrow')}</span>` : ''}</${href ? 'a' : 'div'}>`,
    maxProduct = Math.max(...report.products.map((x) => x.revenue), 1),
    allOrders = Object.values(report.funnel).reduce((s, x) => s + x, 0);
  const shifted = (n) =>
    new Date(Date.parse(p.to + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const current = routeHref('analytics', { from: p.from, to: p.to }),
    salesHref = routeHref('sales', { from: p.from, to: p.to, returnTo: current });
  return `<div class="page-title"><div><span class="eyebrow">Seu negócio em perspectiva</span><h1>Painel de análises</h1><p>Veja o que aconteceu, compare períodos e encontre o próximo passo.</p></div><div class="actions"><button data-action="toggle-money" class="secondary" aria-pressed="${Boolean(state.me.preferences?.hideMoney)}">${icon(state.me.preferences?.hideMoney ? 'eye-off' : 'eye')} ${state.me.preferences?.hideMoney ? 'Mostrar valores' : 'Ocultar valores'}</button><button data-action="analytics-export" class="secondary" ${state.me.preferences?.hideMoney ? 'disabled title="Mostre os valores para exportar"' : ''}>Exportar dados</button></div></div>
  <section class="card analytics-filter"><form data-form="analytics-period" class="detail-filter"><label>De<input type="date" name="from" value="${h(p.from)}" required></label><label>Até<input type="date" name="to" value="${h(p.to)}" required></label><button class="primary" type="submit">Analisar período</button><div class="form-error" role="alert"></div></form><nav class="range-shortcuts" aria-label="Períodos de análise">${[7, 30, 90].map((n) => `<a href="${h(routeHref('analytics', { from: shifted(1 - n), to: p.to }))}" ${p.days === n ? 'aria-current="page"' : ''}>${n} dias</a>`).join('')}<span>${p.days} dias · Brasília</span></nav></section>
  <div class="analytics-kpis">${total('Vendas entregues', cash(s.revenue), `${s.count} encomendas · ${s.units} unidades`, salesHref, 'Conferir entregas')}${total('Comparação de vendas', report.change === null ? 'Sem base anterior' : `${report.change > 0 ? '+' : ''}${report.change.toLocaleString('pt-BR')}%`, `${shortDate(p.previousFrom)} a ${shortDate(p.previousTo)} · ${cash(report.previous.revenue)}`, routeHref('sales', { from: p.previousFrom, to: p.previousTo, returnTo: current }), 'Conferir período anterior')}${total('Ticket de produtos', s.average === null ? '—' : cash(s.average), 'Venda de produtos ÷ encomendas entregues', salesHref, 'Ver entregas do cálculo')}${total('Resultado parcial', cash(s.contribution), s.incomplete ? 'Há custos incompletos · revisar' : 'Vendas menos custos registrados', routeHref('result', { from: p.from, to: p.to, returnTo: current }), 'Entender resultado')}</div>
  <div class="analytics-main-grid"><section class="card analytics-trend"><div class="section-head"><div><h2>Evolução das entregas</h2><p>Valores por dia, inclusive dias sem movimento.</p></div>${link('Conferir vendas', 'sales', { from: p.from, to: p.to, returnTo: routeHref('analytics', { from: p.from, to: p.to }) })}</div>${s.count ? renderTrend(c, report) : empty('Ainda não houve entregas neste período', 'Você pode mudar o período. Pedidos em aberto e pagamentos antecipados são acompanhados separadamente.')}<details class="chart-data"><summary>Ver dados do gráfico</summary>${table(
    ['Data', 'Vendas de produtos', 'Custo conhecido', 'Entregas', 'Unidades'],
    report.series.map(
      (x) =>
        `<tr><td>${h(shortDate(x.date))}</td><td>${cash(x.revenue)}</td><td>${cash(x.cost)}</td><td>${x.orders}</td><td>${x.units}</td></tr>`,
    ),
  )}</details></section>
  <section class="card"><div class="section-head"><h2>Encomendas por situação</h2></div><p class="scope-caption">Prazo combinado dentro do período. Contagem atual, sem previsão.</p><div class="status-breakdown">${[
    ['open', 'Registradas', 'peach'],
    ['accepted', 'Aceitas', 'lavender'],
    ['delivered', 'Entregues', 'green'],
    ['cancelled', 'Canceladas', 'pink'],
  ]
    .map(
      ([key, label, tone]) =>
        `<a href="${h(routeHref('orders', { status: key, from: p.from, to: p.to, returnTo: routeHref('analytics', { from: p.from, to: p.to }) }))}"><span class="status-dot tone-${tone}"></span><span>${label}</span><strong>${report.funnel[key]}</strong>${icon('arrow')}</a>`,
    )
    .join(
      '',
    )}</div><p class="small-note muted">${allOrders} encomendas com prazo nesse intervalo.</p></section></div>
  <div class="analytics-main-grid"><section class="card"><div class="section-head"><div><h2>Produtos que mais venderam</h2><p>Ordenados pela venda de produtos após descontos.</p></div></div>${
    report.products.length
      ? `<div class="product-ranking">${report.products
          .slice(0, 6)
          .map(
            (x, i) =>
              `<a href="${h(routeHref('cost', { product: x.id, returnTo: routeHref('analytics', { from: p.from, to: p.to }) }))}" class="ranking-row"><span class="ranking-position">${i + 1}</span><div><strong>${h(x.name)}</strong><small>${x.units} unidades · ${x.incomplete ? 'custo parcial' : 'custo registrado'}</small><svg viewBox="0 0 250 5" aria-hidden="true"><rect class="ranking-track" width="250" height="5" rx="2.5"/><rect class="ranking-fill" width="${Math.max(2, (250 * x.revenue) / maxProduct)}" height="5" rx="2.5"/></svg></div><div class="ranking-values"><strong>${cash(x.revenue)}</strong><small>${cash(x.contribution)} de contribuição</small></div></a>`,
          )
          .join('')}</div>`
      : empty('Seu ranking começa nas entregas')
  }</section>
  <section class="card"><div class="section-head"><h2>Clientes e recorrência</h2>${link('Ver clientes', 'customers')}</div><div class="buyer-stats"><div><strong>${report.buyers}</strong><span>compraram no período</span></div><div><strong>${report.recurring}</strong><span>com duas ou mais entregas</span></div></div>${
    report.clients.length
      ? `<div class="client-ranking">${report.clients
          .slice(0, 5)
          .map(
            (x) =>
              `<div><span><button type="button" class="client-detail-link" data-action="customer-detail" data-id="${h(x.id)}">${h(x.name)}</button><small>${x.orders} encomendas entregues</small></span><strong>${cash(x.revenue)}</strong></div>`,
          )
          .join('')}</div>`
      : empty('Sem compradores no período')
  }</section></div>
  ${report.finance ? `<section class="card"><div class="section-head"><div><h2>Caixa e valores a receber</h2><p>Recebimentos e despesas no período; a receber considera todo o histórico.</p></div>${link('Abrir finanças', 'finance')}</div><div class="analytics-kpis finance-summary">${total('Recebido no período', cash(report.finance.received), 'Recebimentos declarados')}${total('Despesas pagas', cash(report.finance.spent), 'Não deduzidas novamente do custo das entregas')}${total('Saldo dos movimentos', cash(report.finance.received - report.finance.spent), 'Recebido − despesas; não é lucro')}${total('A receber · todos os registros', cash(report.finance.receivable), 'Inclui encomendas ainda não entregues')}</div></section>` : ''}
  <p class="analytics-disclaimer">${icon('shield')}${h(report.notice)}</p>`;
}
export function renderHomeAnalytics(c, report) {
  if (!report) return '';
  return `<section class="card home-analytics"><div class="section-head"><div><span class="eyebrow">Últimos 30 dias</span><h2>Como seu negócio está evoluindo</h2><p>${report.summary.count} entregas · ${report.summary.units} unidades · ${report.buyers} compradores</p></div><a class="button secondary" href="#analytics">Abrir painel de análises ${icon('arrow')}</a></div>${report.summary.count ? renderTrend(c, report, true) : '<p class="muted">As entregas registradas vão formar seu histórico aqui.</p>'}<div class="trend-summary"><span>Vendas de produtos <strong>${c.cash(report.summary.revenue)}</strong></span><span>Contribuição parcial <strong>${c.cash(report.summary.contribution)}</strong></span><span>${report.summary.incomplete ? 'Há custos a completar' : 'Conforme custos registrados'}</span></div></section>`;
}
