import { onboarding, setupDot, renderSetupHint } from './onboarding.js';
import { icon } from './icons.js';
import { productionView, setupProgress, dayInSaoPaulo } from './ui-model.js';
import { renderJourney } from './guided.js';
import { routeHref } from './routes.js';
import { renderHomeAnalytics } from './analytics.js';
import { personaImage } from './assistant.js';

const mainNav = [
  ['home', 'home', 'Início'],
  ['orders', 'cart', 'Vendas'],
  ['production', 'chef', 'Produção'],
  ['stock', 'box', 'Estoque'],
  ['finance', 'wallet', 'Finanças'],
];
export function activeGroup(route) {
  if (['orders', 'customers', 'calendar', 'sales', 'order'].includes(route)) return 'orders';
  if (['production', 'recipes', 'products', 'cost', 'allocated'].includes(route))
    return 'production';
  if (route === 'import-sheet') return 'settings';
  if (route === 'result') return 'finance';
  return route;
}
export function sectionTabs(route) {
  if (['orders', 'customers', 'calendar'].includes(route))
    return [
      ['orders', 'receipt', 'Encomendas'],
      ['customers', 'users', 'Clientes'],
      ['calendar', 'calendar', 'Agenda'],
    ];
  if (['products', 'recipes'].includes(route))
    return [
      ['products', 'box', 'Produtos'],
      ['recipes', 'book', 'Receitas'],
    ];
  return [];
}
export function renderFrame(c, content) {
  const { state, route, h, button } = c,
    m = state.me,
    group = activeGroup(route),
    tabs = sectionTabs(route),
    alerts = state.insights.alerts;
  const setup = onboarding(state);
  const navLink = ([r, i, t], extra = '') =>
    `<a href="#${r}" class="${group === r ? 'active' : ''} ${extra}" ${group === r ? 'aria-current="page"' : ''}>${icon(i)}<span>${t}</span>${setupDot(setup, r, true)}</a>`;
  const demo = m.tenant.demo === true || /DEMONSTRAÇÃO|fictício|fictícia/i.test(m.tenant.name);
  const imported = [...(state.data.product || []), ...(state.data.ingredient || [])].some(
    (x) => x.provenance?.name?.origin === 'spreadsheet',
  );
  return `<a class="skip-link" data-action="skip-main" href="#main">Ir para o conteúdo</a><div class="layout"><button class="nav-backdrop" data-action="menu" aria-label="Fechar menu" hidden></button><aside class="sidebar" id="sidebar" aria-label="Menu principal"><a class="brand" href="#home"><img src="/brand.svg" alt=""><div>DoceGestão<small>Confeitaria inteligente</small></div></a><div class="sidebar-company"><span class="company-avatar">${h(m.tenant.name.slice(0, 1))}</span><span>${h(m.tenant.name)}<small>Seu espaço de trabalho</small></span></div><nav class="nav">${mainNav.map((x) => navLink(x)).join('')}<div class="nav-secondary"><a href="#analytics" class="${route === 'analytics' ? 'active' : ''}">${icon('trend')}<span>Painel de análises</span></a><a href="#products" class="${route === 'products' ? 'active' : ''}">${icon('box')}<span>Meus produtos</span>${setupDot(setup, 'products')}</a><a href="#recipes" class="${route === 'recipes' ? 'active' : ''}">${icon('book')}<span>Receitas</span>${setupDot(setup, 'recipes')}</a><a href="#intelligence" class="${route.startsWith('int') ? 'active' : ''}">${icon('sparkle')}<span>Inteligências</span></a></div><details class="future-nav" ${route.startsWith('future-') ? 'open' : ''}><summary>Próximas inteligências ${icon('down')}</summary>${state.insights.futureModules.map(([t], i) => `<a href="#future-${i}"><span>${h(t)}</span><span class="future-tag">Em breve</span></a>`).join('')}</details></nav><div class="sidebar-bottom"><a href="#settings" class="${route === 'settings' ? 'active' : ''}">${icon('settings')}Configurações</a><button data-action="help">${icon('help')}Ajuda e orientações</button><span class="environment">${icon('shield')} Teste privado na nuvem</span></div></aside><div class="workspace"><header class="topbar"><div class="top-context"><button class="icon-button mobile-menu" data-action="menu" aria-controls="sidebar" aria-expanded="false" aria-label="Abrir menu">${icon('menu')}</button>${route === 'finance' ? '<div class="finance-global-title"><strong>Finanças</strong><small>Entenda seu dinheiro, seus custos e quanto cobrar de forma simples.</small></div>' : `<span class="breadcrumb">Meu negócio <span>/</span> ${h({ analytics: 'Análises', sales: 'Vendas entregues', result: 'Resultado parcial', cost: 'Custo por doce', order: 'Encomenda', allocated: 'Produção', home: 'Início', orders: 'Vendas', customers: 'Vendas', calendar: 'Vendas', production: 'Produção', recipes: 'Receitas', products: 'Produtos', stock: 'Estoque', finance: 'Finanças', settings: 'Configurações', 'import-sheet': 'Meus dados' }[route] || 'Inteligências')}</span>`}</div><div class="global-search"><label class="search-box">${icon('search')}<input id="global-search" type="search" autocomplete="off" placeholder="Buscar produto, receita ou cliente…" aria-label="Buscar no DoceGestão" aria-controls="search-results" aria-expanded="false"></label><div id="search-results" class="search-results" hidden></div></div><div class="top-actions">${!['home', 'analytics'].includes(route) ? `<button class="icon-button" data-action="toggle-money" aria-pressed="${Boolean(m.preferences?.hideMoney)}" aria-label="${m.preferences?.hideMoney ? 'Mostrar valores monetários' : 'Ocultar valores monetários'}">${icon(m.preferences?.hideMoney ? 'eye-off' : 'eye')}</button>` : ''}<button class="icon-button notification-button" data-action="priorities" aria-label="Ver prioridades${alerts.length ? ': ' + alerts.length + ' alertas' : ''}">${icon('bell')}${alerts.length ? '<span class="notification-dot"></span>' : ''}</button><details class="profile-menu"><summary aria-label="Abrir menu da conta"><span class="avatar">${h(m.user.name.slice(0, 1))}</span><span class="user-name">${h(m.user.name.split(' ')[0])}</span>${icon('down')}</summary><div class="profile-dropdown"><strong>${h(m.user.name)}</strong><small>${h(m.tenant.name)}</small><a href="#settings">${icon('settings')}Minha empresa e perfil</a>${m.memberships.length > 1 ? `<label>Trocar empresa<select id="tenant-switch">${m.memberships.map((t) => `<option value="${h(t.id)}" ${t.id === m.tenant.id ? 'selected' : ''}>${h(t.name)}</option>`).join('')}</select></label>` : ''}<button data-action="logout">${icon('logout')}Sair da conta</button></div></details></div></header><main class="main" id="main" tabindex="-1">${demo ? (imported ? '<div class="demo-banner">Demonstração e dados importados <span>Esta empresa reúne registros fictícios e cadastros da sua planilha. Confira os dados importados antes de operar.</span></div>' : '<div class="demo-banner">Dados de demonstração <span>Este espaço contém registros fictícios para testar os fluxos.</span></div>') : ''}${tabs.length ? `<nav class="section-tabs" aria-label="Seções de ${group === 'orders' ? 'Vendas' : 'Catálogo'}">${tabs.map(([r, i, t]) => `<a href="#${r}" ${route === r ? 'aria-current="page"' : ''} class="${route === r ? 'active' : ''}">${icon(i)}${t}${setupDot(setup, r)}</a>`).join('')}</nav>` : ''}${renderSetupHint(c)}${content}<footer class="workspace-footer"><span>DoceGestão · clareza para o próximo passo</span><span>Versão de testes · dados salvos na nuvem</span></footer></main></div><nav class="bottom-nav" aria-label="Navegação do celular">${mainNav.map((x) => navLink(x)).join('')}</nav></div>`;
}

