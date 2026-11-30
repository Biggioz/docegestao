import { icon } from './icons.js';

const writers = ['owner', 'manager', 'operator'];
const active = (r) => !r.archivedAt && !r.deletedAt && !['archived', 'trashed'].includes(r.catalogStatus);

export function onboarding(state) {
  if (!writers.includes(state.me?.role)) return { tasks: [], drafts: [], enabled: false };
  const d = state.data || {},
    products = (d.product || []).filter(active),
    recipes = (d.recipe || []).filter(active),
    tasks = [];
  const made = products.filter((p) => p.kind !== 'resale');
  const hasRecipe = (p) =>
    recipes.some(
      (r) =>
        r.productId === p.id &&
        r.yield > 0 &&
        r.lines?.length &&
        r.lines.every((l) => l.amount > 0),
    );
  const missingRecipe = made.find((p) => !hasRecipe(p));
  if (!products.length || missingRecipe)
    tasks.push({
      id: 'recipe',
      route: 'recipes',
      action: 'guided-recipe',
      entityId: missingRecipe?.id || '',
      title: 'Cadastrar uma receita',
      label: 'Começar receita',
      message: missingRecipe
        ? `Falta a receita de ${missingRecipe.name} para calcular ingredientes e rendimento.`
        : 'Se você produz seus doces, comece pelos ingredientes e pelo rendimento. Não precisa de nota nem preço de venda.',
    });
  const cost = (state.insights?.costs || []).find(
    (c) => products.some((p) => p.id === c.productId) && c.cost?.missing?.length,
  );
  if (cost)
    tasks.push({
      id: 'costs',
      route: 'recipes',
      action: cost.cost.missing.some(
        (m) => !['energia/gás', 'outros custos não conferidos'].includes(m),
      )
        ? 'guided-recipe'
        : 'recipe',
      entityId: cost.productId,
      title: 'Conferir o custo conhecido',
      label: 'Conferir custos',
      optional: true,
      message: `O custo de ${cost.name || products.find((p) => p.id === cost.productId)?.name || 'um produto'} está parcial. Falta conferir: ${cost.cost.missing.join(', ')}. Você pode continuar e completar depois.`,
    });
  const unpriced = products.find((p) => p.price == null);
  if (unpriced)
    tasks.push({
      id: 'pricing',
      route: 'products',
      action: 'product',
      entityId: unpriced.id,
      title: 'Definir um preço de venda',
      label: 'Conferir produto',
      optional: true,
      message: `${unpriced.name} ainda não tem preço no catálogo. Você também pode confirmar o valor diretamente no pedido.`,
    });
  if (!(d.customer || []).filter(active).length)
    tasks.push({
      id: 'customer',
      route: 'customers',
      action: 'customer',
      entityId: '',
      title: 'Cadastrar seu primeiro cliente',
      label: 'Cadastrar cliente',
      message:
        'Comece pelo nome. Peça telefone e endereço somente quando forem necessários para o atendimento.',
    });
  if (!(d.order || []).some((o) => o.status !== 'cancelled'))
    tasks.push({
      id: 'order',
      route: 'orders',
      action: 'order',
      entityId: '',
      title: 'Registrar uma encomenda',
      label: 'Criar encomenda',
      message:
        'Já recebeu um pedido? Registre cliente, produto, preço e prazo. Receitas e custos podem ser completados depois.',
    });
  const purchase = (d.purchase || []).find((p) =>
    p.lines?.some(
      (l) => ['ingredient', 'packaging'].includes(l.category) && (l.received || 0) < l.amount,
    ),
  );
  if (purchase)
    tasks.push({
      id: 'receipt',
      route: 'stock',
      action: 'receive',
      entityId: purchase.id,
      title: 'Conferir um recebimento',
      label: 'Conferir o que chegou',
      message:
        'Há uma compra com recebimento em aberto. Confira somente o que chegou de verdade; a nota, sozinha, não altera o estoque.',
    });
  const drafts = (state.drafts || []).filter(
    (x) =>
      x.status === 'active' &&
      (x.data?.context?.id ||
        x.data?.context?.productId ||
        x.data?.values?.some(
          (v) =>
            ['name', 'newName', 'description', 'documentKey', 'customerId', 'productId'].includes(
              v.name,
            ) && v.value.trim(),
        )),
  );
  return { tasks, drafts, enabled: true };
}