export function metric(
  label,
  value,
  detail,
  name,
  tone = 'plum',
  destination = null,
  action = 'Ver detalhes',
) {
  const escape = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const tag = destination ? 'a' : 'article';
  return `<${tag} class="metric-card ${destination ? 'metric-link' : ''}" ${destination ? `href="${escape(destination)}"` : ''}><span class="metric-icon tone-${tone}">${icon(name)}</span><div><span class="metric-label">${label}</span><strong>${value}</strong><span class="metric-detail">${detail}</span>${destination ? `<span class="metric-open">${escape(action)} ${icon('arrow')}</span>` : ''}</div></${tag}>`;
}
export function renderHome(c) {
  const { state, h, cash, button, empty } = c,
    s = state.insights,
    d = state.data,
    steps = setupProgress(d),
    next = steps.find((x) => !x.done),
    a = s.alerts[0];
  const sales = s.ranking.reduce((n, x) => n + x.revenue, 0),
    firstCost = s.costs.find((x) => x.cost),
    result = s.ranking.reduce((n, x) => n + x.contribution, 0),
    open = d.order
      .filter((o) => !['delivered', 'cancelled'].includes(o.status))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const intro = a ? a.fact : 'Escolha o que precisa resolver agora.';
  return `${renderJourney(c)}<div class="page-title"><div><h1>Olá, ${h(state.me.user.name.split(' ')[0])}${icon('sparkle')}</h1><p>Vamos deixar seu dia mais leve e seu negócio em ordem.</p></div><div class="home-heading-actions"><button type="button" class="money-visibility secondary small" data-action="toggle-money" aria-pressed="${Boolean(state.me.preferences?.hideMoney)}">${icon(state.me.preferences?.hideMoney ? 'eye-off' : 'eye')} ${state.me.preferences?.hideMoney ? 'Mostrar valores' : 'Ocultar valores'}</button><span class="period-caption">${new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date())}</span></div></div><div class="metrics-grid">${metric('Vendas entregues', s.ranking.length ? cash(sales) : '—', 'Produtos entregues · todos os registros', 'cart', 'green', routeHref('sales'), 'Ver entregas e valores')}${metric('Resultado parcial', s.ranking.length ? cash(result) : '—', 'Entregas menos custos conhecidos; despesas à parte', 'trend', 'pink', routeHref('result'), 'Entender este resultado')}${metric('Custo por doce', firstCost ? cash(firstCost.preparation?.unit ?? firstCost.cost.unit) : '—', firstCost ? h(firstCost.name) + ' · ' + (firstCost.preparation?.state === 'partial' ? 'custo parcial' : 'referência da receita') : 'Cadastre uma receita para calcular', 'chef', 'lavender', routeHref('cost', { product: firstCost?.productId }), firstCost ? 'Ver composição do custo' : 'Ver o que falta calcular')}${metric('Encomendas abertas', open.length, open.length ? 'Pedidos registrados ou aceitos' : 'Nenhuma encomenda em aberto', 'calendar', 'peach', routeHref('orders', { status: 'active' }), 'Ver encomendas abertas')}</div>${renderHomeAnalytics(c, state.analytics)}<div class="decision-grid"><section class="decision-hero"><div class="hero-copy"><span class="hero-kicker">${icon('sparkle')} Seu próximo passo</span><h2>${h(intro)}</h2><p>${h(a ? a.impact : next ? 'Complete só o necessário agora. Nós reaproveitamos os dados nas próximas etapas.' : 'Confira os pedidos e mantenha compras, produção e pagamentos atualizados.')}</p><div class="hero-actions">${button((a ? h(a.action) : next ? 'Começar pela receita' : 'Ver minhas encomendas') + icon('arrow'), a ? 'navigate' : next ? 'guided-recipe' : 'navigate', a ? a.route : next ? '' : 'orders', 'primary')}${a ? `${button('Corrigir', 'navigate', a.route, 'hero-text')}${button('Adiar', 'defer', a.entityId, 'hero-text')}` : ''}</div>${a ? `<details class="hero-explanation"><summary>Por quê?</summary><p>${h(a.why)}</p></details>` : '<span class="hero-footnote">Você produz e vende. A organização fica mais simples.</span>'}</div>${state.me.preferences?.avatarId && state.me.preferences?.assistantEnabled !== false ? `<div class="hero-persona">${personaImage(c, 'hero-persona-image')}<span>${h(state.me.preferences.assistantName)}<small>Sua versão conselheira</small></span></div>` : `<div class="hero-emblem" aria-hidden="true">${icon('cupcake')}</div>`}</section><section class="card quick-card"><div class="section-head"><h2>Ações rápidas</h2><span class="soft-label">Seu dia a dia</span></div><button class="quick-action" data-action="order"><span class="quick-icon">${icon('cart')}</span><span><strong>Nova encomenda</strong><small>Cliente, produtos e prazo</small></span>${icon('arrow')}</button><button class="quick-action" data-action="ocr"><span class="quick-icon">${icon('camera')}</span><span><strong>Ler uma nota de compra</strong><small>Foto com revisão dos itens</small></span>${icon('arrow')}</button><button class="quick-action" data-action="product"><span class="quick-icon">${icon('box')}</span><span><strong>Cadastrar produto</strong><small>Nome, preço e foto</small></span>${icon('arrow')}</button></section></div><div class="overview-grid"><section class="card"><div class="section-head"><h2>${icon('calendar')} Próximas encomendas</h2><a href="#orders">Ver todas ${icon('arrow')}</a></div>${open.length ? c.orderRows(open.slice(0, 3)) : empty('Nenhuma encomenda pendente', 'Sua agenda aparecerá aqui conforme você registrar pedidos.')}</section><section class="card"><div class="section-head"><h2>${icon('box')} Atenção ao estoque</h2><a href="#stock">Conferir ${icon('arrow')}</a></div>${
    s.alerts
      .filter((a) => ['expiry', 'expired', 'shortage', 'minimum'].includes(a.kind))
      .slice(0, 2)
      .map(
        (a) =>
          `<div class="compact-fact">${icon('alert')}<div><strong>${h(a.fact)}</strong><p>${h(a.impact)}</p></div></div>`,
      )
      .join('') ||
    empty(
      d.lot.length ? 'Sem alertas nos registros atuais' : 'Seu estoque começa pela compra',
      d.lot.length
        ? 'Confira também a qualidade e as condições reais dos ingredientes.'
        : 'Registre a compra e confirme o que chegou fisicamente.',
    )
  }</section><section class="card"><div class="section-head"><h2>${icon('wallet')} Seu dinheiro</h2><button type="button" class="money-visibility ghost small" data-action="toggle-money" aria-pressed="${Boolean(state.me.preferences?.hideMoney)}" aria-label="${state.me.preferences?.hideMoney ? 'Mostrar valores financeiros' : 'Ocultar valores financeiros'}">${icon(state.me.preferences?.hideMoney ? 'eye-off' : 'eye')}</button><a href="#finance">Ver finanças ${icon('arrow')}</a></div>${s.finance ? `<dl class="money-overview"><div><dt>A receber de clientes</dt><dd>${cash(s.finance.receivable)}</dd></div><div><dt>Recebido registrado</dt><dd>${cash(s.finance.received)}</dd></div><div><dt>Despesas pagas</dt><dd>${cash(s.finance.spent)}</dd></div></dl><p class="muted small-note">Recebimentos declarados. Entregar e receber são registros diferentes.</p>` : empty('Acesso financeiro restrito', 'Consulte o proprietário da empresa.')}</section></div>`;
}