export function pendingForRoute(model, route, grouped = false) {
  const routes =
    grouped && route === 'production'
      ? ['recipes', 'products']
      : grouped && route === 'orders'
        ? ['orders', 'customers']
        : [route];
  return model.tasks.filter((t) => routes.includes(t.route));
}
export function setupDot(model, route, grouped = false) {
  if (!pendingForRoute(model, route, grouped).length) return '';
  return '<span class="setup-nav-dot" aria-hidden="true"></span><span class="sr-only"> · Há primeiros passos para conferir</span>';
}
export function renderSetupRibbon(c) {
  const model = onboarding(c.state);
  if (!model.enabled) return '';
  return `<section class="setup-ribbon" aria-label="Primeiros passos"><button type="button" class="setup-ribbon-trigger" data-action="setup-guide"><span class="setup-ribbon-symbol" aria-hidden="true">${icon('settings')}</span><span><strong>${model.tasks.length ? 'Configurar primeiros passos' : 'Primeiros passos organizados'}</strong><small>${model.tasks.length ? 'No seu ritmo, sem precisar preencher tudo agora.' : 'Você pode rever as orientações quando quiser.'}</small></span>${model.tasks.length ? '<span class="setup-nav-dot" aria-hidden="true"></span>' : ''}<span class="setup-ribbon-open">${model.tasks.length ? 'Ver guia' : 'Rever'} ${icon('arrow')}</span></button>${model.drafts.length ? `<button type="button" class="setup-resume" data-action="${model.drafts.length === 1 ? 'resume-draft' : 'setup-guide'}" data-id="${c.h(model.drafts.length === 1 ? model.drafts[0].key : '')}">${icon('clock')} ${model.drafts.length === 1 ? 'Retomar rascunho' : 'Ver rascunhos'}</button>` : ''}</section>`;
}
export function renderSetupGuide(c) {
  const { h, button } = c,
    model = onboarding(c.state);
  const labels = {
    'guided-recipe': 'Receita',
    recipe: 'Receita',
    order: 'Encomenda',
    purchase: 'Compra',
    product: 'Produto',
    customer: 'Cliente',
  };
  return `<p class="setup-guide-intro">Escolha o que ajuda sua rotina agora. A bolinha amarela indica algo para conferir; ela não impede você de trabalhar.</p><div class="setup-paths" role="group" aria-label="Escolha por onde começar">${button(icon('book') + ' Receita · recomendado', 'guided-recipe', '', 'secondary small')}${button(icon('cart') + ' Encomenda', 'order', '', 'secondary small')}${button(icon('receipt') + ' Compra', 'purchase', '', 'secondary small')}</div>${model.drafts.length ? `<section class="setup-drafts"><h3>Seu preenchimento está salvo</h3>${model.drafts.map((d) => `<div class="setup-draft-row"><span>${h(labels[d.kind] || 'Rascunho')} <small>· etapa ${(d.data.step || 0) + 1}</small></span>${button('Retomar', 'resume-draft', d.key, 'small ghost')}</div>`).join('')}</section>` : ''}<h3>${model.tasks.length ? 'O que você pode organizar' : 'Um bom começo!'}</h3>${model.tasks.length ? `<div class="setup-task-list">${model.tasks.map((t) => `<div class="setup-task"><span class="setup-nav-dot" aria-hidden="true"></span><div><strong>${h(t.title)}</strong><p>${h(t.message)}</p>${t.optional ? '<small>Pode ficar para depois</small>' : ''}</div>${button(t.label + ' ' + icon('arrow'), 'setup-task', t.id, 'small ghost')}</div>`).join('')}</div>` : '<p>Os primeiros dados já estão organizados. Continue pelas abas conforme a necessidade do seu negócio.</p>'}<div class="setup-guide-footer">${button('Cadastrar produto diretamente', 'product', '', 'small ghost')}${button('Rascunhos descartados', 'draft-trash', '', 'small ghost')}</div>`;
}
export function renderSetupHint(c) {
  const model = onboarding(c.state);
  if (!model.enabled || c.route === 'home' || c.route.startsWith('future-')) return '';
  const related =
    c.route === 'production'
      ? pendingForRoute(model, 'production', true)
      : pendingForRoute(model, c.route);
  const task = related[0];
  if (!task) return '';
  const short = {
    recipe: 'Ingredientes e rendimento ajudam a calcular quanto você pode preparar.',
    costs: 'Seu custo ainda está parcial. Confira o que falta quando puder.',
    pricing: 'Há produto sem preço no catálogo. Você também pode definir o valor no pedido.',
    customer: 'Salve o contato uma vez para reaproveitar nas próximas encomendas.',
    order: 'Já tem encomenda? Registre agora e complete receitas e custos depois.',
    receipt: 'Há compra com recebimento em aberto. Confira apenas o que chegou.',
  };
  return `<aside class="setup-context" aria-label="Orientação para esta etapa"><span class="setup-nav-dot" aria-hidden="true"></span><p>${c.h(short[task.id])}</p>${c.button(task.label, 'setup-task', task.id, 'small ghost')}</aside>`;
}