function scopeControl(c) {
  return `<div class="segmented" role="group" aria-label="Período do planejamento">${[
    ['tomorrow', 'Amanhã'],
    ['today', 'Hoje'],
    ['all', 'Todos'],
  ]
    .map(
      ([v, t]) =>
        `<a href="${routeHref('production', { tab: c.view.productionTab, scope: v })}" aria-current="${c.view.productionScope === v ? 'page' : 'false'}" class="${c.view.productionScope === v ? 'active' : ''}">${v !== 'all' ? icon('calendar') : ''}${t}</a>`,
    )
    .join('')}</div>`;
}
export function renderProduction(c) {
  const { state, view, h, button, empty, date } = c,
    v = productionView(state.data, state.insights, view.productionScope),
    focus = v.focus,
    p = focus ? state.data.product.find((p) => p.id === focus.productId) : null,
    rec = focus?.recipeId ? state.data.recipe.find((r) => r.id === focus.recipeId) : null;
  const tab = view.productionTab;
  const pending = state.data.order.filter((o) => o.status === 'open');
  const tabs = [
    ['plan', 'calendar', 'Planejamento'],
    ['runs', 'chef', 'Produção'],
    ['recipes', 'book', 'Receitas'],
    ['history', 'clock', 'Histórico'],
  ];
  const heading = `<div class="page-title"><div><h1>Produção</h1><p>Planeje suas encomendas e registre cada fornada com clareza.</p></div>${button(icon('plus') + ' Registrar produção', 'produce', '', 'secondary')}</div><nav class="workspace-tabs" aria-label="Seções da produção">${tabs.map(([v, i, t]) => `<a href="${routeHref('production', { tab: v, scope: view.productionScope })}" aria-current="${tab === v ? 'page' : 'false'}" class="${tab === v ? 'active' : ''}">${icon(i)}${t}</a>`).join('')}</nav>`;
  if (tab === 'recipes') return heading + c.recipesContent();
  if (tab === 'history')
    return (
      heading +
      `<section class="card"><div class="section-head"><h2>${icon('clock')} Produções realizadas</h2><span class="soft-label">Histórico registrado</span></div>${
        state.data.production.length
          ? c.table(
              ['Produto', 'Produzido', 'Data', 'Custo da fornada'],
              state.data.production.map(
                (r) =>
                  `<tr><td><strong>${h(state.data.product.find((p) => p.id === r.productId)?.name)}</strong><p>Receita e lotes preservados no registro</p></td><td>${r.output} un.</td><td>${date(r.completedAt)}</td><td>${c.cash(r.costSnapshot.total)} ${c.badge(r.costSnapshot.state, r.costSnapshot.state === 'INCOMPLETO')}</td></tr>`,
              ),
            )
          : empty(
              'Suas fornadas aparecerão aqui',
              'Registre somente o que você realmente produziu.',
            )
      }</section>`
    );
  const planRows = v.plans.map(
    (r, index) =>
      `<tr><td><div class="product-cell">${c.photo(state.data.product.find((p) => p.id === r.productId)?.photoId, 'table-product-image')}<div><strong>${h(r.product)}</strong><p>${date(r.dueAt)} · ${h(state.data.customer.find((c) => c.id === state.data.order.find((o) => o.id === r.orderId)?.customerId)?.name || 'Cliente')}</p></div></div></td><td><strong>${r.units} un.</strong><p>${r.batches != null ? r.batches + ' fornada(s)' : 'Receita pendente'}</p></td><td><span class="status-pill ${r.state === 'falta receita' || r.shortages?.length ? 'warning' : 'lavender'}">${icon(r.state === 'falta receita' || r.shortages?.length ? 'alert' : 'clock')}${r.state === 'falta receita' ? 'Falta receita' : r.shortages?.length ? 'Faltam insumos' : r.units === 0 ? 'Pronto em estoque' : 'Plano calculado'}</span></td><td>${button('Revisar ' + icon('arrow'), 'review-plan', String(index), 'small')}<span class="sr-only">Plano calculado, não produção realizada</span></td></tr>`,
  );
  const tableSection = `<section class="card production-list"><div class="section-head"><h2>${icon('chef')} ${tab === 'runs' ? 'O que falta produzir' : 'Produção para suas encomendas'}</h2>${scopeControl(c)}</div>${v.plans.length ? c.table(['Produto', 'A produzir', 'Situação', 'Próximo passo'], planRows) : empty('Nenhuma produção calculada para este período', pending.length ? `Há ${pending.length} encomenda(s) aguardando aceite. Revise em Vendas antes de planejar.` : 'Aceite uma encomenda e vincule a receita ao produto para montar o plano.')}<p class="table-note">${icon('shield')} Plano calculado a partir de pedidos aceitos. Nenhum ingrediente é consumido antes do registro de produção realizada.</p></section>`;
  if (tab === 'runs') return heading + tableSection + finishedCard(c, v);
  const ready = focus && focus.units > 0 && rec && !focus.shortages?.length,
    heroTitle = focus
      ? focus.units === 0
        ? 'Seu pedido já tem produto pronto.'
        : `Faltam <em>${focus.units}</em> unidades de ${h(focus.product)}.`
      : pending.length
        ? 'Revise as encomendas para montar seu plano.'
        : 'Seu próximo plano começa por uma encomenda.';
  return (
    heading +
    `<div class="metrics-grid production-metrics">${metric('Pedidos aceitos', v.plans.length ? v.requested + ' un.' : '—', v.target ? 'Entrega em ' + v.target.split('-').reverse().join('/') : 'Todos os pedidos aceitos', 'calendar', 'green', routeHref('orders', { status: 'accepted', from: v.target, to: v.target }), 'Ver pedidos do período')}${metric('Apto alocado no plano', v.plans.length ? v.fromStock + ' un.' : '—', 'Produtos prontos alocados às encomendas', 'box', 'peach', routeHref('allocated', { scope: view.productionScope }), 'Entender a alocação')}${metric('Falta produzir', v.plans.length ? v.toProduce + ' un.' : '—', 'Pedidos menos os produtos prontos aptos', 'chef', 'lavender', routeHref('production', { tab: 'runs', scope: view.productionScope }), 'Ver o que produzir')}${metric('Encomendas no plano', v.orderCount || '—', 'Base: pedidos aceitos no período', 'receipt', 'pink', routeHref('orders', { status: 'accepted', from: v.target, to: v.target }), 'Abrir encomendas do plano')}</div><div class="production-grid"><section class="decision-hero production-hero"><div class="hero-copy"><span class="hero-kicker">${icon('sparkle')} Seu plano de produção</span><h2>${heroTitle}</h2><p>${focus ? (rec ? `${focus.batches || 0} fornada(s) · rendimento de referência: ${(focus.batches || 0) * rec.yield} unidades. ${focus.shortages?.length ? 'Confira as faltas de ingredientes antes de produzir.' : 'Confira quantidades, validade e prazo antes de decidir.'}` : 'Cadastre a receita para calcular ingredientes e rendimento.') : 'Baseado nas encomendas aceitas, nas receitas e no estoque registrado.'}</p><div class="hero-actions">${focus ? button('Revisar plano ' + icon('arrow'), 'review-plan', String(v.plans.indexOf(focus)), 'primary') : button('Revisar encomendas ' + icon('arrow'), 'navigate', 'orders', 'primary')}</div><span class="hero-footnote">${ready ? 'Cálculo por ingredientes; confira também a capacidade real de trabalho.' : 'Planejar não consome estoque. Registre somente a produção que aconteceu.'}</span></div>${p?.photoId ? `<img class="hero-product-photo" src="/api/assets/${h(p.photoId)}" alt="Foto cadastrada de ${h(p.name)}">` : `<div class="hero-emblem" aria-hidden="true">${icon('chef')}</div>`}</section><section class="card ingredients-panel"><div class="section-head"><h2>${icon('box')} Insumos necessários</h2><a href="#stock">Ver estoque ${icon('arrow')}</a></div>${
      v.shopping.length
        ? v.shopping
            .slice(0, 5)
            .map(
              (l) =>
                `<div class="ingredient-row"><span class="ingredient-symbol">${icon('box')}</span><div><strong>${h(l.name)}</strong><small>${l.required / 1000} ${h(l.unit)} para as receitas</small></div><span class="status-pill ${l.missing ? 'warning' : 'success'}">${icon(l.missing ? 'alert' : 'check')}${l.missing ? 'Faltam ' + l.missing / 1000 + ' ' + h(l.unit) : 'Disponível'}</span></div>`,
            )
            .join('') +
          (v.shopping.length > 5
            ? button('Ver todos os insumos', 'review-shopping', '', 'small ghost')
            : '')
        : empty(
            'Os ingredientes aparecem com o plano',
            focus && !rec
              ? 'Vincule uma receita ao produto.'
              : 'Receitas e pedidos aceitos definem o que será necessário.',
          )
    }</section></div>${tableSection}`
  );
}
function finishedCard(c, v) {
  return `<section class="card" id="ready"><div class="section-head"><h2>${icon('box')} Produtos prontos</h2><span class="soft-label">Aptos na data selecionada</span></div>${
    v.finishedLots.length
      ? c.table(
          ['Produto', 'Disponível', 'Validade'],
          v.finishedLots.map(
            (l) =>
              `<tr><td>${c.h(c.state.data.product.find((p) => p.id === l.productId)?.name)}</td><td>${l.amount} un.</td><td>${c.h(l.expires)}</td></tr>`,
          ),
        )
      : c.empty(
          'Nenhum lote pronto para este período',
          'Produções realizadas geram produtos acabados; planejar não cria saldo.',
        )
  }</section>`;
}
