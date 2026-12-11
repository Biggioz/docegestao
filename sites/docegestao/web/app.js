import {
  sheetImportPage,
  inspectSheetFile,
  sheetAction,
  importedDrafts,
  refreshSheetHistory,
} from './sheet-import.js';
import { equipmentRow, kitchenInput, kitchenSummary, portionSummary } from './kitchen.js';
import {
  installNumberInputs,
  formValues,
  numberValue,
  scaledInteger,
  inputValue,
  refreshNumbers,
  formatNumber,
} from './number-inputs.js';
import { renderPricingForm, renderPricingResult, pricingInput } from './finance.js';
import {
  renderCompanyFinance,
  renderRecipeWork,
  renderProductPricing,
  simpleInput,
  renderSimpleResult,
  simpleNext,
} from './simple-finance.js';
import {
  renderFinanceHeading,
  renderFinanceAdvice,
  renderLiveSummary,
  renderUnitCost,
  renderWeightChart,
  renderGoalPath,
} from './finance-visual.js';
import {
  renderFinanceDashboard,
  renderCostForm,
  renderGoalForm,
  syncCostForm,
  renderCostSelection,
  pendingCostSelection,
} from './finance-planning.js';
import { validateRuntimePayload } from './runtime.js';
import {
  customerFlow,
  productFlow,
  orderFlow,
  recipeFlow,
  produceFlow,
  purchaseFlow,
  receiveFlow,
} from './flows.js';
import { icon } from './icons.js';
import { renderFrame, renderHome, renderProduction, metric } from './experience.js';
import { productionView, searchRecords, setupProgress, productionCheck } from './ui-model.js';
import { readRoute, routeHref, returnHref, periodValues } from './routes.js';
import { selectOrders } from './detail-model.js';
import { renderDetail } from './details.js';
import { renderAnalytics, analyticsCSV } from './analytics.js';
import {
  renderAssistant,
  renderAssistantSettings,
  alertKey,
  unreadAlerts,
  adviceFor,
  personaImage,
} from './assistant.js';
import { prepareContacts, parseVCard } from './contacts.js';
import { guidedFlow, guidedLine, portionLine } from './guided.js';
import { syncPreparation, devices } from './preparation.js';
import { draftKinds, captureDraft, applyDraftValues } from './draft-model.js';
import { fieldState } from './field-engine.js';
import { onboarding, renderSetupGuide } from './onboarding.js';
const $ = (s) => document.querySelector(s),
  root = $('#app'),
  dialog = $('#dialog');
const h = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const cash = (v) =>
  state.me?.preferences?.hideMoney
    ? '••••'
    : v == null
      ? 'Não informado'
      : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v / 100);
const date = (v) =>
  v
    ? new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date(v))
    : 'Não informado';
const localDay = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const dateInput = (v) => {
  const d = v ? new Date(v) : new Date(Date.now() + 86400000);
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(d)
    .replace(' ', 'T');
};
const cents = (v) => scaledInteger(v, 100) ?? NaN,
  milli = (v) => scaledInteger(v, 1000) ?? NaN;
installNumberInputs(document);
let state = { me: null, data: {}, insights: null },
  route = 'home',
  authMode = 'login',
  currentLink = null,
  privateToken = null,
  privateSummary = null;
let modalContext = {},
  toastTimer;
const view = { productionTab: 'plan', productionScope: 'tomorrow' };
let routeParams = new URLSearchParams();
let renderedRoute = '#home';
const routeMemory = new Map();
const financeCache = new Map();
let financeLoading = '',
  financeError = '';
let pricingMemory = null;
let simpleMemory = null,
  simpleResult = null,
  simpleTimer,
  simpleSequence = 0;
function startSimple(form) {
  const scope = state.me.tenant.id + '|' + state.me.user.id;
  if (
    simpleMemory?.scope === scope &&
    (!routeParams.get('product') || routeParams.get('product') === simpleMemory.values.productId)
  ) {
    for (const [k, v] of Object.entries(simpleMemory.values))
      if (form.elements[k] && k !== 'month') form.elements[k].value = v;
  } else simpleMemory = null;
  syncFinanceFields(form);
  updateSimpleControls(form);
  scheduleSimple(form);
}
function updateSimpleControls(form) {
  for (const node of form.querySelectorAll('[data-simple-control]'))
    node.hidden = node.dataset.simpleControl !== form.elements.intent.value;
}
function scheduleSimple(form) {
  clearTimeout(simpleTimer);
  const seq = ++simpleSequence,
    scope = state.me.tenant.id + '|' + state.me.user.id;
  simpleResult = null;
  form.querySelector('[data-action=simple-price-review]').disabled = true;
  form.querySelector('[data-simple-result]').innerHTML =
    '<p class="muted">Atualizando os dados do cenário selecionado…</p>';
  const advice = $('.finance-advice'),
    weights = $('[data-finance-weights]');
  const goalPath = $('[data-finance-goal-path]');
  if (goalPath) goalPath.innerHTML = '<p class="muted">Atualizando o cenário da meta…</p>';
  if (advice)
    advice.innerHTML =
      '<div class="finance-advice-copy"><span>O que posso melhorar agora?</span><h2>Conferindo o cenário…</h2><p>A orientação acompanha o produto e os dados selecionados.</p></div>';
  if (weights)
    weights.innerHTML = '<p class="muted">Conferindo os componentes do produto selecionado…</p>';
  const status = form.querySelector('[data-simple-status]');
  try {
    simpleMemory = { scope, values: formValues(form) };
  } catch (e) {
    status.textContent = e.message;
    form.querySelector('[data-simple-result]').innerHTML =
      '<p class="notice">Confira o campo indicado para atualizar o cenário.</p>';
    if (advice)
      advice.innerHTML =
        '<div class="finance-advice-copy"><h2>Confira o preenchimento para continuar.</h2><p>Nenhum valor foi alterado no catálogo.</p></div>';
    if (weights)
      weights.innerHTML = '<p class="muted">A composição volta após conferir o campo.</p>';
    if (goalPath)
      goalPath.innerHTML = '<p class="muted">Confira as premissas para comparar a meta.</p>';
    return;
  }
  status.textContent = 'Atualizando…';
  simpleTimer = setTimeout(async () => {
    if (!form.isConnected) return;
    try {
      const result = await api('/finance/simple-simulate', {
        ...simpleInput(form),
        expectedTenantId: state.me.tenant.id,
        expectedUserId: state.me.user.id,
      });
      if (
        !form.isConnected ||
        seq !== simpleSequence ||
        scope !== state.me.tenant.id + '|' + state.me.user.id
      )
        return;
      simpleResult = result;
      const c = {
        ...pricingContext(result.productId),
        month: form.elements.month.value,
        hiddenMoney: state.me.preferences?.hideMoney,
        simpleFinance: true,
      };
      form.querySelector('[data-simple-result]').innerHTML = renderSimpleResult(result, c);
      form.querySelector('[data-action=simple-price-review]').disabled = !result.canApplyPrice;
      $('[data-finance-weights]').innerHTML = renderWeightChart(result, c);
      $('.finance-advice').innerHTML = simpleNext(result, c);
      const d = financeCache.get(state.me.tenant.id + '|' + c.month);
      if (d) $('[data-finance-goal-path]').innerHTML = renderGoalPath(result, d, c);
      if (result.missing.length) status.textContent = 'Custo ou referências parciais · continue quando quiser';
      else if (result.intent !== 'cost' && !result.canApplyPrice)
        status.textContent = 'Para aplicar o preço, confira se ele cobre custos, trabalho e taxas na receita e no mês.';
      else status.textContent = 'Simulação atualizada · catálogo preservado';
    } catch (e) {
      if (form.isConnected && seq === simpleSequence) {
        status.textContent = e.message;
        form.querySelector('[data-simple-result]').innerHTML =
          '<p>Confira os dados para atualizar o cenário.</p>';
        if (advice)
          advice.innerHTML =
            '<div class="finance-advice-copy"><h2>Confira o cenário para continuar.</h2><p>Os registros continuam preservados. Ajuste os campos do simulador.</p></div>';
        if (weights)
          weights.innerHTML =
            '<p class="muted">A composição será exibida quando o cenário puder ser calculado.</p>';
        if (goalPath)
          goalPath.innerHTML =
            '<p class="muted">Confira as premissas para voltar a comparar o caminho da meta.</p>';
      }
    }
  }, 250);
}
let publicEnvironment = {};
let pricingTimer,
  pricingSequence = 0;
function rememberPricing(form, result = null) {
  pricingMemory = {
    tenantId: state.me.tenant.id,
    userId: state.me.user.id,
    result,
    values: [...form.querySelectorAll('input[name],select[name]')].map((el) => ({
      name: el.name,
      value: inputValue(el),
      checked: el.checked,
    })),
  };
}
function restorePricing() {
  const form = document.querySelector('[data-form="financial-simulate"]');
  if (
    !form ||
    pricingMemory?.tenantId !== state.me.tenant.id ||
    pricingMemory?.userId !== state.me.user.id
  )
    return;
  const selected = pricingMemory.values.find((x) => x.name === 'productId')?.value;
  if (routeParams.get('product') && selected !== routeParams.get('product')) return;
  for (const saved of pricingMemory.values) {
    const el = form.elements.namedItem(saved.name);
    if (el) {
      el.value = saved.value;
      if (el.type === 'checkbox') el.checked = saved.checked;
    }
  }
  form.querySelector('[data-manual-pricing]').hidden = Boolean(selected);
  form.elements.monthlyFixed.disabled = form.elements.usePlan.checked;
  if (pricingMemory.result) {
    if (form.closest('.finance-calculator')) {
      paintFinance(pricingMemory.result, form);
      return;
    }
    document.querySelector('[data-finance-simulator]').open = true;
    $('#financial-simulation').innerHTML = renderPricingResult(pricingMemory.result, {
      h,
      cash,
      hiddenMoney: state.me.preferences?.hideMoney,
      month: routeParams.get('month'),
    });
  }
}
function financeViewContext(form) {
  return {
    ...pricingContext(form.elements.productId.value),
    month:
      routeParams.get('month') ||
      state.insights.finance.dashboard?.period.month ||
      localDay().slice(0, 7),
    hiddenMoney: state.me.preferences?.hideMoney,
  };
}
function paintFinance(result, form) {
  const c = financeViewContext(form),
    dashboard = financeCache.get(state.me.tenant.id + '|' + c.month);
  const summary = form.querySelector('[data-finance-live-summary]');
  if (!summary) return;
  summary.innerHTML = renderLiveSummary(result, c);
  form.querySelector('[data-finance-unit-cost]').innerHTML = renderUnitCost(result, c);
  $('[data-finance-weights]').innerHTML = renderWeightChart(result, c);
  if (dashboard) {
    $('[data-finance-goal-path]').innerHTML = renderGoalPath(result, dashboard, c);
    $('.finance-advice').outerHTML = renderFinanceAdvice(dashboard, c);
  }
  $('#financial-simulation').innerHTML = result
    ? renderPricingResult(result, c)
    : '<p class="muted">Confira os dados para atualizar os cenários.</p>';
}
function scheduleFinancePreview(form) {
  clearTimeout(pricingTimer);
  const sequence = ++pricingSequence,
    scope = state.me.tenant.id + '|' + state.me.user.id;
  const status = form.querySelector('[data-finance-preview-status]');
  if (status) status.textContent = 'Atualizando…';
  const summary = form.querySelector('[data-finance-live-summary]');
  summary?.setAttribute('aria-busy', 'true');
  pricingTimer = setTimeout(async () => {
    if (!form.isConnected || scope !== state.me?.tenant.id + '|' + state.me?.user.id) return;
    try {
      const result = await api('/finance/simulate', {
        ...pricingInput(formValues(form)),
        month: financeViewContext(form).month,
        expectedTenantId: state.me.tenant.id,
        expectedUserId: state.me.user.id,
      });
      if (
        !form.isConnected ||
        sequence !== pricingSequence ||
        scope !== state.me?.tenant.id + '|' + state.me?.user.id
      )
        return;
      rememberPricing(form, result);
      paintFinance(result, form);
      summary?.setAttribute('aria-busy', 'false');
      if (status)
        status.textContent = result.recommendation
          ? 'Atualizado · sem alterar catálogo'
          : 'Cálculo parcial · confira as premissas';
    } catch (e) {
      if (!form.isConnected || sequence !== pricingSequence) return;
      paintFinance(null, form);
      summary?.setAttribute('aria-busy', 'false');
      if (status) status.textContent = e.message;
    }
  }, 320);
}
function syncFinanceFields(form) {
  const slider = form.querySelector('[data-finance-margin]');
  if (slider) {
    slider.value = numberValue(form.elements.marginPercent.value) || 0;
    slider.setAttribute(
      'aria-valuetext',
      form.elements.marginPercent.value
        ? numberValue(form.elements.marginPercent.value) + '%'
        : 'Margem ainda não definida',
    );
  }
  if (state.me.preferences?.hideMoney)
    for (const name of [
      'price',
      'hourlyTarget',
      'monthlyPay',
      'monthlyFixed',
      'includedLabor',
      'batchCost',
      'monthlyProfitTarget',
      'simplePrice',
    ]) {
      const input = form.elements[name];
      if (input) {
        input.type = 'password';
        input.readOnly = true;
        input.setAttribute('autocomplete', 'off');
      }
    }
}
const drafts = new Map();
let currentFlow = null;
let pendingSetupTask = null;
let draftTimer,
  flowSequence = 0;
const draftSaves = new Map();
let analyticsLoading = '',
  analyticsError = '',
  assistantPanel = false,
  assistantInvitation = false,
  assistantTimer,
  cameraStream = null,
  contactCandidates = [];
let cameraRequest = 0;
let noticesLoading = false,
  noticesDirty = false;
let refreshSequence = 0;
const analyticsCache = new Map(),
  assistantSeenMemory = new Map();
const uiContext = () => ({
  state,
  route,
  view,
  h,
  cash,
  date,
  get,
  button,
  photo,
  badge,
  empty,
  table,
  orderRows,
  recipesContent,
  params: routeParams,
});
const get = (type, id) => state.data[type]?.find((x) => x.id === id);
const status = (s) =>
  ({
    open: 'Registrado',
    accepted: 'Aceito para atendimento',
    delivered: 'Entregue',
    cancelled: 'Cancelado',
  })[s] || s;
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4500);
}
async function api(url, body, method = 'POST', key) {
  const opts = { method: body === undefined ? 'GET' : method, headers: {} };
  if (body !== undefined) {
    opts.headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': state.me?.csrf || '',
      'Idempotency-Key': key || crypto.randomUUID(),
    };
    opts.body = JSON.stringify(body);
  }
  const res = await fetch('/api' + url, opts);
  const data = await res.json();
  if (!res.ok) {
    const e = new Error(data.error || 'Não foi possível concluir.');
    e.status = res.status;
    e.code = data.code;
    throw e;
  }
  return data;
}
function button(label, action, id = '', cls = '') {
  if (action === 'navigate')
    return `<a class="button ${cls}" href="${h(returnHref('#' + id))}">${label}</a>`;
  return `<button type="button" class="${cls}" data-action="${action}" data-id="${h(id)}" ${action === 'close' && label === '×' ? 'aria-label="Fechar"' : ''}>${label === '×' ? icon('close') : label}</button>`;
}
function currentViewHref() {
  return routeHref(
    route,
    Object.fromEntries([...routeParams].filter(([key]) => key !== 'returnTo')),
  );
}
function orderViewLink(id, label = 'Ver pedido', cls = 'button small ghost') {
  return `<a class="${cls}" href="${h(routeHref('order', { id, returnTo: currentViewHref() }))}">${label}</a>`;
}
function empty(title, text = 'Os dados aparecerão aqui conforme você registrar sua operação.') {
  return `<div class="empty"><span class="empty-icon">${icon('chef')}</span><strong>${title}</strong>${text}</div>`;
}
function field(label, name, value = '', type = 'text', extra = '') {
  return `<label>${label}<input name="${name}" type="${type}" value="${h(value)}" ${extra}></label>`;
}
function select(label, name, options, value = '', extra = '') {
  if (name === 'productId')
    options = options.filter(
      ([id]) =>
        !id || id === value || !['archived', 'trashed'].includes(get('product', id)?.catalogStatus),
    );
  return `<label>${label}<select name="${name}" ${extra}>${options.map(([v, t]) => `<option value="${h(v)}" ${String(v) === String(value) ? 'selected' : ''}>${h(t)}</option>`).join('')}</select></label>`;
}
function check(label, name, checked = false) {
  return `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${label}</label>`;
}
function badge(t, pending = false) {
  return `<span class="badge ${pending ? 'pending' : ''}">${h(t)}</span>`;
}
function table(head, rows) {
  return `<div class="table-wrap"><table><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function title(name, sub, action = '') {
  const titles = {
    customers: 'Clientes',
    products: 'Meus produtos',
    orders: 'Encomendas',
    calendar: 'Agenda',
    stock: 'Estoque e compras',
    finance: 'Finanças',
    settings: 'Configurações',
    intelligence: 'Inteligências',
  };
  return `<div class="page-title"><div><h1>${titles[route] || name}</h1><p>${sub}</p></div>${action}</div>`;
}
function photo(id, cls = 'product-image') {
  return id
    ? `<img class="${cls}" src="/api/assets/${h(id)}" alt="Foto cadastrada" loading="lazy">`
    : `<div class="${cls} no-image" aria-label="Sem foto cadastrada">◇</div>`;
}
function formStart(kind) {
  return `<form data-form="${kind}"><div class="form-error" role="alert"></div>`;
}
function formEnd(label = 'Salvar') {
  return `<div class="form-actions">${button('Voltar', 'close')}<button class="primary" type="submit">${label}</button></div></form>`;
}
function modal(name, content, context = {}) {
  stopCamera();
  const search = $('#search-results');
  if (search) search.hidden = true;
  $('#global-search')?.setAttribute('aria-expanded', 'false');
  modalContext = context;
  $('#dialog-content').innerHTML =
    `<div class="dialog-head"><h2 id="dialog-title">${name}</h2>${button('×', 'close', '', 'ghost')}</div>${content}`;
  dialog.classList.toggle('recipe-dialog', !!dialog.querySelector('[data-form=guided-recipe]'));
  refreshNumbers(dialog);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  updateWizardReview();
}
// Queue lives only in this dialog and is scoped to the authenticated user and company.
function costSelectionScope() {
  return state.me?.tenant?.id && state.me?.user?.id
    ? state.me.tenant.id + '|' + state.me.user.id
    : null;
}
function openCostSelectionQueue(ids, scope) {
  if (!scope || scope !== costSelectionScope() || !state.insights?.finance) return false;
  const remaining = pendingCostSelection(ids, state.data['financial-cost'] || []);
  if (!remaining.length) return false;
  const [next, ...rest] = remaining;
  modal('Incluir um custo',
    (rest.length ? `<p class="muted">Mais ${rest.length} gasto(s) após este.</p>` : '') +
      renderCostForm(null, next, pricingContext()),
    { costQueue: rest, costScope: scope });
  syncCostForm(dialog.querySelector('form'));
  return true;
}
function confirmCostQueueClose() {
  if (!Array.isArray(modalContext.costQueue)) return true;
  const form = dialog.querySelector('form[data-form="financial-cost"]');
  if (form?.dataset.submitting === 'true') {
    toast('Aguarde a confirmação deste registro.');
    return false;
  }
  return confirm(form?._command
    ? 'O envio ainda não foi confirmado. Encerrar esta seleção? Confira os registros antes de tentar novamente.'
    : 'Encerrar a seleção? Os gastos já salvos permanecem. O preenchimento atual e os demais não ficarão salvos.');
}
function errorForm(form, e) {
  const node = form.querySelector('.form-error');
  node.textContent = e.message;
  node.classList.add('visible');
  node.setAttribute('tabindex', '-1');
  node.focus();
  node.scrollIntoView({ block: 'nearest' });
}
async function refresh() {
  const sequence = ++refreshSequence;
  const [me, data, ins, report, savedDrafts] = await Promise.all([
    api('/me'),
    api('/data'),
    api('/insights'),
    api('/analytics'),
    api('/drafts'),
  ]);
  if (sequence !== refreshSequence) return;
  validateRuntimePayload(me, data, ins);
  analyticsCache.clear();
  analyticsLoading = '';
  analyticsError = '';
  analyticsCache.set(me.tenant.id + '||', report);
  state = { me, data, insights: ins, analytics: report, drafts: savedDrafts };
  if (pricingMemory?.tenantId !== me.tenant.id || pricingMemory?.userId !== me.user.id)
    pricingMemory = null;
  else if (pricingMemory) pricingMemory.result = null;
  financeCache.clear();
  financeLoading = '';
  financeError = '';
  if (ins.finance?.dashboard)
    financeCache.set(
      me.tenant.id + '|' + ins.finance.dashboard.period.month,
      ins.finance.dashboard,
    );
  render();
}
const nav = [
  ['home', '⌂', 'Visão geral'],
  ['orders', '▤', 'Encomendas'],
  ['customers', '♧', 'Clientes'],
  ['calendar', '▦', 'Agenda'],
  ['products', '◈', 'Produtos e receitas'],
  ['stock', '▥', 'Estoque e compras'],
  ['production', '◷', 'Produção'],
  ['finance', '↗', 'Financeiro'],
  ['intelligence', '✳', 'Inteligências'],
  ['settings', '⚙', 'Minha empresa'],
];
function render() {
  if (!state.me) return renderAuth();
  const current = readRoute(location.hash);
  route = current.name;
  routeParams = current.params;
  if (route === 'production') {
    view.productionTab = ['plan', 'runs', 'recipes', 'history'].includes(routeParams.get('tab'))
      ? routeParams.get('tab')
      : 'plan';
    view.productionScope = ['today', 'tomorrow', 'all'].includes(routeParams.get('scope'))
      ? routeParams.get('scope')
      : 'tomorrow';
  }
  if (route.startsWith('future-')) {
    renderShell(futurePage(Number(route.split('-')[1])));
    return;
  }
  let page;
  switch (route) {
    case 'import-sheet':
      page = sheetImportPage(sheetContext());
      break;
    case 'analytics':
      page = analyticsPage();
      break;
    case 'sales':
    case 'result':
    case 'cost':
    case 'order':
    case 'allocated':
      page = renderDetail(uiContext(), route);
      break;
    case 'home':
      page = home();
      break;
    case 'customers':
      page = customers();
      break;
    case 'products':
      page = products();
      break;
    case 'recipes':
      page =
        title(
          'Receitas',
          'Ingredientes, rendimento e custos. Uma receita, várias decisões.',
          ['owner', 'manager', 'operator'].includes(state.me.role)
            ? button('Cadastrar receita', 'guided-recipe', '', 'primary')
            : '',
        ) +
        importedDrafts(sheetContext()) +
        recipesContent();
      break;
    case 'orders':
      page = orders();
      break;
    case 'calendar':
      page = calendar();
      break;
    case 'stock':
      page = stock();
      break;
    case 'production':
      page = production();
      break;
    case 'finance':
      page = finance();
      break;
    case 'intelligence':
      page = intelligence();
      break;
    case 'settings':
      page = settings();
      break;
    default:
      page = route.startsWith('int-')
        ? intPage(Number(route.slice(4)))
        : empty('Página não encontrada');
  }
  if (
    ['stock', 'production', 'recipes', 'products', 'settings'].includes(route) &&
    routeParams.has('returnTo')
  )
    page =
      `<a class="text-link" href="${h(returnHref(routeParams.get('returnTo')))}">← Voltar à consulta anterior</a>` +
      page;
  renderShell(page);
  if (route === 'import-sheet' && ['owner', 'manager'].includes(state.me.role))
    refreshSheetHistory(sheetContext()).catch((e) => toast(e.message));
}
function renderShell(content) {
  if (publicEnvironment.onlineTest)
    content =
      '<div class="demo-banner"><strong>Teste privado na nuvem</strong><span>Use apenas dados fictícios. Dados salvos na nuvem, independentes deste computador. Ainda não homologado para dados reais.</span></div>' +
      content;
  root.innerHTML = renderFrame(uiContext(), content) + '<div id="assistant-root"></div>';
  restorePricing();
  refreshNumbers(root);
  const simple = document.querySelector('[data-form="financial-simple"]');
  if (simple) startSimple(simple);
  const companyFinance = document.querySelector('[data-form=company-finance]');
  if (companyFinance) syncFinanceFields(companyFinance);
  const pricing = document.querySelector('.finance-calculator [data-form="financial-simulate"]');
  if (pricing) {
    syncFinanceFields(pricing);
    scheduleFinancePreview(pricing);
  }
  updateAssistant();
  document.title = ($('#main h1')?.textContent || 'Seu negócio, em ordem') + ' | DoceGestão';
  renderedRoute = currentViewHref();
  requestAnimationFrame(() => {
    updateSearch();
    focusDetailSection();
  });
}
function focusDetailSection() {
  const section = routeParams.get('section'),
    target =
      (route === 'finance' &&
        ['receipts', 'expenses', 'balance', 'simulator', 'result', 'costs', 'goals'].includes(
          section,
        )) ||
      (route === 'settings' && ['assistant', 'devices', 'finance-settings'].includes(section))
        ? document.getElementById(section)
        : null;
  if (!target) return false;
  for (let p = target.parentElement; p; p = p.parentElement)
    if (p.tagName === 'DETAILS') p.open = true;
  if (target.tagName === 'DETAILS') target.open = true;
  target.scrollIntoView({ block: 'start' });
  target.querySelector('h2')?.focus({ preventScroll: true });
  return true;
}
function home() {
  return renderHome(uiContext());
}
async function runSetupTask(task) {
  if (['guided-recipe', 'recipe'].includes(task.action)) {
    await recipeForm(task.entityId);
    const form = dialog.querySelector('form[data-wizard]');
    const rec = state.data.recipe
      .filter((r) => r.productId === task.entityId)
      .sort((a, b) => b.number - a.number)[0];
    if (task.id === 'costs' && form && (task.action === 'recipe' || rec?.preparation))
      wizardShow(form, 1);
    return;
  }
  if (task.action === 'product') {
    await openFlow(productFlow(flowContext(), task.entityId));
    if (task.id === 'pricing') dialog.querySelector('[name=price]')?.focus();
    return;
  }
  if (task.action === 'customer') return customerForm(task.entityId);
  if (task.action === 'order') return orderForm();
  if (task.action === 'receive') return receiveForm(task.entityId);
}
function analyticsPage() {
  const p = periodValues(routeParams),
    key = state.me.tenant.id + '|' + p.from + '|' + p.to,
    report = analyticsCache.get(key);
  if (report) return renderAnalytics(uiContext(), report);
  if (analyticsLoading !== key && !analyticsError) {
    analyticsLoading = key;
    const account = state.me;
    api('/analytics?' + new URLSearchParams(p))
      .then((out) => {
        if (state.me !== account || analyticsLoading !== key) return;
        analyticsCache.set(key, out);
        analyticsLoading = '';
        if (route === 'analytics') render();
      })
      .catch((e) => {
        if (state.me !== account || analyticsLoading !== key) return;
        analyticsError = e.message;
        analyticsLoading = '';
        if (route === 'analytics') render();
      });
  }
  return `<div class="page-title"><div><h1>Painel de análises</h1><p>${analyticsError ? h(analyticsError) : 'Organizando os dados deste período…'}</p></div></div><section class="card">${analyticsError ? button('Tentar novamente', 'analytics-retry', '', 'primary') : '<p role="status">Carregando o painel de análises.</p>'}<a class="button secondary" href="#analytics">Últimos 30 dias</a></section>`;
}
function assistantStorageKey() {
  return 'dg-seen:' + state.me.user.id + ':' + state.me.tenant.id;
}
function seenAlerts() {
  const key = assistantStorageKey();
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.slice(-100) : [];
  } catch {
    return assistantSeenMemory.get(key) || [];
  }
}
function markAlertsSeen() {
  const key = assistantStorageKey(),
    ids = [...new Set([...seenAlerts(), ...state.insights.alerts.map(alertKey)])].slice(-100);
  assistantSeenMemory.set(key, ids);
  try {
    sessionStorage.setItem(key, JSON.stringify(ids));
  } catch {}
}
function presentedAlerts() {
  const key = assistantStorageKey() + ':shown';
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.slice(-100) : [];
  } catch {
    return assistantSeenMemory.get(key) || [];
  }
}
function markAlertsPresented() {
  const key = assistantStorageKey() + ':shown',
    ids = [...new Set([...presentedAlerts(), ...state.insights.alerts.map(alertKey)])].slice(-100);
  assistantSeenMemory.set(key, ids);
  try {
    sessionStorage.setItem(key, JSON.stringify(ids));
  } catch {}
}
function updateAssistant() {
  const container = $('#assistant-root');
  if (!container || !state.me) return;
  container.innerHTML = renderAssistant(uiContext(), {
    seen: seenAlerts(),
    invitation: assistantInvitation,
    panel: assistantPanel,
  });
  clearTimeout(assistantTimer);
  if (
    !assistantPanel &&
    !assistantInvitation &&
    state.me.preferences?.assistantEnabled !== false &&
    state.me.preferences?.popups !== false &&
    unreadAlerts(state.insights.alerts, seenAlerts()).length &&
    unreadAlerts(state.insights.alerts, presentedAlerts()).length &&
    route !== 'settings' &&
    !route.startsWith('future-')
  ) {
    assistantTimer = setTimeout(() => {
      if (
        !state.me ||
        dialog.open ||
        document.hidden ||
        document.activeElement?.closest('form') ||
        assistantPanel
      )
        return;
      assistantInvitation = true;
      markAlertsPresented();
      updateAssistant();
    }, 2500);
  }
}
async function refreshNoticeContext() {
  const account = state.me;
  const tenant = state.me?.tenant.id;
  if (!tenant) return;
  const [data, insights, report] = await Promise.all([
    api('/data'),
    api('/insights'),
    api('/analytics'),
  ]);
  if (state.me !== account) return;
  state.data = data;
  state.insights = insights;
  state.analytics = report;
  analyticsCache.clear();
  analyticsCache.set(tenant + '||', report);
  noticesDirty = false;
}
async function pollNotices() {
  if (
    !state.me ||
    document.hidden ||
    dialog.open ||
    document.activeElement?.closest('form') ||
    noticesLoading
  )
    return;
  const account = state.me;
  noticesLoading = true;
  try {
    const out = await api('/notifications');
    if (state.me !== account) return;
    if (out.alerts.map(alertKey).join('|') !== state.insights.alerts.map(alertKey).join('|')) {
      state.insights.alerts = out.alerts;
      noticesDirty = true;
      updateAssistant();
    }
  } catch (e) {
    if (e.status === 401 && state.me === account) {
      refreshSequence++;
      state = { me: null, data: {}, insights: null };
      clearTimeout(assistantTimer);
      assistantPanel = false;
      assistantInvitation = false;
      analyticsCache.clear();
      drafts.clear();
      renderAuth();
    }
  } finally {
    noticesLoading = false;
  }
}
setInterval(pollNotices, 60000);
function stopCamera() {
  cameraRequest++;
  cameraStream?.getTracks().forEach((t) => t.stop());
  cameraStream = null;
}
function deviceSettings() {
  const contactsSupported = Boolean(navigator.contacts?.select) && window.isSecureContext;
  return `<section class="card" id="devices"><h2 tabindex="-1">Celular, câmera e agenda</h2><p class="muted">Você escolhe quando usar cada recurso. O navegador pede autorização no momento do uso.</p><div class="device-option"><span class="metric-icon tone-lavender">${icon('camera')}</span><div><h3>Câmera</h3><p>Fotografe produtos, notas e sua personagem. Escolher um arquivo continua disponível.</p><button class="secondary small" data-action="camera-start">Verificar minha câmera</button></div></div><div class="device-option"><span class="metric-icon tone-green">${icon('users')}</span><div><h3>Agenda de contatos</h3><p>${contactsSupported ? 'Seletor de contatos disponível neste navegador.' : 'Este navegador não oferece o seletor de contatos. Você pode importar um arquivo .vcf.'}</p><button class="secondary small" data-action="contacts-import">Escolher possíveis clientes</button></div></div><div class="device-option"><span class="metric-icon tone-peach">${icon('calendar')}</span><div><h3>Calendário do telefone</h3><p>Abra uma encomenda e use “Adicionar à agenda do celular”. O arquivo .ics será aberto pelo aplicativo escolhido.</p><a class="button secondary small" href="#calendar">Ver agenda de encomendas</a></div></div><p class="small-note muted">No celular, câmera e contatos dependem de navegador compatível e endereço HTTPS. O endereço local deste computador ainda não pode ser aberto em outro aparelho.</p></section>`;
}
function contactsImport() {
  contactCandidates = [];
  const supported = Boolean(navigator.contacts?.select) && window.isSecureContext;
  modal(
    'Trazer contatos para possíveis clientes',
    `<p class="muted">Escolha apenas os contatos que pretende atender. Você revisará nome e telefone antes de salvar. Nenhuma mensagem será enviada.</p><div class="actions"><button class="primary" data-action="contacts-pick" ${supported ? '' : 'disabled'}>Selecionar na agenda do celular</button></div>${!supported ? '<p class="notice">O seletor de contatos não está disponível aqui. Exporte contatos selecionados em .vcf no seu telefone e escolha o arquivo abaixo.</p>' : ''}<label>Arquivo de contatos · vCard UTF-8, até 1 MB<input id="contacts-file" type="file" accept=".vcf,text/vcard,text/x-vcard"></label><p class="small-note muted">A prévia é lida no aparelho. Só nome e telefone dos contatos marcados serão salvos nesta empresa. Importar não autoriza ofertas ou campanhas.</p><div id="contacts-preview"></div>`,
  );
}
function contactsPreview(contacts) {
  contactCandidates = prepareContacts(contacts, state.data.customer);
  $('#contacts-preview').innerHTML =
    `<form data-form="contacts-review"><div class="form-error" role="alert"></div><h3>${contactCandidates.length} contatos para conferir</h3><p class="muted">Marque até 100. Usamos o primeiro telefone de cada contato; confira o número. Repetidos ou inválidos ficam fora.</p><div class="contact-preview-list">${contactCandidates.map((c) => `<label class="contact-choice"><input type="checkbox" name="contact" value="${c.index}" ${c.reason ? 'disabled' : ''}><span><strong>${h(c.name || 'Sem nome')}</strong><small>${h(c.phone || 'Sem telefone')}</small>${c.reason ? `<small class="contact-reason">${h(c.reason)}</small>` : ''}</span></label>`).join('')}</div><label class="check"><input type="checkbox" name="reviewed" required>Revisei e quero salvar os contatos marcados nesta empresa</label><div class="form-actions">${button('Cancelar', 'close')}<button type="submit" class="primary">Importar os selecionados</button></div></form>`;
}
function customers() {
  return (
    title(
      'Pessoas que adoçam seu negócio.',
      'Cadastro simples. Histórico conectado às encomendas.',
      `<div class="actions">${button('Trazer da agenda', 'contacts-import', '', 'secondary')}${button('+ Novo cliente', 'customer', '', 'primary')}</div>`,
    ) +
    `<input class="search" id="customer-search" placeholder="Buscar nome ou telefone" aria-label="Buscar cliente"><section class="card" id="customer-list">${customerList('')}</section>`
  );
}
function customerList(query) {
  const cs = state.data.customer.filter((c) =>
    (c.name + ' ' + c.phone).toLowerCase().includes(query.toLowerCase()),
  );
  return cs.length
    ? cs
        .map((c) => {
          const metric = state.insights.clients.find((x) => x.customerId === c.id);
          return `<div class="row"><div><strong>${h(c.name)}</strong><p>${h(c.phone || 'Telefone pode ser informado depois')} · ${metric?.deliveredOrders || 0} compras entregues</p></div><div class="actions">${button('Ver ficha', 'customer-detail', c.id, 'small')}${button('Editar', 'customer', c.id, 'small ghost')}</div></div>`;
        })
        .join('')
    : empty('Nenhum cliente por aqui', 'Cadastre nome e, quando precisar conversar, WhatsApp.');
}
function products() {
  const active = state.data.product.filter(
    (p) => !['archived', 'trashed'].includes(p.catalogStatus),
  );
  const delivered = new Map();
  for (const o of state.data.order.filter((o) => o.status === 'delivered'))
    for (const i of o.items)
      delivered.set(i.productId, (delivered.get(i.productId) || 0) + i.quantity);
  const maximum = Math.max(1, ...active.map((p) => delivered.get(p.id) || 0));
  const admin = ['owner', 'manager'].includes(state.me.role);
  const smallIcon = (name, action, p, label) =>
    `<button type="button" class="catalog-icon ghost" data-action="${action}" data-id="${h(p.id)}" title="${h(label)}" aria-label="${h(label + ' · ' + p.name)}">${icon(name)}</button>`;
  return (
    title(
      'Seu catálogo, com a sua cara.',
      'Fotos reais, preços e receitas que contam a mesma história.',
      button('+ Novo produto', 'product', '', 'primary') +
        (admin ? button('Arquivados e lixeira', 'catalog-bin', '', 'small ghost') : ''),
    ) +
    `<div class="grid product-grid">${
      active
        .map((p) => {
          const c = state.insights.costs.find((x) => x.productId === p.id);
          const sold = delivered.get(p.id) || 0;
          return `<article class="card product-card">${photo(p.photoId)}<h3>${h(p.name)}</h3><div class="price">${cash(p.price)}</div><p class="muted">${c?.cost ? `Custo conhecido: ${cash(c.preparation?.unit ?? c.cost.unit)} · ${h(c.preparation?.state === 'partial' ? 'parcial' : c.preparation?.state === 'estimated' ? 'aproximado' : c.cost.state)}` : 'Receita e custos ainda não informados'}</p><div class="catalog-sales"><span>${sold} un. entregues <small>· todos os registros</small></span><meter min="0" max="${maximum}" value="${sold}" aria-label="Unidades entregues de ${h(p.name)}">${sold}</meter></div><div class="actions catalog-actions"><a class="catalog-icon button ghost" href="${h(routeHref('cost', { product: p.id, returnTo: '#products' }))}" title="Ver custo" aria-label="Ver custo de ${h(p.name)}">${icon('receipt')}</a>${smallIcon('trend', 'product-pricing', p, 'Preço e margem')}${smallIcon('edit', 'product', p, 'Editar')}${admin ? smallIcon('trash', 'product-remove', p, 'Excluir ou arquivar') : ''}</div></article>`;
        })
        .join('') ||
      `<div class="card full">${empty('O primeiro doce começa aqui', 'Adicione um produto e uma foto feita por você.')}</div>`
    }</div>`
  );
}
function orderRows(os) {
  return os.length
    ? os
        .map(
          (o) =>
            `<div class="row"><div><strong>${h(get('customer', o.customerId)?.name || 'Cliente')}</strong><p>${h(o.items.map((i) => `${i.quantity} × ${i.name}`).join(', '))}</p><p>${date(o.dueAt)} · ${cash(o.total)}</p></div><div>${badge(status(o.status), o.status === 'open')}<div class="actions">${orderViewLink(o.id)}</div></div></div>`,
        )
        .join('')
    : empty('Tudo tranquilo por aqui', 'Suas próximas encomendas aparecerão neste espaço.');
}
function orders() {
  const period = periodValues(routeParams),
    filter = ['all', 'active', 'open', 'accepted', 'delivered', 'cancelled', 'receivable'].includes(
      routeParams.get('status'),
    )
      ? routeParams.get('status')
      : 'all',
    orders = selectOrders(state.data.order, { ...period, status: filter }),
    isFiltered = filter !== 'all' || period.from || period.to,
    origin = returnHref(routeParams.get('returnTo'), '#home');
  return (
    title(
      'Cada encomenda, bem cuidada.',
      'Resumo, confirmação, produção, entrega e pagamento têm registros próprios.',
      button('+ Nova encomenda', 'order', '', 'primary'),
    ) +
    `<section class="card"><form data-form="order-filter" class="detail-filter">${select(
      'Mostrar encomendas',
      'status',
      [
        ['all', 'Todas'],
        ['receivable', 'Com valor a receber'],
        ['active', 'Em aberto · registradas e aceitas'],
        ['open', 'Aguardando aceite'],
        ['accepted', 'Aceitas para atendimento'],
        ['delivered', 'Entregues'],
        ['cancelled', 'Canceladas'],
      ],
      filter,
    )}${field('Prazo a partir de', 'from', period.from, 'date')}${field('Prazo até', 'to', period.to, 'date')}<button type="submit" class="secondary">Aplicar filtros</button><a class="text-link" href="#orders">Limpar filtros</a><div class="form-error" role="alert"></div></form><div class="section-head"><h2>${orders.length} ${orders.length === 1 ? 'encomenda' : 'encomendas'} ${isFiltered ? 'nesta seleção' : orders.length === 1 ? 'registrada' : 'registradas'}</h2>${isFiltered || origin !== '#home' ? `<a href="${h(origin)}" class="text-link">${origin === '#home' ? 'Voltar ao painel' : 'Voltar à consulta anterior'}</a>` : ''}</div>${orders.length ? orderRows(orders) : empty('Nenhuma encomenda nesta seleção', isFiltered ? 'Ajuste os filtros ou consulte todos os registros.' : 'Cadastre uma encomenda para acompanhar o prazo e os próximos passos.')}</section>`
  );
}
function calendar() {
  const os = state.data.order
    .filter((o) => o.status !== 'cancelled')
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return (
    title('Sua agenda de encomendas.', 'Horários de Brasília · America/Sao_Paulo') +
    `<div class="notice">O arquivo .ics adiciona o compromisso ao calendário escolhido. Alterações precisam ser importadas manualmente; não há sincronização automática.</div><section class="card">${os.map((o) => `<div class="row"><div><strong>${date(o.dueAt)}</strong><p>${h(get('customer', o.customerId)?.name)} · ${h(o.mode === 'delivery' ? 'Entrega' : 'Retirada')} · ${h(status(o.status))}</p></div><div class="actions"><a href="/api/orders/${o.id}/calendar.ics" download>Adicionar ao calendário</a>${orderViewLink(o.id, 'Ver encomenda', 'button small')}</div></div>`).join('') || empty('Agenda livre')}</section>${state.data.reminder.length ? `<section class="card"><h2>Lembretes internos</h2>${state.data.reminder.map((r) => `<div class="row"><span>${h(r.date)} · ${h(r.reason)}</span>${badge('Adiado', true)}</div>`).join('')}</section>` : ''}`
  );
}
function stock() {
  return (
    title(
      'O que entra, o que está disponível.',
      'Nota registrada e mercadoria recebida são etapas diferentes.',
      `<div class="actions">${button('+ Ingrediente', 'ingredient')}${button('+ Compra / nota', 'purchase', '', 'primary')}</div>`,
    ) +
    `<div class="grid two"><section class="card"><h2>Ingredientes e embalagens</h2>${
      state.data.ingredient
        .map((i) => {
          const lots = state.data.lot.filter(
            (l) => l.ingredientId === i.id && l.expires >= localDay() && l.status === 'available',
          );
          return `<div class="row"><div><strong>${h(i.name)}</strong><p>${lots.reduce((s, l) => s + l.amount, 0) / 1000} ${i.unit} aptos hoje</p></div>${button('Corrigir cadastro', 'ingredient', i.id, 'small ghost')}</div>`;
        })
        .join('') ||
      empty('Cadastre seus ingredientes', 'Nome com variante e unidade-base: g, ml ou un.')
    }</section><section class="card"><h2>Compras registradas</h2>${state.data.purchase.map((p) => `<div class="row"><div><strong>${h(p.supplier)}</strong><p>${h(p.date)} · ${h(p.documentKey)}</p>${badge(p.status === 'received' ? 'Recebida' : p.status === 'partial' ? 'Recebida em parte' : 'Aguardando recebimento', p.status !== 'received')}</div>${p.status !== 'received' ? button('Receber', 'receive', p.id, 'small') : ''}</div>`).join('') || empty('Nenhuma compra registrada')}</section></div><section class="card"><h2>Lotes de ingredientes</h2>${
      state.data.lot.length
        ? table(
            ['Ingrediente / lote', 'Saldo', 'Validade', ''],
            state.data.lot.map(
              (l) =>
                `<tr><td>${h(get('ingredient', l.ingredientId)?.name)}<p>${h(l.batch)}</p></td><td>${l.amount / 1000} ${h(get('ingredient', l.ingredientId)?.unit)}</td><td>${h(l.expires)} ${l.expires < localDay() ? badge('Vencido — bloqueado', true) : ''}</td><td>${l.amount ? button('Registrar perda', 'loss', l.id, 'small ghost') : ''}</td></tr>`,
            ),
          )
        : empty('Sem lotes', 'Confirme o recebimento físico para criar o primeiro lote.')
    }</section>`
  );
}
function production() {
  return renderProduction(uiContext());
}
const pricingContext = (productId = routeParams.get('product') || '') => ({
  state,
  h,
  cash,
  field,
  select,
  check,
  formStart,
  formEnd,
  productId,
  hiddenMoney: state.me.preferences?.hideMoney,
  expanded: route === 'int-9' || routeParams.get('section') === 'simulator',
});
function finance() {
  if (!state.insights.finance)
    return title('Finanças', 'Seu perfil não permite gerenciar finanças.');
  const month =
    routeParams.get('month') ||
    state.insights.finance.dashboard?.period.month ||
    localDay().slice(0, 7);
  const key = state.me.tenant.id + '|' + month;
  const d = financeCache.get(key);
  if (!d && financeLoading !== key && !financeError) {
    financeLoading = key;
    const tenant = state.me.tenant.id;
    api('/finance/dashboard?month=' + encodeURIComponent(month))
      .then((result) => {
        if (state.me?.tenant.id !== tenant || financeLoading !== key) return;
        financeCache.set(key, result);
        financeLoading = '';
        if (route === 'finance') render();
      })
      .catch((e) => {
        if (state.me?.tenant.id !== tenant || financeLoading !== key) return;
        financeLoading = '';
        financeError = e.message;
        if (route === 'finance') render();
      });
  }
  return (
    renderFinanceHeading(month, pricingContext()) +
    (routeParams.has('returnTo')
      ? '<a class="text-link" href="' +
        h(returnHref(routeParams.get('returnTo'))) +
        '">Voltar à consulta anterior</a>'
      : '') +
    (d
      ? renderFinanceDashboard(d, {
          ...pricingContext(),
          hiddenMoney: state.me.preferences?.hideMoney,
          button,
          metric,
          date,
          orderViewLink,
          empty,
          renderPricingForm,
          pricingContext,
          month,
          productId:
            routeParams.get('product') ||
            (pricingMemory?.tenantId === state.me.tenant.id &&
            pricingMemory?.userId === state.me.user.id
              ? pricingMemory.values.find((v) => v.name === 'productId')?.value
              : '') ||
            state.data.product.find((p) => state.data.recipe.some((r) => r.productId === p.id))
              ?.id ||
            state.data.product[0]?.id ||
            '',
        })
      : '<section class="card" role="status">' +
        h(financeError || 'Consultando os registros deste mês…') +
        '<a href="#finance">Voltar ao mês atual</a></section>')
  );
}

function intelligence() {
  return (
    title(
      'Inteligência que você consegue conferir.',
      'Regras e fontes visíveis. Nenhuma alteração acontece por recomendação automática.',
    ) +
    `<div class="grid module-grid">${state.insights.activeModules.map((t, i) => `<a class="card module" href="#int-${i + 1}"><span class="number">INT-${String(i + 1).padStart(2, '0')} ↗</span><h3>${h(t)}</h3><p>${['XML e revisão manual; foto com OCR local assistido.', 'Pedidos, receitas e estoque apto em uma lista.', 'Compare preços históricos de itens equivalentes.', 'Confira saldos, vencimentos e riscos.', 'Fornadas necessárias e ingredientes limitantes.', 'Ingredientes, rendimento e energia com limites claros.', 'Impacto dos custos na contribuição por unidade.', 'Resultados observados das entregas registradas.', 'Calcule o efeito sem mudar seu catálogo.', 'Uma prioridade com fato, impacto e explicação.'][i]}</p>${badge('Disponível localmente')}</a>`).join('')}</div>`
  );
}
function futurePage(i) {
  const f = state.insights.futureModules[i];
  if (!f) return empty('Página não encontrada');
  return `<section class="card soon-page"><span class="badge soon">EM BREVE</span><h1>${h(f[0])}</h1><p class="muted">No futuro, será possível: ${h(f[1])}</p><p class="muted">Esta funcionalidade ainda não está disponível.</p></section>`;
}
function shoppingTable() {
  const list = state.insights.shopping;
  return list.length
    ? table(
        ['Ingrediente', 'Necessário', 'Apto alocado', 'Falta'],
        list.map(
          (l) =>
            `<tr><td>${h(l.name)}</td><td>${l.required / 1000} ${l.unit}</td><td>${l.available / 1000} ${l.unit}</td><td>${l.missing / 1000} ${l.unit}</td></tr>`,
        ),
      )
    : empty('Sem necessidade calculada', 'Aceite pedidos e vincule receitas aos produtos.');
}
function planTable() {
  const plans = state.insights.plans;
  return plans.length
    ? table(
        ['Produto / pedido', 'Necessidade', 'Pode preparar', 'Situação'],
        plans.map(
          (p) =>
            `<tr><td>${h(p.product)}<p>${date(p.dueAt)}</p></td><td>${p.units} unidades · ${p.batches ?? '—'} fornadas</td><td>${p.possibleBatches ?? '—'} fornadas</td><td>${h(p.state)}<p>${h(p.shortages?.join(', '))}</p></td></tr>`,
        ),
      )
    : empty('Nenhum pedido aceito para planejar');
}
function costCard(c) {
  return `<article class="card"><h3>${h(c.name)}</h3>${c.cost ? `<p>Custo de referência: <strong>${cash(c.cost.unit)} / unidade</strong> · ${cash(c.cost.total)} / fornada</p>${badge(c.cost.state, c.cost.state === 'INCOMPLETO')}<p class="muted">${c.cost.missing.length ? 'Falta conferir: ' + h(c.cost.missing.join(', ')) : 'Componentes informados. Confira taxas e demais custos antes de decidir.'}</p><details class="cost-detail"><summary>Por quê? · receita v${c.cost.recipeNumber}</summary>${c.cost.components.map((x) => `<p>${h(x.name)} · ${x.amount / 1000} ${x.unit}: ${cash(x.cost)} · compra ${h(x.date)}</p>`).join('')}<p>${h(c.cost.formula)}</p></details>${button('Revisar receita', 'recipe', c.productId, 'small')}` : empty('Falta cadastrar a receita')}${c.cost ? '' : button('Cadastrar receita', 'recipe', c.productId, 'small')}</article>`;
}
function alertCard(a) {
  return `<article class="card"><div class="eyebrow">${h(a.kind === 'expired' ? 'Atenção à segurança' : 'Próximo passo')}</div><h3>${h(a.fact)}</h3><p class="muted">${h(a.impact)}</p><div class="actions">${button(h(a.action), 'navigate', a.route, 'primary small')}${button('Corrigir origem', 'navigate', a.route, 'small')}${button('Adiar', 'defer', a.entityId, 'small ghost')}</div><details class="cost-detail"><summary>Por quê?</summary><p>${h(a.why)}</p><p class="break">Fonte: ${h(typeof a.source === 'string' ? a.source : JSON.stringify(a.source))}</p></details></article>`;
}
function intPage(n) {
  const s = state.insights;
  const t = title(
    h(s.activeModules[n - 1] || 'Inteligências'),
    'Cálculos locais baseados nos registros. Revise antes de agir.',
  );
  switch (n) {
    case 1:
      return (
        t +
        `<div class="grid two"><section class="card"><h2>Uma compra, várias formas de começar</h2><p class="muted">XML e OCR preenchem uma revisão. Você confirma classificação, quantidade útil e valor; o recebimento vem depois.</p><div class="quick">${button('Importar XML ou digitar compra', 'purchase', '', 'primary')}${button('Ler foto com OCR local', 'ocr')}</div><div class="notice">A foto não é enviada ao Gemini. O reconhecimento pode errar e pode ficar indisponível; entrada manual sempre disponível. QR fiscal e consulta de SEFAZ ainda não implementados.</div></section><section class="card"><h2>Conferência obrigatória</h2><p class="muted">Itens pessoais não entram no estoque. Use ingredientes equivalentes e valores já conferidos, com descontos e frete rateados quando cabíveis.</p><a href="#stock">Ver compras registradas →</a></section></div>`
      );
    case 2:
      return (
        t +
        `<section class="card">${shoppingTable()}<details class="cost-detail"><summary>Por quê?</summary><p>${h(s.formula)}</p><p>O rascunho não compra nem recebe mercadoria. Recalcule após mudanças no estoque ou nos pedidos.</p></details></section>`
      );
    case 3:
      return (
        t +
        `<section class="card">${
          s.prices.some((p) => p.last)
            ? table(
                ['Ingrediente equivalente', 'Último preço', 'Menor histórico', 'Compra anterior'],
                s.prices
                  .filter((p) => p.last)
                  .map(
                    (p) =>
                      `<tr><td>${h(p.name)}<p>HISTÓRICO — não é oferta atual</p></td><td>${cash(p.last.perThousandBase)}/${h({ g: 'kg', ml: 'L', un: '1000 un.' }[p.unit])}<p>${h(p.last.supplier)} · ${h(p.last.date)}</p></td><td>${cash(p.lowest.perThousandBase)}/${h({ g: 'kg', ml: 'L', un: '1000 un.' }[p.unit])}<p>${h(p.lowest.supplier)} · ${h(p.lowest.date)}</p></td><td>${p.previous ? `${cash(p.previous.perThousandBase)}/${h({ g: 'kg', ml: 'L', un: '1000 un.' }[p.unit])}<p>${h(p.previous.supplier)} · ${h(p.previous.date)}</p>${p.last.comparisonToPrevious > 0 ? badge('Aumentou desde a compra anterior', true) : ''}` : 'Sem observação anterior'}</td></tr>`,
                  ),
              )
            : empty('Ainda não há preços registrados')
        }<div class="notice">Compare apenas o mesmo ingrediente/variante. Preço exibido por kg/L/1000 un.; comparação usa quantidades e totais originais. Duas compras não definem preço habitual.</div></section>`
      );
    case 4:
      return (
        t +
        `<div class="grid">${
          s.alerts
            .filter((a) => ['expired', 'expiry', 'shortage', 'minimum'].includes(a.kind))
            .map(alertCard)
            .join('') ||
          empty(
            'Sem alertas com os dados atuais',
            'Isso não substitui conferir a qualidade e as condições reais dos produtos.',
          )
        }</div>`
      );
    case 5:
      return (
        t +
        `<section class="card">${planTable()}<div class="notice">A quantidade disponível considera validade na data do pedido. O plano não verifica horas de equipamento ou capacidade de mão de obra nesta versão. Registre apenas o que foi efetivamente produzido.</div>${button('Registrar produção realizada', 'produce', '', 'primary')}</section>`
      );
    case 6:
      return (
        t +
        `<div class="grid">${s.costs.map(costCard).join('') || empty('Cadastre produtos e receitas')}</div>`
      );
    case 7:
      return (
        t +
        `<section class="card">${
          s.margins.length
            ? table(
                ['Produto', 'Contribuição de referência', 'Efeito da mudança de compra', 'Estado'],
                s.margins.map(
                  (m) =>
                    `<tr><td>${h(m.name)}</td><td>${m.cost ? `${cash(m.contribution)} · ${m.margin}%` : 'Sem receita'}</td><td>${m.deltaPerUnit === null ? 'Sem base' : cash(m.deltaPerUnit) + '/un'}<p>Comparação por ingrediente com a compra anterior; não reescreve custo realizado.</p></td><td>${badge(m.cost?.state || 'SEM DADOS', !m.cost || m.cost.state === 'INCOMPLETO')}${button('Revisar custo', 'recipe', m.productId, 'small ghost')}</td></tr>`,
                ),
              )
            : empty('Sem produtos')
        }<div class="notice">Contribuição usa os componentes conhecidos; não é lucro líquido. Custos futuros e realizados são distintos.</div></section>`
      );
    case 8:
      return (
        t +
        `<section class="card"><form data-form="period" class="filters">${field('De', 'from', '', 'date', 'required')}${field('Até', 'to', '', 'date', 'required')}<button class="primary" type="submit">Filtrar entregas</button><div class="form-error" role="alert"></div></form><div id="ranking">${ranking(s)}</div></section>`
      );
    case 9:
      if (state.insights.finance)
        return t + renderPricingForm(pricingContext(routeParams.get('product') || ''));
      return (
        t +
        `<section class="card">${formStart('simulate')}<div class="form-grid">${select(
          'Produto',
          'productId',
          s.costs.map((p) => [p.productId, p.name]),
          routeParams.get('product') || '',
        )}${field('Desconto (%)', 'discountPercent', 10, 'number', 'min="0" max="100" step="1" required')}</div><div class="form-actions"><button class="primary" type="submit">Simular sem alterar preço</button></div></form><div id="simulation"></div></section>`
      );
    case 10:
      return (
        t +
        `<div class="grid">${s.alerts[0] ? alertCard(s.alerts[0]) : `<section class="card">${empty('Comece pelos fatos', 'Registre compras, receitas e pedidos para receber uma orientação verificável.')}</section>`}${
          s.alerts.length > 1
            ? `<details class="card"><summary>Outros fatos para revisar (${s.alerts.length - 1})</summary>${s.alerts
                .slice(1)
                .map((a) => `<p>${h(a.fact)} <a href="#${a.route}">Revisar →</a></p>`)
                .join('')}</details>`
            : ''
        }</div>`
      );
    default:
      return empty('Página não encontrada');
  }
}
function ranking(s) {
  return s.ranking.length
    ? table(
        ['Produto', 'Entregue', 'Receita de produtos', 'Custo histórico', 'Contribuição'],
        s.ranking.map(
          (r) =>
            `<tr><td>${h(r.name)}</td><td>${r.quantity}</td><td>${cash(r.revenue)}</td><td>${cash(r.cost)}</td><td>${cash(r.contribution)} ${badge(r.state, r.state === 'INCOMPLETO')}</td></tr>`,
        ),
      ) +
        `<p class="muted">Entregas no período: ${h(s.period.from)} a ${h(s.period.to)}. Frete não entra na receita de produto; descontos rateados. Pago e entregue são distintos. Devoluções e estornos ainda não implementados.</p>`
    : empty(
        'Sem entregas para classificar',
        'Não há ranking inventado: registre produções e entregas reais.',
      );
}
function sheetContext() {
  return {
    state,
    h,
    cash,
    button,
    api,
    refresh,
    currentScope: () => `${state.me.tenant.id}:${state.me.user.id}`,
  };
}
function settings() {
  const m = state.me,
    t = m.tenant;
  return (
    title('Seu espaço, do seu jeito.', 'Perfil, identidade da empresa e pessoas autorizadas.') +
    `<div class="grid profile-grid">${['owner', 'manager'].includes(m.role) ? '<section class="card"><h2>Meus dados da planilha</h2><p>Traga cadastros e confira as informações que ainda faltam.</p><a class="button secondary" href="#import-sheet">Trazer meus dados</a></section>' : ''}${['owner', 'manager'].includes(m.role) ? renderCompanyFinance(pricingContext()) : ''}${renderAssistantSettings(uiContext())}${deviceSettings()}<section class="card"><h2>Meu perfil</h2>${formStart('profile')}<div class="fields">${field('Como podemos chamar você?', 'name', m.user.name, 'text', 'required maxlength="120"')}<p class="muted">E-mail de acesso: ${h(m.user.email)}</p></div><div class="form-actions"><button class="primary" type="submit">Salvar perfil</button></div></form></section><section class="card"><h2>Minha empresa</h2>${formStart('company')}<div class="fields">${field('Nome da empresa', 'name', t.name, 'text', 'required maxlength="120"')}${field('Nome de atendimento (pode ser depois)', 'displayName', t.displayName)}${field('WhatsApp do negócio · DDI, DDD e número', 'phone', t.phone || '', 'tel', 'placeholder="+5511999999999"')}<p class="muted">O número é uma referência comercial. Quem envia é a conta aberta no WhatsApp do dispositivo.</p>${check('Exibir número comercial no resumo do pedido', 'showPhone', t.showPhone)}<label>Logotipo · JPG, PNG ou WebP, até 5 MB<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"><span class="capture-hint">No celular, você pode escolher uma foto ou usar a câmera.</span></label>${t.logoId ? photo(t.logoId) : ''}<input type="hidden" name="logoId" value="${h(t.logoId || '')}"></div><div class="form-actions">${button('Testar WhatsApp', 'test-company-phone', '', 'small')}<button class="primary" type="submit">Salvar empresa</button></div></form></section><section class="card"><h2>Acessos da empresa</h2><p class="muted">Seu perfil: ${h(m.role)}. Proprietário gerencia acessos; gerente gerencia configurações e finanças; operador registra a operação; leitor consulta.</p>${
      m.role === 'owner'
        ? `${formStart('member')}<div class="fields">${field('E-mail da pessoa que já criou conta', 'email', '', 'email', 'required')}${select(
            'Permissão',
            'role',
            [
              ['viewer', 'Leitor'],
              ['operator', 'Operador'],
              ['manager', 'Gerente'],
            ],
          )}</div><div class="form-actions"><button type="submit">Conceder / alterar acesso</button></div></form>${button('Listar acessos', 'members', '', 'small')}`
        : ''
    }</section><section class="card"><h2>Organização e rastreabilidade</h2><p class="muted">Cada empresa possui registros próprios. A empresa ativa aparece no topo.</p>${button('Criar outra empresa', 'new-company')}${['owner', 'manager'].includes(m.role) ? button('Consultar auditoria', 'audit', '', 'small ghost') : ''}<div class="notice">Os dados locais contêm informações privadas. Backups e restauração são feitos pelas instruções do projeto. Não use dados reais antes da validação do piloto.</div></section></div>`
  );
}
function renderAdmission() {
  document.title = 'Liberar acesso | DoceGestão';
  root.innerHTML =
    '<main class="auth"><section class="auth-form"><img src="/brand.svg" alt="DoceGestão" width="58" height="58"><h1>Seu primeiro acesso</h1><p>Você entrou com ChatGPT. Informe o código recebido para criar seu espaço de teste.</p><form data-form="access-code"><div class="form-error" role="alert"></div><label>Código de acesso<input name="accessCode" type="password" required maxlength="128" autocomplete="off" autocapitalize="none" spellcheck="false"></label><label>Como quer começar?<select name="workspace"><option value="empty">Empresa vazia · cadastrar meus produtos</option><option value="demo">Demonstração · explorar dados fictícios</option></select></label><div class="form-actions"><button class="primary" type="submit">Liberar meu acesso</button></div></form><p class="muted">Seu espaço é separado das outras contas. Use apenas dados fictícios durante os testes.</p></section></main>';
}
function renderAuth() {
 if(publicEnvironment.sitesHosted){root.innerHTML='<main class="auth-form"><h1>DoceGestão na nuvem</h1><p>Teste privado. Use sua conta ChatGPT.</p><a class="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Entrar com ChatGPT</a></main>';return;}
  document.title = 'Entrar | DoceGestão';
  const isRegister = !publicEnvironment.onlineTest && authMode === 'register',
    forgot = !publicEnvironment.onlineTest && authMode === 'forgot',
    reset = !publicEnvironment.onlineTest && location.pathname === '/reset';
  root.innerHTML = `<div class="auth"><section class="auth-art"><a class="brand" href="/"><img src="/brand.svg" alt="">docegestão</a><div><div class="art-symbol" aria-hidden="true">✳</div><h1>Você cria.<br>A gente organiza.</h1><p>Seu braço direito para cuidar das encomendas, dos ingredientes e do próximo passo.</p></div><p class="tagline">CLAREZA PARA O SEU NEGÓCIO CRESCER.</p></section><main class="auth-form"><div class="eyebrow">Bem-vindo ao seu espaço</div><h1>${reset ? 'Uma nova senha.' : forgot ? 'Vamos recuperar seu acesso.' : isRegister ? 'Comece a organizar seu negócio.' : 'Seu negócio espera por você.'}</h1><p class="muted">${isRegister ? 'Só o essencial agora. O restante, no seu tempo.' : reset ? 'O link só pode ser usado uma vez.' : 'Entre para acompanhar suas encomendas e decisões.'}</p>${formStart(reset ? 'reset' : forgot ? 'forgot' : isRegister ? 'register' : 'login')}<div class="fields">${isRegister ? field('Seu nome', 'name', '', 'text', 'required autocomplete="name" maxlength="120"') + field('Nome da empresa', 'company', '', 'text', 'required maxlength="120"') : ''}${!reset ? field('E-mail', 'email', '', 'email', 'required autocomplete="email" maxlength="254"') : ''}${!forgot ? field('Senha · ao menos 12 caracteres', 'password', '', 'password', `required minlength="12" maxlength="128" autocomplete="${isRegister || reset ? 'new-password' : 'current-password'}"`) : ''}</div><button class="primary" type="submit">${reset ? 'Salvar nova senha' : forgot ? 'Recuperar acesso' : isRegister ? 'Criar conta e empresa' : 'Entrar'}</button></form><div class="auth-switch">${!reset ? `${isRegister ? 'Já tem conta?' : 'Ainda não tem conta?'} ${button(isRegister ? 'Entrar' : 'Criar conta', isRegister ? 'auth-login' : 'auth-register')}<br><br>${button('Esqueci minha senha', 'auth-forgot')}` : '<a href="/">Voltar para entrar</a>'}</div><div class="notice">VERSÃO LOCAL EM DESENVOLVIMENTO · Ainda não liberada para uso em produção. No modo local, mensagens de recuperação ficam na pasta data/mail.</div></main></div>`;
  if (publicEnvironment.onlineTest) {
    root.querySelector('.auth-switch').textContent =
      'Acesso fechado para testes. Use o e-mail e a senha fornecidos.';
    root.querySelector('.notice').textContent =
      'TESTE ONLINE TEMPORÁRIO · Use apenas dados fictícios. Depende do computador de testes ligado. Cadastro e recuperação de senha indisponíveis neste ambiente.';
  }
}

function recipesContent() {
  if (!state.data.product.length)
    return `<section class="card">${empty('Qual doce vamos preparar?', 'Comece pela receita. Produto, ingredientes e custo conhecido ficam ligados sem repetir informações.')}<div class="actions">${button(icon('plus') + ' Cadastrar receita', 'guided-recipe', '', 'primary')}</div></section>`;
  return `<div class="recipe-list">${state.data.product
    .filter((p) => p.kind !== 'resale' && !['archived', 'trashed'].includes(p.catalogStatus))
    .map((p) => {
      const rec = state.data.recipe
          .filter((r) => r.productId === p.id)
          .sort((a, b) => b.number - a.number)[0],
        cost = state.insights.costs.find((c) => c.productId === p.id)?.preparation;
      return `<article class="card recipe-card"><div class="section-head"><h3>${h(p.name)}</h3>${badge(rec ? 'Versão ' + rec.number : 'Receita pendente', !rec)}</div>${rec ? `<div class="recipe-facts"><span>${icon('box')} ${rec.lines.length} ingrediente(s)</span><span>${icon('chef')} Rende ${rec.yield} un.</span></div><div class="recipe-cost">${cost ? cash(cost.unit) : '—'} <small>/ unidade</small></div><p class="muted small-note">${cost?.missing.length ? 'Falta conferir: ' + h(cost.missing.join(', ')) : 'Custo de referência com os componentes informados.'}</p>` : `<p class="muted">Conte quanto usa de cada ingrediente e quantas unidades rende. O custo será calculado com suas compras.</p>`}<footer>${rec ? badge(cost?.state === 'partial' ? 'Custo parcial' : cost?.state === 'estimated' ? 'Custo aproximado' : 'Referência conferida', cost?.state === 'partial') : '<span class="soft-label">O que falta: ingredientes e rendimento</span>'}${rec ? button('Tempo', 'recipe-work', p.id, 'small ghost') : ''}${button(rec ? 'Revisar receita' : 'Montar receita', 'recipe', p.id, 'small ' + (rec ? '' : 'primary'))}</footer></article>`;
    })
    .join('')}</div>`;
}
function wizardForm(kind, steps, label) {
  let markup = `<form data-form="${kind}" data-wizard data-step-index="0" novalidate><div class="form-error" role="alert"></div><ol class="wizard-steps" aria-label="Etapas do formulário">${steps.map((s, i) => `<li class="${i === 0 ? 'current' : ''}" ${i === 0 ? 'aria-current="step"' : ''}><span>${i + 1}</span>${s.label}</li>`).join('')}</ol>${steps.map((s, i) => `<fieldset class="wizard-step" data-step="${i}" aria-labelledby="wizard-step-title-${i}" ${i ? 'hidden' : ''}><h3 id="wizard-step-title-${i}" tabindex="-1">${s.title}</h3><p class="muted">${s.hint || ''}</p>${s.content}</fieldset>`).join('')}<div class="wizard-footer"><span>${draftKinds.includes(kind) ? 'Seus dados continuam aqui ao voltar.' : 'Seus dados continuam aqui entre etapas. Se fechar, será preciso preencher novamente.'}</span><div class="actions">${button('Voltar', 'wizard-back', '', 'ghost')}${button('Continuar ' + icon('arrow'), 'wizard-next', '', 'primary')}<button type="submit" class="primary" hidden>${label}</button></div></div></form>`;
  if (kind === 'guided-recipe')
    markup = markup
      .replace('<form ', '<form class="recipe-smart-form" ')
      .replace('</ol>', '</ol><div class="prep-layout"><div class="prep-main">')
      .replace(
        '</form>',
        '</div><aside class="prep-summary" aria-label="Resumo de custo"><div data-live-summary aria-live="polite"><h3>Resumo de custo</h3><p>Informe os ingredientes e o rendimento para calcular.</p></div></aside></div></form>',
      );
  return markup;
}
function confirmUnsavedWizardClose(form) {
  return !form?.matches('[data-wizard]') || draftKinds.includes(form.dataset.form) ||
    confirm('Fechar sem registrar? O preenchimento desta tela não ficará salvo.');
}
function wizardShow(form, index, focus = true) {
  const steps = [...form.querySelectorAll('[data-step]')],
    n = Math.max(0, Math.min(index, steps.length - 1));
  form.dataset.stepIndex = n;
  steps.forEach((step, i) => (step.hidden = i !== n));
  form.querySelectorAll('.wizard-steps li').forEach((li, i) => {
    li.className = i === n ? 'current' : i < n ? 'complete' : '';
    if (i === n) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  form.querySelector('[data-action=wizard-next]').hidden = n === steps.length - 1;
  form.querySelector('[type=submit]').hidden = n !== steps.length - 1;
  form.querySelector('[data-action=wizard-back]').textContent = n === 0 ? 'Fechar' : 'Voltar';
  updateWizardReview();
  if (focus) stashDraft();
  if (focus) {
    steps[n].querySelector('h3').focus();
    dialog.scrollTop = 0;
  }
}
function wizardValid(form, all = false) {
  const sections = all
    ? [...form.querySelectorAll('[data-step]')]
    : [form.querySelector(`[data-step="${form.dataset.stepIndex}"]`)];
  for (const step of sections) {
    for (const el of step.querySelectorAll('input,select,textarea')) {
      if (el.closest('[hidden]:not([data-step])') || !el.willValidate) continue;
      if (!el.checkValidity()) {
        wizardShow(form, Number(step.dataset.step), false);
        el.reportValidity();
        return false;
      }
    }
  }
  return true;
}
let kitchenPreviewSeq = 0,
  kitchenPreviewTimer;
function updateWizardReview() {
  const form = dialog.querySelector('[data-wizard]');
  if (!form) return;
  const review = form.querySelector('[data-review]');
  if (!review) return;
  try {
    const value = (n) => (form.elements[n] ? inputValue(form.elements[n]) : ''),
      kind = form.dataset.form;
    if (kind === 'guided-recipe') {
      const seq = ++kitchenPreviewSeq;
      clearTimeout(kitchenPreviewTimer);
      const summary = form.querySelector('[data-live-summary]');
      const portion = form.querySelector('[data-portion-summary]');
      if (portion) portion.innerHTML = '<p class="muted small-note">Calculando cenários…</p>';
      const body = kitchenInput(form, modalContext);
      if (
        !body.name ||
        !body.yield ||
        !body.lines.length ||
        body.lines.some((l) => !l.amount || (!l.ingredientId && !l.name))
      ) {
        if (summary)
          summary.innerHTML =
            '<h3>Resumo de custo</h3><p>Complete os ingredientes e o rendimento para calcular.</p>';
        if (portion) portion.innerHTML = '<p class="muted small-note">Complete o rendimento e os ingredientes para calcular.</p>';
        return;
      }
      if (summary) summary.setAttribute('aria-busy', 'true');
      kitchenPreviewTimer = setTimeout(
        () =>
          api('/recipes/guided/preview', body)
            .then((out) => {
              if (!form.isConnected || seq !== kitchenPreviewSeq) return;
              summary.innerHTML = kitchenSummary(out, pricingContext());
              const portion = form.querySelector('[data-portion-summary]');
              if (portion) portion.innerHTML = portionSummary(out, pricingContext());
              summary.removeAttribute('aria-busy');
              review.innerHTML =
                '<div class="prep-next"><h3>Confira e salve</h3><p>Ingredientes, trabalho e preparo estão no resumo. Salvar cria uma versão da receita; não produz nem altera seu preço.</p><p>Depois de salvar, você poderá definir o preço do produto.</p></div>';
              form.querySelectorAll('[data-equipment-row]').forEach((row, index) => {
                const u = out.recipe.energy.uses?.[index];
                const box = row.querySelector('[data-equipment-result]');
                if (box && u)
                  box.innerHTML =
                    '<strong>' +
                    cash(u.cost) +
                    '</strong><span>' +
                    (u.cost == null
                      ? 'Falta informação: ' + h(u.missing.join(', '))
                      : u.state === 'MEDIDO'
                        ? 'Consumo medido e confirmado'
                        : 'Custo aproximado · referência e tempo informado') +
                    '</span><details><summary>Tabela por tempo · 30 min a 5 h</summary><p>Simulações com a mesma tarifa e parcela do ciclo, sem pré-aquecimento separado. Não são medições.</p>' +
                    table(
                      ['Tempo', 'Referência'],
                      (out.preparationSummary.tables[index] || []).map(
                        (t) =>
                          '<tr><td>' + t.minutes + ' min</td><td>' + cash(t.cost) + '</td></tr>',
                      ),
                    ) +
                    '</details>';
              });
            })
            .catch((e) => {
              if (form.isConnected && seq === kitchenPreviewSeq) {
                summary.innerHTML = '<h3>Resumo de custo</h3><p>' + h(e.message) + '</p>';
                if (portion) portion.innerHTML = '<p class="small-note">Confira os dados: ' + h(e.message) + '</p>';
                summary.removeAttribute('aria-busy');
              }
            }),
        300,
      );
      return;
    }
    if (kind === 'order') {
      const customer = get('customer', value('customerId'));
      let subtotal = 0;
      const items = [...form.querySelectorAll('[data-order-line]')]
        .map((line) => {
          const p = get('product', line.querySelector('[name=productId]').value),
            q = numberValue(line.querySelector('[name=quantity]').value) || 0,
            price = cents(line.querySelector('[name=price]').value) || 0;
          subtotal += price * q;
          return `<div class="row"><div><strong>${h(p?.name || 'Escolha um produto')}</strong><p>${q} × ${cash(price)} · preço conferido neste pedido</p></div><strong>${cash(price * q)}</strong></div>`;
        })
        .join('');
      const discount = cents(value('discount')) || 0,
        freight = cents(value('freight')) || 0;
      review.innerHTML = `<div class="origin-note">${icon('check')} Nome, contato, preços e fotos recuperados dos cadastros.</div><div class="review-box"><strong>${h(customer?.name || 'Escolha o cliente')}</strong><p class="muted">${h(customer?.phone || 'Contato pode ser informado depois')}</p>${items}<div class="row"><span>Desconto / frete</span><strong>− ${cash(discount)} / + ${cash(freight)}</strong></div><div class="row"><strong>Total da encomenda</strong><strong class="review-total">${cash(subtotal - discount + freight)}</strong></div><p class="muted">${value('mode') === 'delivery' ? 'Entrega' : 'Retirada'} · ${value('dueAt') ? date(value('dueAt') + ':00-03:00') : 'Defina o prazo'}</p>${value('mode') === 'delivery' ? `<p class="muted">${h(value('address'))}</p>` : ''}</div><p class="review-caption">Prévia. O servidor confere os valores ao salvar. O pedido ainda não foi registrado.</p>`;
    }
    if (kind === 'recipe') {
      const lines = [...form.querySelectorAll('[data-recipe-line]')]
        .map((line) => {
          const i = get('ingredient', line.querySelector('[name=ingredientId]').value);
          return `<div class="row"><strong>${h(i?.name || 'Ingrediente')}</strong><span>${h(formatNumber(inputValue(line.querySelector('[name=amount]')), { unit: i?.unit || '', precision: 3 }))}</span></div>`;
        })
        .join('');
      const missing = [
        ...(value('energyKind') === 'unknown' ? ['gás/energia'] : []),
        ...(!form.elements.extraComplete.checked ? ['outros custos não conferidos'] : []),
      ];
      review.innerHTML = `<div class="review-box"><strong>${h(get('product', modalContext.productId)?.name)}</strong><p class="muted">Rendimento informado: ${h(value('yield'))} unidades por receita</p>${lines}</div><div class="notice ${missing.length ? '' : 'success'}">${missing.length ? 'Pode salvar e completar depois. Falta conferir: ' + h(missing.join(', ')) + '. O custo continuará parcial.' : 'Os componentes foram informados. O custo será calculado com os preços de compra registrados.'}</div><p class="review-caption">Salvar cria uma versão da receita. Não consome ingredientes nem muda custos de produções passadas.</p>`;
    }
    if (kind === 'produce') {
      const rec = get('recipe', value('recipeId')),
        p = rec && get('product', rec.productId),
        batches = numberValue(value('batches')) || 0,
        output = numberValue(value('output')) || (rec?.yield || 0) * batches;
      const requirements = productionCheck(state.data, value('recipeId'), batches),
        missing = requirements.filter((l) => l.missing > 0);
      review.innerHTML = `<div class="review-box"><strong>${h(p?.name || 'Produto')}</strong><div class="row"><span>Produção realizada</span><strong>${output} unidades</strong></div><div class="row"><span>Fornadas / receita</span><strong>${batches} · versão ${rec?.number || '—'}</strong></div><div class="row"><span>Validade conferida</span><strong>${h(value('expires'))}</strong></div>${requirements.map((l) => `<div class="row"><span>${h(l.name)} · ${l.required / 1000} ${h(l.unit)}</span><span class="status-pill ${l.missing ? 'warning' : 'success'}">${l.missing ? 'Faltam ' + l.missing / 1000 + ' ' + h(l.unit) : 'Disponível'}</span></div>`).join('')}</div>${missing.length ? '<div class="notice">Estoque apto insuficiente nos registros. Volte para ajustar a quantidade ou confira os recebimentos antes de registrar esta produção.</div>' : ''}`;
      const submit = form.querySelector('[type=submit]');
      submit.disabled = missing.length > 0;
      submit.dataset.blocked = String(missing.length > 0);
    }
    if (kind === 'purchase') {
      const lines = [...form.querySelectorAll('[data-purchase-line]')].map((row) => {
        const v = (name) => inputValue(row.querySelector(`[name=${name}]`));
        return {
          description: v('description'),
          category: v('category'),
          ingredientId: v('ingredientId'),
          amount: numberValue(v('amount')),
          total: cents(v('total')),
        };
      });
      review.innerHTML = `<div class="review-box"><strong>${h(value('supplier'))}</strong><p class="muted">${h(value('date'))} · ${h(value('documentKey'))}</p>${lines.map((l) => `<div class="row"><div><strong>${h(l.description)}</strong><p>${h({ ingredient: 'Ingrediente', packaging: 'Embalagem', expense: 'Outro custo', personal: 'Uso pessoal' }[l.category])} · ${l.amount} ${h(get('ingredient', l.ingredientId)?.unit || 'un.')}</p></div><strong>${cash(l.total)}</strong></div>`).join('')}<div class="row"><span>Total dos itens conferidos</span><strong class="review-total">${cash(lines.reduce((s, l) => s + l.total, 0))}</strong></div></div><p class="review-caption">${lines.filter((l) => ['ingredient', 'packaging'].includes(l.category)).length} item(ns) poderão entrar no estoque após confirmar recebimento. Itens pessoais não viram ingredientes.</p>`;
    }
    if (kind === 'receive') {
      const purchase = get('purchase', modalContext.id),
        lines = [...form.querySelectorAll('[data-receive-line]')]
          .map((row) => ({
            line: purchase.lines[Number(row.dataset.index)],
            amount: numberValue(row.querySelector('[name=amount]').value),
            expires: row.querySelector('[name=expires]').value,
          }))
          .filter((l) => l.amount > 0);
      review.innerHTML = `<div class="review-box"><strong>${h(purchase.supplier)}</strong>${lines.map((l) => `<div class="row"><div><strong>${h(l.line.description)}</strong><p>Validade: ${h(l.expires)}</p></div><strong>${l.amount} ${h(get('ingredient', l.line.ingredientId)?.unit)}</strong></div>`).join('') || '<p class="muted">Nenhum item selecionado para receber. Volte e informe o que chegou.</p>'}</div>`;
      form.querySelector('[type=submit]').disabled = !lines.length;
    }
  } catch (e) {
    review.innerHTML =
      '<p class="notice">Confira os campos numéricos antes de continuar. Corrija os dados nesta tela; o registro ainda não foi confirmado.</p>';
    const portion = form.querySelector('[data-portion-summary]');
    if (portion) portion.innerHTML = '<p class="small-note">Confira os campos para atualizar os formatos.</p>';
    const live = form.querySelector('[data-live-summary]');
    if (live) {
      ++kitchenPreviewSeq;
      clearTimeout(kitchenPreviewTimer);
      live.innerHTML =
        '<h3>Resumo de custo</h3><p>Confira o campo indicado para atualizar os valores.</p>';
      live.removeAttribute('aria-busy');
    }
  }
}
function updateSearch() {
  const input = $('#global-search'),
    results = $('#search-results');
  if (!input || !results) return;
  const q = input.value.trim();
  if (q.length < 2) {
    results.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    return;
  }
  const matches = searchRecords(state.data, q);
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  results.innerHTML = matches.length
    ? matches
        .map((m) => {
          const content = `${icon(m.label === 'Cliente' ? 'users' : m.label === 'Ingrediente' ? 'box' : 'chef')}<span><strong>${h(m.name)}</strong><small>${m.label} · ${m.action === 'product' ? 'ver composição' : 'abrir cadastro'}</small></span>`;
          return m.action === 'product'
            ? `<a class="search-result" href="${h(routeHref('cost', { product: m.id, returnTo: currentViewHref() }))}">${content}</a>`
            : `<button class="search-result" data-action="${m.action}" data-id="${h(m.id)}">${content}</button>`;
        })
        .join('')
    : '<div class="search-empty">Nenhum registro encontrado. Confira o nome ou cadastre um produto, ingrediente ou cliente.</div>';
}
function flowContext() {
  return {
    ...uiContext(),
    field,
    select,
    check,
    formStart,
    formEnd,
    wizardForm,
    orderLine,
    recipeLine,
    purchaseLine,
    localDay,
    dateInput,
  };
}
function draftKey(flow) {
  return flow.key || `${flow.kind}:${flow.context.id || flow.context.productId || 'new'}`;
}
function stashDraft() {
  const form = dialog.querySelector('form[data-form]');
  if (!form || !currentFlow || !draftKinds.includes(form.dataset.form) || form._command) return;
  const key = draftKey(currentFlow),
    old = drafts.get(key);
  drafts.set(key, {
    ...old,
    kind: form.dataset.form,
    data: captureDraft(form, currentFlow.context),
    dirty: true,
    identity: `${state.me.tenant.id}:${state.me.user.id}`,
    scope: { tenantId: state.me.tenant.id, userId: state.me.user.id },
  });
  draftStatus('Alterações pendentes…');
  clearTimeout(draftTimer);
  draftTimer = setTimeout(
    () =>
      persistDraft(key).catch((e) => {
        draftStatus(e.message, true);
      }),
    650,
  );
}
function draftStatus(message, error = false) {
  const node = dialog.querySelector('[data-draft-status]');
  if (node) {
    node.textContent = message;
    node.classList.toggle('error', error);
  }
}
async function persistDraft(key) {
  const prior = draftSaves.get(key) || Promise.resolve();
  const promise = prior
    .catch(() => {})
    .then(async () => {
      while (true) {
        let entry = drafts.get(key);
        if (!entry?.dirty && !entry?.pendingWrite) return entry;
        const identity = `${state.me?.tenant.id}:${state.me?.user.id}`;
        if (entry.identity !== identity)
          throw new Error('A sessão mudou. Reabra o rascunho na empresa correta.');
        const pending = entry.pendingWrite || {
          body: {
            kind: entry.kind,
            data: entry.data,
            version: entry.version || 0,
            scope: entry.scope,
          },
          key: crypto.randomUUID(),
        };
        entry.pendingWrite = pending;
        draftStatus('Salvando…');
        try {
          const saved = await api(
            '/drafts/' + encodeURIComponent(key),
            pending.body,
            'PUT',
            pending.key,
          );
          if (`${state.me?.tenant.id}:${state.me?.user.id}` !== identity) return;
          entry = drafts.get(key);
          const changed = entry.data !== pending.body.data;
          drafts.set(key, {
            ...saved,
            identity,
            scope: entry.scope,
            data: changed ? entry.data : saved.data,
            dirty: changed,
          });
          if (changed) continue;
          draftStatus('Salvo automaticamente · só você nesta empresa pode retomar.');
          return drafts.get(key);
        } catch (e) {
          entry = drafts.get(key);
          if (e.status && e.status < 500 && entry) {
            entry.pendingWrite = null;
            entry.conflict = e.status === 409;
          }
          draftStatus(
            e.status === 409
              ? 'Conflito: reabra a versão salva ou salve uma cópia.'
              : 'Não foi salvo. Mantenha esta tela aberta e tente novamente.',
            true,
          );
          throw e;
        }
      }
    });
  draftSaves.set(key, promise);
  return promise;
}
async function openFlow(flow, forcedKey) {
  const sequence = ++flowSequence;
  flow.kind ||= /data-form="([^"]+)"/.exec(flow.content)?.[1];
  if (forcedKey) flow.key = forcedKey;
  else {
    const candidate = state.drafts?.find(
      (d) =>
        d.status === 'active' &&
        d.kind === flow.kind &&
        (d.data.context.id || d.data.context.productId || '') ===
          (flow.context.id || flow.context.productId || ''),
    );
    if (candidate) flow.key = candidate.key;
  }
  if (currentFlow && dialog.open) {
    stashDraft();
    clearTimeout(draftTimer);
    try {
      await persistDraft(draftKey(currentFlow));
    } catch (e) {
      toast(e.message);
      return;
    }
  }
  let key = draftKey(flow);
  flow.key = key;
  let saved;
  if (draftKinds.includes(flow.kind)) {
    try {
      saved = await api('/drafts/' + encodeURIComponent(key));
    } catch (e) {
      if (e.status !== 404) {
        toast(e.message);
        return;
      }
    }
    if (saved && saved.status !== 'active') {
      saved = null;
      key = `${flow.kind}:${crypto.randomUUID()}`;
      flow.key = key;
    }
  }
  if (sequence !== flowSequence) return;
  currentFlow = flow;
  if (saved) {
    const local = drafts.get(key);
    if (local?.dirty && local.version !== saved.version) {
      currentFlow = flow;
      modal(
        'O rascunho mudou em outra aba',
        `<p>Seu preenchimento local foi preservado. Escolha salvar uma cópia ou abrir a versão que está no servidor.</p><div class="actions">${button('Salvar cópia', 'copy-draft', '', 'primary')}${button('Reabrir versão salva', 'reload-draft', key, 'secondary')}</div>`,
      );
      return;
    }
    if (local?.dirty) saved.data = local.data;
    flow.context = { ...flow.context, ...saved.data.context };
    drafts.set(key, {
      ...saved,
      identity: `${state.me.tenant.id}:${state.me.user.id}`,
      scope: { tenantId: state.me.tenant.id, userId: state.me.user.id },
    });
  } else if (drafts.get(key)?.status === 'completed') drafts.delete(key);
  modal(
    flow.title,
    (draftKinds.includes(flow.kind)
      ? `<div class="draft-notice"><span data-draft-status role="status">${saved ? 'Rascunho retomado.' : 'O preenchimento será salvo automaticamente.'}</span><div class="actions">${button('Salvar agora', 'save-draft', '', 'small ghost')}${button('Salvar cópia', 'copy-draft', '', 'small ghost')}${button('Descartar', 'discard-draft', '', 'small ghost')}</div></div>`
      : '') + flow.content,
    flow.context,
  );
  if (saved) {
    const form = dialog.querySelector('form[data-form]');
    for (const [kind, count] of Object.entries(saved.data.counts)) {
      const container = form.querySelector(
        kind === 'equipment' ? '#equipment-rows' : `#${kind}-lines`,
      );
      const renderers = {
        guided: () => guidedLine(flowContext()),
        portion: () => portionLine(flowContext(), {}, form.elements.outputUnit?.value || 'un'),
        order: orderLine,
        recipe: recipeLine,
        purchase: purchaseLine,
        equipment: () => equipmentRow({ ...pricingContext(), button }),
      };
      if (container && renderers[kind])
        container.innerHTML = Array.from(
          {
            length:
              kind === 'equipment' && !count
                ? saved.data.values.filter((v) => v.name === 'equipmentId').length
                : count,
          },
          () => renderers[kind](),
        ).join('');
    }
    applyDraftValues(form, saved.data);
    syncConditionalFields(form);
    if (form.matches('[data-wizard]')) wizardShow(form, saved.data.step, false);
    if (saved.data.focus)
      [...form.elements]
        .find((el) => el.name === saved.data.focus && !el.closest('[hidden]'))
        ?.focus();
  } else if (dialog.querySelector('[data-wizard]')) {
    const freshForm = dialog.querySelector('[data-form]');
    if (freshForm?.dataset.form === 'guided-recipe') syncPreparation(freshForm, flowContext());
    wizardShow(dialog.querySelector('[data-wizard]'), 0, false);
  }
  updateWizardReview();
}
function syncConditionalFields(form) {
  syncPreparation(form, flowContext());
  for (const row of form.querySelectorAll('[data-equipment-row]:not([data-minimal])')) {
    const id = row.querySelector('[name=equipmentId]').value;
    row.dataset.version = state.data.equipment.find((e) => e.id === id)?.version || '';
    row.querySelector('[data-equipment-config]').hidden = !!id;
  }
  if (form.dataset.form === 'guided-recipe')
    form.elements.name.readOnly = Boolean(form.elements.productId.value);
  for (const row of form.querySelectorAll('[data-guided-line]')) {
    const id = row.querySelector('[name=ingredientId]').value,
      isNew = !id;
    const importedHint = row.querySelector('[name=sourceIngredient]')?.value;
    const hintNode = row.querySelector('[data-source-ingredient]');
    if (hintNode) {
      hintNode.hidden = !importedHint;
      hintNode.textContent = importedHint
        ? 'Na planilha: ' +
          importedHint +
          '. Confira as opções do catálogo e selecione o ingrediente equivalente.'
        : '';
    }
    row.querySelector('[data-new-ingredient]').hidden = !isNew;
    row.querySelector('[name=newName]').required = isNew;
    const i = get('ingredient', id);
    const reference = state.insights.recipeReferences?.find(
      (p) => p.ingredientId === id,
    )?.reference;
    const details = row.querySelector('[data-reference]');
    if (details) {
      details.open = !reference || !!inputValue(row.querySelector('[name=referenceTotal]'));
      details.querySelector('summary').textContent = reference
        ? 'Alterar preço de referência'
        : 'Informar preço · pode ser depois';
      row.querySelector('[data-price-origin]').textContent = reference
        ? reference.sourceKind === 'stock-average'
          ? 'Média ponderada do saldo apto: custo residual total dividido pelo saldo. Corrija os lotes na origem. Uma referência manual não substitui o estoque confirmado.'
          : 'Referência ' +
            (reference.sourceKind === 'manual' ? 'informada' : 'da compra') +
            ' de ' +
            reference.date +
            '. Em branco, reutilizamos esse preço.'
        : 'Sem preço conhecido, o custo fica parcial. Pode completar depois.';
    }
    row.querySelector('[name=amount]').closest('label').firstChild.textContent =
      `Quantidade usada por receita (${i?.unit || row.querySelector('[name=unit]').value})`;
    row.querySelector('[name=referenceAmount]').closest('label').firstChild.textContent =
      `Quantidade comprada (${i?.unit || row.querySelector('[name=unit]').value})`;
  }
  for (const row of form.querySelectorAll('[data-purchase-line]')) syncPurchaseCategory(row);
  if (form.dataset.form === 'order') {
    const visible = fieldState({ goal: 'order', mode: form.elements.mode.value }).address;
    form.querySelector('#address-field').hidden = !visible;
    form.elements.address.required = visible;
  }
  const photoId = form.querySelector('[name=photoId]')?.value;
  if (photoId && form.querySelector('[data-photo-preview]'))
    form.querySelector('[data-photo-preview]').innerHTML =
      `<img class="photo-preview" src="/api/assets/${h(photoId)}" alt="Foto salva no rascunho">`;
  if (form.dataset.form === 'recipe') {
    const kind = form.elements.energyKind.value,
      known = !['unknown', 'none'].includes(kind);
    form.querySelector('#energy-fields').hidden = !known;
    form.querySelector('#gas-mass-field').hidden = kind !== 'bottled_lpg';
    for (const name of ['rate', 'unitPrice', 'minutes', 'evidence'])
      form.elements[name].required = known;
    form.elements.bottleMass.required = kind === 'bottled_lpg';
  }
}
function customerForm(id) {
  openFlow(customerFlow(flowContext(), id));
}
function previewPhoto(el) {
  const preview = el.closest('label')?.querySelector('[data-photo-preview]');
  if (!preview || !el.files[0]) return;
  preview.innerHTML = '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(el.files[0].type)) {
    preview.textContent = 'Escolha uma foto JPG, PNG ou WebP.';
    return;
  }
  const image = new Image();
  image.className = 'photo-preview';
  image.alt = 'Prévia da foto escolhida';
  const object = URL.createObjectURL(el.files[0]);
  image.onload = () => URL.revokeObjectURL(object);
  image.src = object;
  preview.append(image);
}
function productForm(id) {
  openFlow(productFlow(flowContext(), id));
}
function orderLine(item = {}) {
  const productId = item.productId || state.data.product.find((p) => !['archived', 'trashed'].includes(p.catalogStatus))?.id || '',
    price = item.price ?? get('product', productId)?.price;
  return `<div class="line-editor" data-order-line><div class="form-grid">${select(
    'Produto · preço recuperado do catálogo',
    'productId',
    state.data.product.map((p) => [p.id, `${p.name} — ${p.price == null ? 'preço a definir' : cash(p.price)}`]),
    productId,
    'required',
  )}${field('Quantidade', 'quantity', item.quantity || 1, 'number', 'min="1" max="10000" step="1" required')}${field('Preço confirmado por unidade (R$)', 'price', price != null ? price / 100 : '', 'number', 'min="0.01" step="0.01" required inputmode="decimal"')}</div>${button('Remover item', 'remove-line', '', 'small ghost')}</div>`;
}
function orderForm(id) {
  openFlow(orderFlow(flowContext(), id));
}
function summaryMarkup(s, isPublic = false) {
  return `<section class="summary"><div class="summary-brand">${s.logoId ? (isPublic ? `<img data-private-image="${h(s.logoId)}" alt="Logo da empresa">` : photo(s.logoId)) : ''}<div><div class="eyebrow">Resumo do pedido · versão ${s.version}</div><h2>${h(s.company)}</h2><span class="muted">Para ${h(s.customer)}</span></div></div>${s.items.map((i) => `<div class="row"><div class="line-photo">${i.photoId ? (isPublic ? `<img class="product-image" data-private-image="${h(i.photoId)}" alt="Foto real de ${h(i.name)}">` : photo(i.photoId)) : ''}<div><strong>${h(i.name)}</strong><p>${i.quantity} × ${cash(i.price)}</p></div></div><strong>${cash(i.quantity * i.price)}</strong></div>`).join('')}<div class="row"><span>Desconto / frete</span><span>− ${cash(s.discount)} / + ${cash(s.freight)}</span></div><div class="row summary-total"><span>Total</span><span>${cash(s.total)}</span></div><div class="row"><span>Já recebido / saldo</span><span>${cash(s.paid)} / ${cash(s.balance)}</span></div><p><strong>${s.mode === 'delivery' ? 'Entrega' : 'Retirada'}:</strong> ${date(s.dueAt)}</p>${s.notes ? `<p class="muted">${h(s.notes)}</p>` : ''}${s.businessPhone ? `<p class="muted">WhatsApp comercial: ${h(s.businessPhone)}</p>` : ''}<footer>${h(s.notice)}</footer>${s.confirmedAt ? `<div class="notice success">Resumo confirmado em ${date(s.confirmedAt)}.</div>` : ''}</section>`;
}
async function orderDetail(id) {
  const o = get('order', id),
    customer = get('customer', o.customerId),
    s = await api('/orders/' + id + '/summary');
  currentLink = null;
  modal(
    'Encomenda de ' + h(customer?.name),
    '<div class="order-facts"><div class="section-head"><strong>' +
      date(o.dueAt) +
      '</strong>' +
      badge(status(o.status), o.status === 'open') +
      '</div>' +
      o.items
        .map(
          (i) =>
            '<div class="row"><div><strong>' +
            h(i.name) +
            '</strong><p>' +
            i.quantity +
            ' × ' +
            cash(i.price) +
            '</p></div><strong>' +
            cash(i.quantity * i.price) +
            '</strong></div>',
        )
        .join('') +
      '<div class="row"><span>Total / saldo a receber</span><strong>' +
      cash(o.total) +
      ' / ' +
      cash(o.total - o.paid) +
      '</strong></div><p class="status-line">' +
      (o.summaryConfirmedAt
        ? badge('Resumo confirmado em ' + date(o.summaryConfirmedAt))
        : badge('Resumo aguardando confirmação', true)) +
      '</p></div><div class="actions">' +
      (o.status !== 'cancelled'
        ? button(icon('receipt') + ' Preparar resumo para o cliente', 'link', id, 'primary')
        : '') +
      (o.status === 'open' ? button('Aceitar atendimento', 'accept-order', id) : '') +
      button('Conversar no WhatsApp', 'message', id) +
      '</div><div id="link-result"></div><details class="optional order-operation"><summary>Atualizar pagamento, entrega e dados do pedido</summary><div class="actions">' +
      (!['cancelled', 'delivered'].includes(o.status)
        ? button('Editar encomenda', 'order', id, 'small')
        : '') +
      (o.status === 'accepted'
        ? button('Registrar entrega realizada', 'deliver-order', id, 'small')
        : '') +
      (o.total > o.paid && o.status !== 'cancelled'
        ? button('Registrar pagamento recebido', 'payment', id, 'small')
        : '') +
      '<a href="/api/orders/' +
      id +
      '/calendar.ics" download>Adicionar à agenda do celular</a>' +
      button('Imprimir resumo / PDF', 'print-order', id, 'small') +
      (!o.paid && !['cancelled', 'delivered'].includes(o.status)
        ? button('Cancelar pedido', 'cancel-order', id, 'small danger')
        : '') +
      button('Revogar links privados', 'revoke', id, 'small danger') +
      '</div></details><details class="optional order-operation"><summary>Conferir o resumo completo</summary>' +
      summaryMarkup(s) +
      '</details><p class="review-caption">Confirmar o resumo não registra produção, entrega ou pagamento. Você revisa a mensagem antes de abrir o WhatsApp.</p>',
    { id },
  );
}
function syncPurchaseCategory(row) {
  const isStock = ['ingredient', 'packaging'].includes(row.querySelector('[name=category]').value);
  row.querySelector('[data-purchase-link]').hidden = !isStock;
  row.querySelector('[name=ingredientId]').required = isStock;
}
function purchaseLine(l = {}) {
  const category = ['ingredient', 'packaging', 'expense', 'personal'].includes(l.category) ? l.category : '';
  const isStock = ['ingredient', 'packaging'].includes(category);
  const unit = String(l.unit || '').toLowerCase();
  let qty = l.amount ? l.amount / 1000 : (l.quantity ?? 1);
  if (unit === 'kg' || unit === 'l') qty *= 1000;
  return `<div class="line-editor" data-purchase-line><div class="form-grid">${field('Descrição · precisa conferir', 'description', l.description || '', 'text', 'required maxlength="160"')}${select(
    'Este item será usado como…',
    'category',
    [
      ['', 'Escolha como usar este item'],
      ['ingredient', 'Ingrediente'],
      ['packaging', 'Embalagem'],
      ['expense', 'Outro custo'],
      ['personal', 'Item pessoal'],
    ],
    category,
    'required',
  )}<div data-purchase-link ${isStock ? '' : 'hidden'}>${select('Ingrediente / embalagem equivalente', 'ingredientId', [['', 'Escolha para conferir'], ...state.data.ingredient.map((i) => [i.id, `${i.name} · ${i.unit}`])], l.ingredientId, isStock ? 'required' : '')}</div>${field('Quantidade útil em g / ml / un', 'amount', qty, 'number', 'min="0.001" step="0.001" required')}${field('Total líquido da linha (R$)', 'total', (l.total ?? 0) / 100, 'number', 'min="0.01" step="0.01" required')}</div><p class="muted small-note">Unidade da origem: ${h(l.unit || 'manual')}. Confira o peso/volume líquido e a equivalência. Rateie frete e descontos antes de confirmar.</p>${button('Remover item', 'remove-line', '', 'small ghost')}</div>`;
}
function purchaseForm(parsed) {
  openFlow(purchaseFlow(flowContext(), parsed));
}
function ingredientForm(id) {
  const i = get('ingredient', id) || {};
  modal(
    id ? 'Corrigir ingrediente' : 'Ingrediente ou embalagem',
    formStart('ingredient') +
      `<div class="fields">${field('Nome + marca / variante equivalente', 'name', i.name || '', 'text', 'required maxlength="160"')}${select(
        'Unidade-base de uso',
        'unit',
        [
          ['g', 'Gramas (g)'],
          ['ml', 'Mililitros (ml)'],
          ['un', 'Unidades (un)'],
        ],
        i.unit || 'g',
      )}${field('Saldo mínimo que você quer acompanhar', 'minimum', (i.minimum || 0) / 1000, 'number', 'min="0" step="0.001" required')}<p class="muted">Use cadastros separados para qualidades ou variantes não equivalentes. A unidade não pode mudar depois que o ingrediente existir.</p></div>` +
      formEnd(),
    { id, version: i.version },
  );
}
function receiveForm(id) {
  openFlow(receiveFlow(flowContext(), id));
}
function recipeLine(l = {}) {
  const i = get('ingredient', l.ingredientId || state.data.ingredient[0]?.id);
  return (
    '<div class="line-editor" data-recipe-line><div class="form-grid">' +
    select(
      'Ingrediente ou embalagem',
      'ingredientId',
      state.data.ingredient.map((x) => [x.id, x.name + ' · ' + x.unit]),
      l.ingredientId,
      'required',
    ) +
    '<label><span data-unit-label>Quanto usa por receita? (' +
    h(i?.unit || 'unidade-base') +
    ')</span><input name="amount" value="' +
    h(l.amount != null ? l.amount / 1000 : '') +
    '" type="number" min="0.001" step="0.001" required inputmode="decimal"></label></div>' +
    button('Remover ingrediente', 'remove-line', '', 'small ghost') +
    '</div>'
  );
}
function recipeForm(productId) {
  location.hash = '#recipes';
  return openFlow(guidedFlow(flowContext(), productId));
}
function produceForm(options = {}) {
  openFlow(produceFlow(flowContext(), options));
}
function messageForm(id, customerId) {
  const o = get('order', id),
    c = get('customer', customerId || o?.customerId);
  modal(
    'Preparar conversa · você decide enviar',
    formStart('message') +
      `<div class="fields"><p><strong>Destinatário:</strong> ${h(c.name)} · ${h(c.phone || 'Sem telefone')}</p><p class="muted">${o ? 'Pedido atual selecionado.' : 'Conversa direta com cliente.'}</p>${select(
        'Modelo de mensagem',
        'template',
        o
          ? [
              ['confirm', '1 · Resumo privado para confirmar'],
              ['status', '2 · Atualização de status'],
              ['payment', '3 · Cobrança / agradecimento'],
              ['offer', '4 · Oferta individual manual'],
              ['free', '5 · Conversa livre'],
            ]
          : [
              ['free', '5 · Conversa livre'],
              ['offer', '4 · Oferta individual manual'],
            ],
      )}<div id="offer-fields" hidden>${select(
        'Produto com foto',
        'productId',
        state.data.product.map((p) => [p.id, p.name]),
      )}${field('Desconto (%)', 'discountPercent', 10, 'number', 'min="0" max="100" step="1"')}</div><div class="notice">A prévia revela o destinatário e o texto. wa.me prepara a conversa; não anexa foto nem registra envio. Oferta exige autorização promocional e custos conferidos.</div></div>` +
      formEnd('Revisar mensagem pronta'),
    { id, customerId: c.id },
  );
}
function customerDetail(id) {
  const c = get('customer', id),
    os = state.data.order.filter((o) => o.customerId === id),
    m = state.insights.clients.find((x) => x.customerId === id);
  modal(
    h(c.name),
    `<p>${h(c.phone || 'Sem telefone')} · ${h(c.email || 'E-mail não informado')}</p><p class="muted">${m?.deliveredOrders || 0} compras entregues · ticket médio ${m?.average != null ? cash(m.average) : 'sem dados'}</p><div class="actions">${button('Conversa livre / oferta', 'customer-message', id, 'primary')}${button('Editar cadastro', 'customer', id)}</div><h3>Histórico de pedidos</h3>${orderRows(os)}`,
  );
}
async function fileBase64(file) {
  if (!file?.size) return '';
  if (file.size > 5 * 1024 * 1024) throw new Error('Use uma foto de até 5 MB.');
  const raw = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1]);
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
  return raw;
}
async function upload(file) {
  const base64 = await fileBase64(file);
  return base64 ? (await api('/assets', { base64 })).id : '';
}
function confirmation(titleText, description, action, id) {
  modal(
    titleText,
    `<p>${h(description)}</p><div class="form-actions">${button('Voltar', 'close')}${button('Confirmar registro', action, id, 'primary')}</div>`,
  );
}
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-action]');
  if (!b) return;
  ev.preventDefault();
  const { action, id } = b.dataset;
  try {
    if (await sheetAction(action, b, sheetContext())) return;
    switch (action) {
      case 'toggle-money': {
        b.disabled = true;
        state.me.preferences = await api(
          '/preferences',
          { version: state.me.preferences.version, hideMoney: !state.me.preferences.hideMoney },
          'PUT',
        );
        render();
        $('#main .money-visibility, #main [data-action="toggle-money"]')?.focus();
        break;
      }
      case 'analytics-retry':
        analyticsError = '';
        analyticsLoading = '';
        render();
        break;
      case 'analytics-export': {
        if (state.me.preferences?.hideMoney)
          throw new Error('Mostre os valores antes de exportar.');
        const p = periodValues(routeParams),
          report = analyticsCache.get(state.me.tenant.id + '|' + p.from + '|' + p.to);
        if (!report) throw new Error('Aguarde os dados do período.');
        const url = URL.createObjectURL(
            new Blob([analyticsCSV(report)], { type: 'text/csv;charset=utf-8' }),
          ),
          a = document.createElement('a');
        a.href = url;
        a.download = `docegestao-${report.period.from}-${report.period.to}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        break;
      }
      case 'setup-guide':
        if (!onboarding(state).enabled) break;
        currentFlow = null;
        modal('Seus primeiros passos', renderSetupGuide(uiContext()), { setupGuide: true });
        break;
      case 'setup-task': {
        const task = onboarding(state).tasks.find((t) => t.id === id);
        if (!task) {
          toast('Esta etapa já foi atualizada.');
          break;
        }
        currentFlow = null;
        dialog.close();
        if (route !== task.route) {
          pendingSetupTask = task.id;
          location.hash = routeHref(task.route);
        } else await runSetupTask(task);
        break;
      }
      case 'assistant-open':
        if (noticesDirty) {
          b.disabled = true;
          await refreshNoticeContext();
        }
        assistantPanel = true;
        assistantInvitation = false;
        markAlertsSeen();
        updateAssistant();
        $('#assistant-root [data-action="assistant-close"]')?.focus();
        break;
      case 'assistant-refresh':
        b.disabled = true;
        await refreshNoticeContext();
        assistantPanel = true;
        markAlertsSeen();
        updateAssistant();
        toast('Orientações atualizadas.');
        break;
      case 'assistant-close':
        assistantPanel = false;
        assistantInvitation = false;
        updateAssistant();
        $('#assistant-root .assistant-launcher')?.focus();
        break;
      case 'assistant-dismiss':
        assistantInvitation = false;
        updateAssistant();
        break;
      case 'assistant-preview': {
        const form = b.closest('form'),
          prefs = { tone: form.elements.tone.value },
          a = state.insights.alerts[0] || {
            priority: 2,
            fact: 'Vamos conferir as próximas encomendas.',
            impact: 'Revisar o prazo ajuda a organizar o dia.',
            why: 'Exemplo de orientação; não é um alerta novo.',
          },
          message = adviceFor(a, prefs);
        modal(
          'Prévia da sua versão conselheira',
          `<div class="assistant-preview">${personaImage(uiContext(), 'persona-settings-image')}<h3>${h(form.elements.assistantName.value || 'Minha parceira')}</h3><p>${h(message.intro)}</p><strong>${h(message.fact)}</strong><p>${h(message.impact)}</p><small class="muted">Esta é uma prévia. Sua configuração só muda ao salvar.</small></div>${button('Voltar à personalização', 'close', '', 'primary')}`,
        );
        break;
      }
      case 'portrait-use': {
        b.disabled = true;
        state.me.preferences = await api('/preferences', modalContext.preferences, 'PUT');
        dialog.close();
        render();
        toast('Sua ilustração foi aplicada.');
        break;
      }
      case 'contacts-import':
        contactsImport();
        break;
      case 'contacts-pick': {
        if (!navigator.contacts?.select || !window.isSecureContext)
          throw new Error('O seletor de contatos não está disponível. Use um arquivo .vcf.');
        try {
          const contacts = await navigator.contacts.select(['name', 'tel'], { multiple: true });
          if (contacts.length) contactsPreview(contacts);
        } catch (e) {
          if (e.name !== 'AbortError')
            throw new Error('Não foi possível abrir os contatos. Você pode usar um arquivo .vcf.');
        }
        break;
      }
      case 'camera-file': {
        const input = b.closest('form')?.querySelector(`input[type="file"][name="${id}"]`);
        if (!input) break;
        input.setAttribute('capture', b.dataset.facing === 'user' ? 'user' : 'environment');
        input.addEventListener('cancel', () => input.removeAttribute('capture'), { once: true });
        input.click();
        break;
      }
      case 'camera-start': {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
          throw new Error(
            'A câmera precisa de navegador compatível e HTTPS. Você ainda pode escolher uma foto.',
          );
        modal(
          'Verificar minha câmera',
          '<p class="muted">A imagem fica apenas nesta prévia. Nada será salvo ou enviado. Fechar encerra a câmera.</p><video id="camera-preview" autoplay playsinline muted></video><p id="camera-status" role="status">Aguardando sua autorização no navegador…</p>' +
            button('Concluir teste', 'close', '', 'primary'),
        );
        const request = cameraRequest;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          });
          if (request !== cameraRequest || !dialog.open || !$('#camera-preview')) {
            stream.getTracks().forEach((t) => t.stop());
            break;
          }
          stopCamera();
          cameraStream = stream;
          $('#camera-preview').srcObject = stream;
          $('#camera-status').textContent = 'Câmera disponível. Feche esta prévia para encerrá-la.';
        } catch (e) {
          if (request === cameraRequest && $('#camera-status'))
            $('#camera-status').textContent =
              e.name === 'NotAllowedError'
                ? 'Acesso não autorizado. Libere a câmera nas permissões do navegador se desejar.'
                : e.name === 'NotFoundError'
                  ? 'Nenhuma câmera encontrada neste aparelho.'
                  : 'A câmera não pôde ser aberta. Escolher uma foto continua disponível.';
        }
        break;
      }
      case 'skip-main':
        $('#main')?.focus();
        break;
      case 'wizard-next': {
        const form = b.closest('form');
        if (wizardValid(form)) wizardShow(form, Number(form.dataset.stepIndex) + 1);
        break;
      }
      case 'wizard-back': {
        const form = b.closest('form'),
          step = Number(form.dataset.stepIndex);
        if (step) wizardShow(form, step - 1);
        else if (!draftKinds.includes(form.dataset.form)) {
          if (confirmUnsavedWizardClose(form)) dialog.close();
        } else {
          stashDraft();
          clearTimeout(draftTimer);
          await persistDraft(draftKey(currentFlow));
          dialog.close();
          toast('Preenchimento salvo. Você pode retomar depois.');
        }
        break;
      }
      case 'discard-draft':
        if (!confirm('Descartar este rascunho? Você poderá restaurá-lo em Rascunhos descartados.'))
          break;
        clearTimeout(draftTimer);
        stashDraft();
        clearTimeout(draftTimer);
        await persistDraft(draftKey(currentFlow));
        await api('/drafts/' + encodeURIComponent(draftKey(currentFlow)) + '/discard', {
          version: drafts.get(draftKey(currentFlow)).version,
        });
        drafts.delete(draftKey(currentFlow));
        currentFlow = null;
        dialog.close();
        await refresh();
        break;
      case 'save-draft':
        stashDraft();
        clearTimeout(draftTimer);
        await persistDraft(draftKey(currentFlow));
        break;
      case 'copy-draft': {
        const oldKey = draftKey(currentFlow),
          copyKey = `${currentFlow.kind}:${crypto.randomUUID()}`;
        stashDraft();
        clearTimeout(draftTimer);
        const entry = drafts.get(oldKey);
        currentFlow.key = copyKey;
        drafts.set(copyKey, {
          ...entry,
          version: 0,
          pendingWrite: null,
          conflict: false,
          dirty: true,
        });
        await persistDraft(copyKey);
        await openFlow(currentFlow, copyKey);
        toast('Cópia salva. O rascunho anterior foi preservado.');
        break;
      }
      case 'reload-draft': {
        const flow = currentFlow;
        drafts.delete(id);
        currentFlow = null;
        await openFlow(flow, id);
        break;
      }
      case 'guided-recipe':
        await recipeForm(id);
        break;
      case 'catalog-bin': {
        const items = state.data.product.filter((p) =>
          ['archived', 'trashed'].includes(p.catalogStatus),
        );
        modal(
          'Arquivados e lixeira',
          `<p>O histórico e os vínculos são preservados. Você pode restaurar o produto.</p>${items.map((p) => `<div class="row"><div><strong>${h(p.name)}</strong><p>${p.catalogStatus === 'archived' ? 'Arquivado · possui vínculos' : 'Na lixeira'}</p></div>${button('Restaurar', 'product-restore', p.id, 'small')}</div>`).join('') || '<p>Nenhum produto aqui.</p>'}`,
        );
        break;
      }
      case 'product-remove': {
        const p = get('product', id);
        modal(
          'Retirar produto do catálogo?',
          `<p><strong>${h(p.name)}</strong></p><p>Sem vínculos, vai para a lixeira. Se já tem receita, encomenda ou operação, será arquivado. O histórico fica preservado e você poderá restaurar.</p>${button('Cancelar', 'close', '', 'ghost')}${button('Retirar do catálogo', 'product-remove-confirm', id, 'primary')}`,
        );
        break;
      }
      case 'product-remove-confirm':
      case 'product-restore': {
        const p = get('product', id);
        const out = await api(`/products/${id}/lifecycle`, {
          version: p.version,
          action: action === 'product-restore' ? 'restore' : 'remove',
        });
        dialog.close();
        await refresh();
        toast(
          out.catalogStatus === 'active'
            ? 'Produto restaurado.'
            : out.catalogStatus === 'archived'
              ? 'Produto arquivado. Histórico preservado.'
              : 'Produto movido para a lixeira.',
        );
        break;
      }
      case 'add-portion-line': {
        const form = b.closest('form');
        const rows = form?.querySelector('#portion-lines');
        if (!rows || rows.children.length >= 50) throw Error('Limite de 50 formatos nesta simulação.');
        rows.insertAdjacentHTML('beforeend', portionLine(flowContext(), {}, form.elements.outputUnit?.value || 'un'));
        refreshNumbers(form);
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'add-guided-line':
        $('#guided-lines').insertAdjacentHTML('beforeend', guidedLine(flowContext()));
        stashDraft();
        break;
      case 'draft-trash': {
        const items = (await api('/drafts')).filter((d) => d.status === 'discarded');
        modal(
          'Rascunhos descartados · somente os seus',
          `<p class="muted">Nenhum registro de estoque ou dinheiro é excluído aqui. Não há limpeza automática.</p>${items.length ? items.map((d) => `<div class="row"><span>${h(d.kind)} · ${date(d.updatedAt)}</span>${button('Restaurar', 'restore-draft', d.key, 'small')}</div>`).join('') : '<p>Nenhum rascunho descartado.</p>'}`,
        );
        currentFlow = null;
        break;
      }
      case 'restore-draft': {
        const saved = await api('/drafts/' + encodeURIComponent(id));
        await api('/drafts/' + encodeURIComponent(id) + '/restore', { version: saved.version });
        dialog.close();
        await refresh();
        toast('Rascunho restaurado. Retome pela página inicial.');
        break;
      }
      case 'resume-draft': {
        const d = await api('/drafts/' + encodeURIComponent(id));
        const context = d.data.context;
        const constructors = {
          product: () => productFlow(flowContext(), context.id),
          customer: () => customerFlow(flowContext(), context.id),
          order: () => orderFlow(flowContext(), context.id),
          purchase: () => purchaseFlow(flowContext()),
          recipe: () => recipeFlow(flowContext(), context.productId),
          'guided-recipe': () => guidedFlow(flowContext(), context.productId),
        };
        await openFlow(constructors[d.kind](), d.key);
        break;
      }
      case 'production-tab':
        view.productionTab = id;
        render();
        $(`[data-action="production-tab"][data-id="${id}"]`)?.focus();
        break;
      case 'production-scope':
        view.productionScope = id;
        render();
        $(`[data-action="production-scope"][data-id="${id}"]`)?.focus();
        break;
      case 'review-plan': {
        const v = productionView(state.data, state.insights, view.productionScope),
          p = v.plans[Number(id)];
        if (!p) throw new Error('Atualize o plano para conferir as encomendas.');
        const order = get('order', p.orderId),
          customer = get('customer', order.customerId);
        modal(
          'Revisar plano · ' + h(p.product),
          `<div class="origin-note">${icon('check')} Baseado no pedido de ${h(customer?.name)} · ${date(p.dueAt)}</div><div class="review-box"><div class="row"><span>Quantidade do pedido</span><strong>${p.requested ?? p.units} un.</strong></div><div class="row"><span>Já alocado em produtos prontos</span><strong>${p.fromStock || 0} un.</strong></div><div class="row"><span>Falta produzir</span><strong>${p.units} un. · ${p.batches ?? '—'} fornada(s)</strong></div></div><div class="production-review">${
            p.requirements?.length
              ? table(
                  ['Ingrediente', 'Necessário', 'Apto alocado', 'Falta'],
                  p.requirements.map(
                    (l) =>
                      `<tr><td>${h(l.name)}</td><td>${l.required / 1000} ${h(l.unit)}</td><td>${l.available / 1000} ${h(l.unit)}</td><td>${l.missing / 1000} ${h(l.unit)}</td></tr>`,
                  ),
                )
              : empty(p.units ? 'Falta vincular a receita' : 'Produto pronto atende este pedido')
          }<details class="cost-detail"><summary>Por quê?</summary><p>${h(state.insights.formula)}</p><p>Fonte: pedido versão ${order.version}, receitas e lotes registrados. Não verifica disponibilidade de equipamento ou mão de obra.</p></details></div><div class="notice">Revisar o plano não altera estoque. Registre a produção somente depois de realmente fazê-la.</div><div class="actions">${p.recipeId ? button('Registrar produção já realizada', 'produce-plan', id, p.shortages?.length ? 'secondary' : 'primary') : button('Montar receita do produto', 'recipe', p.productId, 'primary')}${p.shortages?.length ? button('Conferir ingredientes em falta', 'navigate', 'stock', 'small') : ''}${button('Voltar ao plano', 'close', '', 'ghost')}</div>`,
          { plan: p },
        );
        break;
      }
      case 'produce-plan':
        produceForm({ recipeId: modalContext.plan.recipeId, batches: modalContext.plan.batches });
        break;
      case 'review-shopping': {
        const v = productionView(state.data, state.insights, view.productionScope);
        modal(
          'Insumos para o período selecionado',
          table(
            ['Ingrediente', 'Necessário', 'Falta'],
            v.shopping.map(
              (l) =>
                `<tr><td>${h(l.name)}</td><td>${l.required / 1000} ${h(l.unit)}</td><td>${l.missing / 1000} ${h(l.unit)}</td></tr>`,
            ),
          ),
        );
        break;
      }
      case 'priorities':
        modal(
          'O que merece sua atenção',
          state.insights.alerts.length
            ? `<div class="priorities-list">${state.insights.alerts.map((a) => `<a href="${h(returnHref('#' + a.route))}">${icon('alert')}<span><strong>${h(a.fact)}</strong><small>${h(a.impact)}</small></span></a>`).join('')}</div>`
            : empty(
                'Sem alertas nos registros atuais',
                'Você pode revisar o estoque e as encomendas quando quiser.',
              ),
        );
        break;
      case 'help':
        modal(
          'Conte com o seu braço direito',
          `<div class="help-list"><details open><summary>Por onde começar?</summary><p>Cadastre seu produto e um cliente para registrar uma encomenda. Para calcular custos e planejar produção, adicione ingredientes, compras e uma receita.</p></details><details><summary>Qual é a diferença entre planejar e produzir?</summary><p>O plano organiza os pedidos aceitos e mostra o que falta. Ele não consome estoque. O registro de produção realizada consome ingredientes aptos e gera produtos prontos.</p></details><details><summary>Como funciona o resumo privado?</summary><p>Abra a encomenda, confira os dados e gere o link. O cliente confirma apenas o resumo daquela versão. Isso não registra entrega ou pagamento. Nesta versão local, o link funciona neste computador; compartilhar externamente depende de hospedagem segura.</p></details><details><summary>Por que um custo aparece como parcial?</summary><p>Falta conferir algum componente, como gás, embalagem ou outro custo. Você pode continuar registrando a operação e completar os dados depois. O sistema mostra o que sabe, sem inventar lucro.</p></details><details><summary>O WhatsApp envia sozinho?</summary><p>Não. O aplicativo prepara o texto para o cliente certo. Você revisa e envia no WhatsApp. Fotos precisam ser anexadas manualmente.</p></details></div>`,
        );
        break;
      case 'quick-customer': {
        b.disabled = true;
        const form = b.closest('form'),
          name = form.elements.quickName.value.trim();
        if (!name) throw new Error('Informe o nome do novo cliente.');
        const customer = await api(
          '/customers',
          { name, phone: form.elements.quickPhone.value },
          'POST',
          (b.dataset.key ||= crypto.randomUUID()),
        );
        if (!state.data.customer.some((c) => c.id === customer.id)) state.data.customer.unshift(customer);
        const select = form.elements.customerId;
        select.innerHTML = state.data.customer
          .map(
            (c) =>
              `<option value="${h(c.id)}">${h(c.name)} · ${h(c.phone || 'sem WhatsApp')}</option>`,
          )
          .join('');
        select.value = customer.id;
        form.elements.quickName.value = '';
        form.elements.quickPhone.value = '';
        delete b.dataset.key;
        b.closest('details').open = false;
        select.focus();
        stashDraft();
        updateWizardReview();
        toast('Cliente cadastrado e selecionado.');
        break;
      }
      case 'close': {
        if (!confirmCostQueueClose()) break;
        const form = dialog.querySelector('form[data-wizard]');
        if (form && !draftKinds.includes(form.dataset.form)) {
          if (confirmUnsavedWizardClose(form)) dialog.close();
          break;
        }
        stashDraft();
        clearTimeout(draftTimer);
        if (currentFlow) await persistDraft(draftKey(currentFlow));
        dialog.close();
        break;
      }
      case 'menu':
        {
          const open = $('.sidebar').classList.toggle('open');
          $('.nav-backdrop').hidden = !open;
          $('[aria-controls="sidebar"]')?.setAttribute('aria-expanded', String(open));
          if (open) $('.sidebar a')?.focus();
          else $('[aria-controls="sidebar"]')?.focus();
        }
        break;
      case 'navigate':
        stashDraft();
        dialog.close();
        location.hash = id;
        break;
      case 'auth-login':
      case 'auth-register':
      case 'auth-forgot':
        authMode = action.slice(5);
        renderAuth();
        break;
      case 'logout':
        await api('/auth/logout', {});
        pricingMemory = null;
        financeCache.clear();
        refreshSequence++;
        drafts.clear();
        routeMemory.clear();
        assistantSeenMemory.clear();
        assistantPanel = false;
        assistantInvitation = false;
        clearTimeout(assistantTimer);
        analyticsCache.clear();
        stopCamera();
        state.me = null;
        location.hash = '';
        renderAuth();
        break;
      case 'customer':
        customerForm(id);
        break;
      case 'customer-detail':
        customerDetail(id);
        break;
      case 'product':
        productForm(id);
        break;
      case 'order':
        orderForm(id);
        break;
      case 'order-detail':
        await orderDetail(id);
        break;
      case 'ingredient':
        ingredientForm(id);
        break;
      case 'purchase':
        purchaseForm();
        break;
      case 'receive':
        receiveForm(id);
        break;
      case 'recipe':
        recipeForm(id);
        break;
      case 'produce':
        produceForm();
        break;
      case 'remove-line':
        {
          const form = b.closest('form');
          b.closest('.line-editor, [data-equipment-row]').remove();
          syncPreparation(form, flowContext());
          stashDraft();
          updateWizardReview();
        }
        break;
      case 'add-order-line':
        $('#order-lines').insertAdjacentHTML('beforeend', orderLine());
        stashDraft();
        break;
      case 'add-purchase-line':
        $('#purchase-lines').insertAdjacentHTML('beforeend', purchaseLine());
        stashDraft();
        break;
      case 'add-recipe-line':
        $('#recipe-lines').insertAdjacentHTML('beforeend', recipeLine());
        stashDraft();
        break;
      case 'accept-order':
        confirmation(
          'Aceitar atendimento?',
          'Você assume o atendimento deste pedido. Isso não registra produção, entrega ou pagamento.',
          'do-accept',
          id,
        );
        break;
      case 'deliver-order':
        confirmation(
          'A entrega realmente aconteceu?',
          'Confirmar retira apenas produtos acabados aptos. Ingredientes não serão consumidos novamente.',
          'do-deliver',
          id,
        );
        break;
      case 'cancel-order':
        confirmation(
          'Cancelar este pedido?',
          'O pedido deixará de entrar no planejamento e os links serão invalidados. Pedidos pagos exigem tratamento de estorno, ainda indisponível.',
          'do-cancel',
          id,
        );
        break;
      case 'do-accept':
      case 'do-deliver':
      case 'do-cancel': {
        b.disabled = true;
        const o = get('order', id);
        const endpoint = action === 'do-deliver' ? 'deliver' : 'status';
        await api(
          `/orders/${id}/${endpoint}`,
          {
            version: o.version,
            ...(endpoint === 'status'
              ? { status: action === 'do-accept' ? 'accepted' : 'cancelled' }
              : {}),
          },
          'POST',
          (b.dataset.key ||= crypto.randomUUID()),
        );
        dialog.close();
        await refresh();
        toast('Registro confirmado.');
        break;
      }
      case 'payment': {
        const o = get('order', id);
        modal(
          'Registrar dinheiro efetivamente recebido',
          formStart('payment') +
            `<div class="fields"><p>Saldo: <strong>${cash(o.total - o.paid)}</strong></p>${field('Valor recebido (R$)', 'amount', (o.total - o.paid) / 100, 'number', `min="0.01" max="${(o.total - o.paid) / 100}" step="0.01" required`)}${select(
              'Meio declarado',
              'method',
              [
                ['pix', 'Pix'],
                ['cash', 'Dinheiro'],
                ['card', 'Cartão'],
              ],
            )}<p class="muted">Não há verificação bancária automática.</p></div>` +
            formEnd('Confirmar recebimento'),
          { id, version: o.version },
        );
        break;
      }
      case 'link': {
        b.disabled = true;
        const o = get('order', id);
        currentLink = await api(`/orders/${id}/link`, { version: o.version });
        $('#link-result').innerHTML =
          `<div class="notice success">Link privado válido até ${date(currentLink.expiresAt)}. Compartilhe só com o cliente.<p class="break"><a href="${h(currentLink.url)}" target="_blank" rel="noreferrer">Abrir resumo privado ↗</a></p>${button('Copiar link', 'copy-link', '', 'small')} ${button('Preparar WhatsApp', 'message', id, 'small')}</div>`;
        break;
      }
      case 'copy-link':
        if (currentLink) {
          await navigator.clipboard.writeText(currentLink.url);
          toast('Link copiado.');
        }
        break;
      case 'revoke':
        await api(`/orders/${id}/revoke`, {});
        toast('Links privados revogados.');
        break;
      case 'print-order': {
        const s = await api(`/orders/${id}/summary`);
        modal(
          'Resumo para impressão / PDF',
          summaryMarkup(s) + button('Imprimir / salvar PDF', 'print', '', 'primary'),
        );
        break;
      }
      case 'print':
        window.print();
        break;
      case 'message':
        messageForm(id);
        break;
      case 'customer-message':
        messageForm('', id);
        break;
      case 'open-whatsapp': {
        const draft = modalContext.draft;
        window.open(draft.url, '_blank', 'noopener,noreferrer');
        await api('/messages/opened', { customerId: draft.customerId });
        toast('Conversa aberta. Envio não confirmado.');
        break;
      }
      case 'copy-message':
        await navigator.clipboard.writeText(modalContext.draft.message);
        toast('Texto copiado.');
        break;
      case 'defer':
        modal(
          'Adiar revisão · lembrete interno',
          formStart('defer') +
            `<div class="fields">${field('Quando revisar?', 'date', localDay(), 'date', 'required')}${field('O que você quer lembrar?', 'reason', '', 'text', 'required maxlength="250"')}<p class="muted">Sem notificação externa. Alertas críticos permanecem visíveis.</p></div>` +
            formEnd('Salvar lembrete'),
          { entityId: id },
        );
        break;
      case 'loss': {
        const l = get('lot', id);
        modal(
          'Registrar perda / descarte real',
          formStart('loss') +
            `<div class="fields">${field('Quantidade descartada (' + get('ingredient', l.ingredientId).unit + ')', 'amount', l.amount / 1000, 'number', `min="0.001" max="${l.amount / 1000}" step="0.001" required`)}${field('Motivo', 'reason', '', 'text', 'required maxlength="300"')}</div>` +
            formEnd('Confirmar perda'),
          { id, version: l.version },
        );
        break;
      }
      case 'simple-reset': {
        const form = document.querySelector('[data-form="financial-simple"]');
        const p = get('product', form.elements.productId.value);
        simpleMemory = null;
        form.reset();
        if (p) {
          form.elements.productId.value = p.id;
          form.elements.simplePrice.value = p.price == null ? '' : p.price / 100;
          const margin = p.desiredMarginBps ?? state.me.financialSettings?.defaultMarginBps;
          form.elements.simpleMargin.value = margin == null ? '' : margin / 100;
        }
        updateSimpleControls(form);
        scheduleSimple(form);
        break;
      }
      case 'simple-price-review': {
        const s = simpleResult;
        if (!s?.canApplyPrice) throw Error('Atualize e confira a simulação.');
        modal(
          'Revisar novo preço',
          formStart('simple-apply') +
            '<p>Preço atual: ' +
            cash(s.baselinePrice) +
            ' → novo preço: <strong>' +
            cash(s.selected.price) +
            '</strong></p><p>' +
            h(s.scope) +
            '</p>' +
            formEnd('Confirmar alteração do preço'),
          {
            simulation: structuredClone(s),
            input: simpleInput(document.querySelector('[data-form="financial-simple"]')),
          },
        );
        break;
      }
      case 'price-history': {
        const items = await api('/finance/products/' + encodeURIComponent(id) + '/price-history');
        modal(
          'Histórico de preços revisados',
          items.length
            ? items
                .map(
                  (x) =>
                    '<div class="row"><div><strong>' +
                    cash(x.previousPrice) +
                    ' → ' +
                    cash(x.price) +
                    '</strong><p>Receita v' +
                    h(state.data.recipe.find((r) => r.id === x.recipeId)?.number ?? 'histórica') +
                    ' · referência da empresa v' +
                    h(x.settingsVersion) +
                    '</p></div><span>' +
                    h(new Date(x.createdAt).toLocaleString('pt-BR')) +
                    '</span></div>',
                )
                .join('')
            : '<p>Nenhuma atualização confirmada pelo simulador. Alterações diretas de cadastro continuam registradas na auditoria.</p>',
        );
        break;
      }
      case 'equipment-add':
        document
          .querySelector('#equipment-rows')
          .insertAdjacentHTML('beforeend', equipmentRow({ ...pricingContext(), button }));
        break;
      case 'prep-current-equipment': {
        const form = b.closest('form'),
          row = b.closest('[data-equipment-row]');
        const equipmentId = row.querySelector('[name=equipmentId]').value;
        row.outerHTML = equipmentRow(flowContext(), {
          equipmentId,
          snapshot: get('equipment', equipmentId),
          minutes: scaledInteger(inputValue(row.querySelector('[name=equipmentMinutes]'))),
        });
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-device': {
        const form = b.closest('form'),
          rows = form.querySelector('#equipment-rows');
        const existing = [...rows.querySelectorAll('[data-equipment-row]')].find(
          (r) => r.querySelector('[name=device]').value === id,
        );
        if (existing) existing.remove();
        else {
          form.elements.noHeating.checked = false;
          rows.insertAdjacentHTML(
            'beforeend',
            equipmentRow({ ...flowContext(), button }, { device: id }),
          );
        }
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-none': {
        const form = b.closest('form');
        form.elements.noHeating.checked = !form.elements.noHeating.checked;
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-choice': {
        const form = b.closest('form'),
          row = b.closest('[data-equipment-row]'),
          scope = row || form;
        const field = scope.querySelector(`[name="${b.dataset.field}"]`);
        if (b.dataset.field === 'extraKinds') {
          const values = new Set(field.value.split(',').filter(Boolean));
          if (b.dataset.value === 'none') {
            values.clear();
            values.add('none');
            form.elements.extra.value = '0';
            form.elements.extraComplete.checked = true;
          } else {
            const wasNone = values.delete('none');
            values.has(b.dataset.value)
              ? values.delete(b.dataset.value)
              : values.add(b.dataset.value);
            // A confirmed zero for no extras is not a price for a newly selected cost.
            if (wasNone || !values.size) form.elements.extra.value = '';
            form.elements.extraComplete.checked = false;
          }
          field.value = [...values].join(',');
        } else {
          field.value = b.dataset.value;
          if (row) row.dataset.edited = 'true';
        }
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-number': {
        const form = b.closest('form'),
          row = b.closest('[data-equipment-row]'),
          scope = row || form;
        const field = scope.querySelector(`[name="${b.dataset.field}"]`);
        field.value = b.dataset.value;
        if (row) row.querySelector('[name=timeOrigin]').value = 'manual';
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-estimate-time': {
        const form = b.closest('form'),
          row = b.closest('[data-equipment-row]');
        const hours = scaledInteger(inputValue(form.elements.activeHours), 60),
          minutes = scaledInteger(inputValue(form.elements.activeMinutes));
        if (hours == null && minutes == null)
          throw Error('Informe seu tempo ativo antes de usar essa hipótese.');
        row.querySelector('[name=equipmentMinutes]').value = (hours || 0) + (minutes || 0);
        row.querySelector('[name=timeOrigin]').value = 'estimated';
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-save-hour': {
        b.disabled = true;
        const form = b.closest('form'),
          settings = state.me.financialSettings || {};
        const out = await api('/kitchen/hour', {
          version: settings.version || 0,
          mode: form.elements.hourMode.value,
          hourlyTarget: scaledInteger(inputValue(form.elements.hourValue), 100),
          monthlyPay: scaledInteger(inputValue(form.elements.hourMonthly), 100),
          productiveMinutes: scaledInteger(inputValue(form.elements.hourHours), 60),
          expectedTenantId: state.me.tenant.id,
          expectedUserId: state.me.user.id,
        });
        state.me.financialSettings = out;
        form.querySelector('[data-work-reference]').innerHTML =
          '<p class="small-note">Referência da sua hora salva na empresa. Será reutilizada nas próximas receitas.</p>';
        stashDraft();
        updateWizardReview();
        break;
      }
      case 'prep-material': {
        const form = b.closest('form'),
          ingredientId = form.elements.materialIngredientId.value;
        if (!ingredientId) throw Error('Selecione o insumo cadastrado.');
        if (
          [...form.querySelectorAll('[data-guided-line] [name=ingredientId]')].some(
            (n) => n.value === ingredientId,
          )
        ) {
          wizardShow(form, 0);
          toast('Esse insumo já está na receita. Confira a quantidade, sem repetir o custo.');
          break;
        }
        form
          .querySelector('#guided-lines')
          .insertAdjacentHTML('beforeend', guidedLine(flowContext(), { ingredientId }));
        syncConditionalFields(form);
        wizardShow(form, 0);
        stashDraft();
        break;
      }
      case 'kitchen-reference': {
        const out = await api('/kitchen/references');
        const panel = document.createElement('div');
        panel.className = 'notice';
        panel.innerHTML =
          '<strong>Referências ilustrativas · ' +
          h(out.date) +
          '</strong><p>' +
          h(out.source) +
          '</p><p>GLP: 0,107 kg/h, botijão 13 kg por R$120. Elétrico: 1.500 W, tarifa R$1/kWh. Sem termostato/ciclos adicionais.</p>' +
          table(
            ['Uso (min)', 'GLP', 'Elétrico'],
            out.rows.map(
              (x) =>
                '<tr><td>' +
                x.minutes +
                '</td><td>' +
                cash(x.gas) +
                '</td><td>' +
                cash(x.electric) +
                '</td></tr>',
            ),
          ) +
          '<p>' +
          h(out.water) +
          '</p>';
        b.after(panel);
        b.disabled = true;
        break;
      }
      case 'ingredient-source': {
        const out = await api('/finance/ingredients/' + encodeURIComponent(id) + '/references');
        modal(
          'Origem do custo · ' + h(out.ingredient.name),
          out.references
            .map(
              (x) =>
                '<div class="row"><div><strong>' +
                h(x.supplier || x.source || 'Referência cadastrada') +
                '</strong><p>' +
                h(x.date) +
                ' · ' +
                h(x.sourceKind || 'compra') +
                ' · ' +
                h(x.amount / 1000) +
                ' ' +
                h(out.ingredient.unit) +
                '</p></div><strong>' +
                cash(x.total) +
                '</strong></div>',
            )
            .join('') +
            '<p class="muted">Compras e referências anteriores são preservadas. Um novo preço orienta os próximos cálculos, sem reescrever produções.</p>' +
            button('Informar preço atualizado', 'ingredient-price', id, 'small'),
        );
        break;
      }
      case 'ingredient-price': {
        if (state.me.preferences?.hideMoney) {
          toast('Mostre os valores para informar uma referência.');
          break;
        }
        const i = get('ingredient', id);
        modal(
          'Preço de referência · ' + i.name,
          formStart('ingredient-price') +
            field(
              'Quantidade da embalagem (' + i.unit + ')',
              'amount',
              '',
              'number',
              'required min="0.001" step="0.001"',
            ) +
            field(
              'Preço dessa embalagem (R$)',
              'total',
              '',
              'number',
              'required min="0.01" step="0.01"',
            ) +
            field('Data em que conferiu o preço', 'date', localDay(), 'date', 'required') +
            field('Onde conferiu este preço?', 'source', '', 'text', 'required maxlength="200"') +
            '<p class="muted">Não registra compra, recebimento de ingredientes ou pagamento.</p>' +
            formEnd('Confirmar nova referência'),
          { ingredientId: id },
        );
        break;
      }
      case 'recipe-work': {
        const p = get('product', id),
          rec = state.data.recipe
            .filter((x) => x.productId === id)
            .sort((a, b) => b.number - a.number)[0];
        if (!rec) throw Error('Cadastre a receita deste produto primeiro.');
        if (state.me.preferences?.hideMoney) {
          toast('Mostre os valores para conferir tempo e custos.');
          break;
        }
        modal('Tempo e conferência da receita', renderRecipeWork(pricingContext(), p, rec), {
          productId: id,
          recipeId: rec.id,
          version: rec.version,
        });
        break;
      }
      case 'product-pricing': {
        const p = get('product', id);
        modal('Preço e margem do produto', renderProductPricing(pricingContext(), p), {
          productId: id,
          version: p.version,
        });
        break;
      }
      case 'financial-audit': {
        const report = await api('/finance/audit');
        modal(
          'Conferência dos registros',
          '<p>' +
            h(report.state) +
            '</p><p>' +
            h(report.notice) +
            '</p>' +
            report.issues.map((i) => '<p>' + h(i.message) + ' · ' + h(i.code) + '</p>').join('') +
            (report.issues.length
              ? ''
              : '<p>Nenhuma divergência encontrada nas verificações executadas.</p>'),
        );
        break;
      }
      case 'financial-goals': {
        if (state.me.preferences?.hideMoney) {
          toast('Mostre os valores para editar sua meta.');
          break;
        }
        const d = financeCache.get(state.me.tenant.id + '|' + id);
        if (!d) throw new Error('Atualize o mês antes de editar as metas.');
        modal('Minhas metas do mês', renderGoalForm(d, pricingContext()), {
          month: id,
          version: d.goal?.version ?? 0,
        });
        break;
      }
      case 'finance-explain': {
        if (simpleResult) {
          const s = simpleResult;
          modal(
            'Por que esta orientação?',
            '<p>' +
              h(s.scope) +
              '</p><p>Fontes: receita versão ' +
              h(s.recipeNumber ?? 'pendente') +
              ', referência da empresa versão ' +
              h(s.settingsVersion) +
              '. Apenas tempo ativo remunera o trabalho.</p>' +
              (s.missing.length
                ? '<p>Falta conferir:</p><ul>' +
                  s.missing.map((x) => '<li>' + h(x) + '</li>').join('') +
                  '</ul>'
                : '<p>As fontes do cenário estão informadas. As contas mensais não estão rateadas neste preço. Hipóteses não são fatos realizados.</p>'),
          );
          break;
        }
        const d = financeCache.get(
          state.me.tenant.id +
            '|' +
            (routeParams.get('month') || state.insights.finance.dashboard.period.month),
        );
        if (!d) break;
        const productId = document.querySelector('[data-form="financial-simulate"]')?.elements
          .productId.value;
        const cost = state.insights.costs?.find((x) => x.productId === productId)?.cost;
        modal(
          'Por que esta orientação?',
          `${cost?.missing.length ? `<p>A receita selecionada está parcial. Falta conferir: ${cost.missing.map(h).join(', ')}. A composição permite corrigir cada valor na origem.</p>` : ''}<p>${h(d.nextAction.reason)}</p><p>Fonte: produtos entregues entre ${h(d.period.from)} e ${h(d.period.to)}, custos históricos e metas da revisão ${d.goal?.version ?? 'ainda não definida'}.</p><p>${h(d.overview.label)}</p><ul>${d.profit.missing.map((m) => '<li>' + h(m) + '</li>').join('')}</ul>`,
        );
        break;
      }
      case 'financial-cost-select': {
        if (!state.insights?.finance || !costSelectionScope()) break;
        modal('Meus gastos', renderCostSelection({ ...pricingContext(), button }), { costSelection: true, costScope: costSelectionScope() });
        break;
      }
      case 'financial-cost-choose': {
        if (!modalContext.costSelection || modalContext.costScope !== costSelectionScope() || !dialog.contains(b)) break;
        const ids = [...dialog.querySelectorAll('[data-cost-selection] input:checked')].map((el) => el.value);
        if (!openCostSelectionQueue(ids, modalContext.costScope)) toast('Selecione pelo menos um gasto disponível.');
        break;
      }
      case 'financial-cost-new':
      case 'financial-cost-edit': {
        const cost = action === 'financial-cost-edit' ? get('financial-cost', id) : null;
        modal(
          cost ? 'Editar meu custo' : 'Incluir um custo',
          renderCostForm(cost, cost?.facts.kind || id || 'other', pricingContext()),
          cost ? { id, version: cost.version } : {},
        );
        syncCostForm(dialog.querySelector('form'));
        break;
      }
      case 'financial-cost-archive':
      case 'financial-cost-trash':
      case 'financial-cost-restore': {
        const cost = get('financial-cost', id);
        const status = action.endsWith('archive')
          ? 'archived'
          : action.endsWith('trash')
            ? 'trashed'
            : 'active';
        modal(
          'Revisar mudança do custo',
          formStart('financial-cost-status') +
            `<p><strong>${h(cost.name)}</strong></p><p>${status === 'active' ? 'O custo volta a entrar nas próximas simulações.' : 'O custo sai das próximas simulações e pode ser restaurado.'} Os pagamentos e os custos históricos continuam preservados.</p>` +
            formEnd(
              'Confirmar ' +
                (status === 'active'
                  ? 'restauração'
                  : status === 'archived'
                    ? 'arquivamento'
                    : 'envio à lixeira'),
            ),
          { id, version: cost.version, status },
        );
        break;
      }
      case 'financial-cost-history': {
        const history = await api(`/finance/costs/${encodeURIComponent(id)}/history`);
        modal(
          'Histórico do custo',
          history
            .map(
              (v) =>
                `<article class="cost-row"><div><strong>${h(v.snapshot.name)} · revisão ${v.costVersion}</strong><p>${date(v.createdAt)} · ${cash(v.snapshot.amount)} · ${h(v.snapshot.status)}</p><p>${h(v.snapshot.reason)}</p><p>Origem: ${h(v.snapshot.source.evidence || 'Informação manual')}</p></div></article>`,
            )
            .join(''),
        );
        break;
      }
      case 'financial-cost-pay': {
        const cost = get('financial-cost', id);
        modal(
          'Confirmar pagamento que já aconteceu',
          formStart('financial-cost-payment') +
            `<p>${h(cost.name)} · previsto: ${cash(cost.amount)}. Informe o pagamento efetivo e confira se já o registrou. Salvar confirma uma saída de caixa; não muda a receita.</p><div class="fields">${field('O que foi pago?', 'description', cost.name, 'text', 'required maxlength="200"')}${field('Valor realmente pago (R$)', 'amount', '', 'number', 'required min="0.01" max="1000000" step="0.01"')}${field('Data real do pagamento', 'date', localDay(), 'date', 'required')}<p class="muted">Contas mistas, compartilhadas, investimentos ou valores já incluídos na receita ficam separados das despesas operacionais do resultado parcial até revisão.</p></div>` +
            formEnd('Confirmar saída de dinheiro'),
          { id, version: cost.version },
        );
        break;
      }
      case 'financial-edit-input': {
        const form = document.querySelector('[data-form="financial-simulate"]');
        const input = form?.elements.namedItem(id);
        if (input) {
          for (let p = input.parentElement; p; p = p.parentElement)
            if (p.tagName === 'DETAILS') p.open = true;
          input.scrollIntoView({ block: 'center', behavior: 'smooth' });
          input.focus();
        }
        break;
      }
      case 'financial-scenario': {
        const form = document.querySelector('[data-form="financial-simulate"]');
        form.elements.price.value = Number(id) / 100;
        form.requestSubmit();
        break;
      }
      case 'expense':
        modal(
          'Registrar despesa paga',
          formStart('expense') +
            `<div class="fields">${field('O que foi pago?', 'description', '', 'text', 'required maxlength="200"')}${field('Valor pago (R$)', 'amount', '', 'number', 'min="0.01" step="0.01" required')}${field('Data do pagamento', 'date', localDay(), 'date', 'required')}${select(
              'Tipo',
              'category',
              [
                ['other', 'Outra despesa'],
                ['purchase', 'Pagamento de compra'],
                ['fixed', 'Despesa recorrente / fixa'],
                ['variable', 'Despesa variável fora da receita'],
                ['owner', 'Retirada / remuneração do proprietário'],
              ],
            )}${select('Compra paga (se houver)', 'purchaseId', [['', 'Sem vínculo'], ...state.data.purchase.map((p) => [p.id, p.documentKey + ' · ' + p.supplier])])}<p class="muted">Vincule compras somente na categoria Pagamento de compra. Fixos e variáveis devem excluir valores já na receita. Confira se este pagamento já foi registrado para evitar duplicidade financeira.</p></div>` +
            formEnd('Confirmar saída de dinheiro'),
        );
        break;
      case 'ocr':
        modal(
          'Ler foto de nota · processamento local',
          formStart('ocr') +
            `<div class="fields"><label>Foto legível · JPG, PNG ou WebP até 5 MB<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><p class="muted">A primeira leitura pode baixar o modelo de idioma. A imagem permanece no computador. Não há entrada automática no estoque.</p></div>` +
            formEnd('Ler e conferir'),
        );
        break;
      case 'test-company-phone': {
        const v = $('[name=phone]').value.replace(/[ ()-]/g, '');
        if (!/^\+[1-9]\d{9,14}$/.test(v)) throw new Error('Informe DDI, DDD e número com +.');
        window.open(`https://wa.me/${v.slice(1)}`, '_blank', 'noopener,noreferrer');
        toast('Teste aberto. Nenhuma conexão de conta foi feita.');
        break;
      }
      case 'new-company':
        modal(
          'Criar outra empresa',
          formStart('new-company') +
            field('Nome da empresa', 'name', '', 'text', 'required maxlength="120"') +
            formEnd('Criar empresa separada'),
        );
        break;
      case 'members': {
        const ms = await api('/members');
        modal(
          'Pessoas com acesso',
          ms
            .map(
              (m) =>
                `<div class="row"><div><strong>${h(m.name)}</strong><p>${h(m.email)}</p></div>${badge(m.role)}</div>`,
            )
            .join(''),
        );
        break;
      }
      case 'audit': {
        const logs = await api('/audit');
        modal(
          'Auditoria · eventos registrados',
          `<div class="audit-list">${logs.map((l) => `<div class="row"><div><strong>${h(l.event)}</strong><p>${h(l.entity_id)} · ${date(l.created_at)}</p><p class="break">${h(l.details)}</p></div></div>`).join('')}</div>`,
        );
        break;
      }
      case 'public-confirm': {
        b.disabled = true;
        const result = await api('/public/confirm', { token: privateToken, accept: true });
        privateSummary.confirmedAt = result.confirmedAt;
        renderPrivate();
        break;
      }
    }
  } catch (e) {
    toast(e.message);
  } finally {
    if (b.isConnected) b.disabled = false;
  }
});
document.addEventListener('change', async (ev) => {
  const el = ev.target;
  try {
    if (el.id === 'sheet-import-file') {
      await inspectSheetFile(el.files[0], sheetContext());
      return;
    }
    const form = el.closest('form');
    if (el.name === 'equipmentId' && el.closest('[data-equipment-row]')) {
      const row = el.closest('[data-equipment-row]');
      if (row.dataset.minimal) {
        const chosen = state.data.equipment.find((e) => e.id === el.value);
        const values = {
          equipmentId: el.value,
          forceNew: !el.value,
          device: row.querySelector('[name=device]').value,
          snapshot: chosen,
          minutes: scaledInteger(inputValue(row.querySelector('[name=equipmentMinutes]'))),
        };
        row.outerHTML = equipmentRow(flowContext(), values);
        syncPreparation(form, flowContext());
        stashDraft();
        updateWizardReview();
        return;
      }
      row.querySelector('[data-equipment-config]').hidden = !!el.value;
      row.dataset.version = state.data.equipment.find((e) => e.id === el.value)?.version || '';
    }
    if (form?.dataset.form === 'financial-cost') syncCostForm(form);
    if (form?.dataset.form === 'company-finance' && el.name === 'mode') {
      form.querySelector('[data-hour-direct]').hidden = el.value !== 'direct';
      form.querySelector('[data-hour-monthly]').hidden = el.value !== 'monthly';
    }
    if (form?.dataset.form === 'financial-simple') {
      if (el.name === 'productId') {
        const p = state.data.product.find((p) => p.id === el.value);
        form.elements.simplePrice.value = p?.price == null ? '' : p.price / 100;
        form.elements.simpleMargin.value =
          (p?.desiredMarginBps ?? state.me.financialSettings?.defaultMarginBps) == null
            ? ''
            : (p?.desiredMarginBps ?? state.me.financialSettings?.defaultMarginBps) / 100;
      }
      updateSimpleControls(form);
      scheduleSimple(form);
    }
    if (form?.dataset.form === 'financial-simulate' && el.name === 'usePlan') {
      form.elements.monthlyFixed.disabled = el.checked;
    }
    if (form?.dataset.form === 'financial-simulate' && el.name === 'productId') {
      const manual = form.querySelector('[data-manual-pricing]');
      manual.hidden = Boolean(el.value);
      if (el.value) {
        form.elements.price.value =
          get('product', el.value)?.price == null ? '' : get('product', el.value).price / 100;
      }
    }
    if (form?.dataset.form === 'financial-simulate') {
      rememberPricing(form);
      if (form.closest('.finance-calculator')) scheduleFinancePreview(form);
      else
        $('#financial-simulation').innerHTML =
          '<p class="notice">Premissas alteradas. Compare novamente para atualizar o resultado.</p>';
    }
    if (form?.dataset.form === 'guided-recipe') {
      if (el.name === 'productId') {
        if (el.value) {
          stashDraft();
          await persistDraft(draftKey(currentFlow));
          await recipeForm(el.value);
          return;
        }
        const p = get('product', el.value),
          rec = state.data.recipe
            .filter((r) => r.productId === p?.id)
            .sort((a, b) => b.number - a.number)[0];
        if (p) form.elements.name.value = p.name;
        for (const key of ['productId', 'version', 'expectedRecipeId'])
          delete currentFlow.context[key];
        if (p)
          Object.assign(currentFlow.context, {
            productId: p.id,
            version: p.version,
            expectedRecipeId: rec?.id || '',
          });
        modalContext = currentFlow.context;
      }
      syncConditionalFields(form);
    }
    if (el.name === 'productId' && el.closest('[data-order-line]')) {
      const price = get('product', el.value)?.price;
      el.closest('[data-order-line]').querySelector('[name=price]').value =
        price != null ? price / 100 : '';
    }
    if (el.name === 'mode' && form?.querySelector('#address-field')) {
      form.querySelector('#address-field').hidden = el.value !== 'delivery';
      form.querySelector('[name=address]').required = el.value === 'delivery';
    }
    if (el.name === 'energyKind') {
      const known = !['unknown', 'none'].includes(el.value);
      $('#energy-fields').hidden = !known;
      $('#gas-mass-field')?.toggleAttribute('hidden', el.value !== 'bottled_lpg');
      for (const name of ['rate', 'unitPrice', 'minutes', 'evidence'])
        el.form.elements[name].required = known;
      el.form.elements.bottleMass.required = known && el.value === 'bottled_lpg';
    }
    if (el.name === 'marketing') {
      $('#marketing-evidence').hidden = !el.checked;
      el.form.elements.marketingEvidence.required = el.checked;
    }
    if (el.name === 'category' && el.closest('[data-purchase-line]')) {
      syncPurchaseCategory(el.closest('[data-purchase-line]'));
    }
    if (el.name === 'ingredientId' && el.closest('[data-guided-line]')) {
      const row = el.closest('[data-guided-line]');
      row.querySelector('[name=referenceAmount]').value = '';
      row.querySelector('[name=referenceTotal]').value = '';
      syncConditionalFields(form);
    }
    if (el.name === 'ingredientId' && el.closest('[data-recipe-line]')) {
      const i = get('ingredient', el.value),
        node = el.closest('[data-recipe-line]').querySelector('[data-unit-label]');
      if (node) node.textContent = `Quanto usa por receita? (${i?.unit || 'unidade-base'})`;
    }
    if (el.type === 'file' && el.name === 'photo') {
      previewPhoto(el);
      el.removeAttribute('capture');
      const photoField = form?.querySelector('[name=photoId]');
      if (photoField && el.files[0]) {
        photoField.value = await upload(el.files[0]);
        el.value = '';
        syncConditionalFields(form);
      }
    }
    if (el.id === 'contacts-file') {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 1000000) throw new Error('Use um arquivo .vcf até 1 MB.');
      contactsPreview(parseVCard(await file.text()));
    }
    if (el.name === 'template') $('#offer-fields').hidden = el.value !== 'offer';
    if (el.id === 'xml-file') {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 1000000) throw new Error('XML deve ter até 1 MB.');
      const parsed = await api('/invoices/parse', { xml: await file.text() });
      if (currentFlow) drafts.delete(draftKey(currentFlow));
      purchaseForm(parsed);
    }
    if (el.id === 'tenant-switch') {
      clearTimeout(draftTimer);
      await api('/tenants/switch', { tenantId: el.value });
      drafts.clear();
      routeMemory.clear();
      assistantPanel = false;
      assistantInvitation = false;
      clearTimeout(assistantTimer);
      contactCandidates = [];
      stopCamera();
      currentLink = null;
      await refresh();
    }
    if (form?.isConnected) stashDraft();
  } catch (e) {
    toast(e.message);
  }
});
document.addEventListener('input', (ev) => {
  const simple = ev.target.closest('[data-form="financial-simple"]');
  if (simple) {
    scheduleSimple(simple);
    return;
  }
  const pricing = ev.target.closest('[data-form="financial-simulate"]');
  if (pricing) {
    if (ev.target.matches('[data-finance-margin]'))
      pricing.elements.marginPercent.value = ev.target.value;
    if (pricing.closest('.finance-calculator')) syncFinanceFields(pricing);
    rememberPricing(pricing);
    if (pricing.closest('.finance-calculator')) scheduleFinancePreview(pricing);
    else
      $('#financial-simulation').innerHTML =
        '<p class="notice">Premissas alteradas. Compare novamente para atualizar o resultado.</p>';
  }
  if (ev.target.closest('#dialog form')) {
    const recipe = ev.target.closest('[data-form=guided-recipe]');
    if (recipe) {
      const row = ev.target.closest('[data-equipment-row]');
      if (
        row &&
        [
          'rate',
          'unitPrice',
          'bottlePrice',
          'bottleMass',
          'equipmentName',
          'equipmentEvidence',
          'tariffSource',
          'tariffDate',
          'measured',
          'profileId',
        ].includes(ev.target.name)
      )
        row.dataset.edited = 'true';
      if (
        row &&
        ['unitPrice', 'bottlePrice'].includes(ev.target.name) &&
        ev.target.value.trim() &&
        !row.querySelector('[name=tariffSource]').value.trim()
      ) {
        row.querySelector('[name=tariffSource]').value = 'Informada pelo usuário neste preparo';
        row.querySelector('[name=tariffDate]').value = new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'America/Sao_Paulo',
        }).format(new Date());
      }
      if (row && ev.target.name === 'equipmentMinutes')
        row.querySelector('[name=timeOrigin]').value = 'manual';
      syncPreparation(recipe, flowContext());
      updateWizardReview();
    }
    stashDraft();
  }
  if (ev.target.id === 'customer-search')
    $('#customer-list').innerHTML = customerList(ev.target.value);
  if (ev.target.id === 'global-search') updateSearch();
  const receive = ev.target.closest('[data-receive-line]');
  if (receive && ev.target.name === 'amount')
    receive.querySelector('[name=expires]').required = numberValue(ev.target.value) > 0;
});

document.addEventListener(
  'submit',
  (ev) => {
    const form = ev.target.closest('form[data-wizard]');
    if (!form) return;
    const step = Number(form.dataset.stepIndex),
      last = form.querySelectorAll('[data-step]').length - 1;
    if (step < last) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (wizardValid(form)) wizardShow(form, step + 1);
      return;
    }
    if (!wizardValid(form, true)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (form.dataset.form === 'produce' && !form.elements.realConfirmed.checked) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      form.elements.realConfirmed.required = true;
      form.elements.realConfirmed.reportValidity();
    }
    if (form.dataset.form === 'receive' && !form.elements.realReceived.checked) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      form.elements.realReceived.required = true;
      form.elements.realReceived.reportValidity();
    }
  },
  true,
);
dialog.addEventListener('cancel', async (ev) => {
  if (!confirmCostQueueClose()) { ev.preventDefault(); return; }
  const form = dialog.querySelector('form[data-wizard]');
  if (form && !draftKinds.includes(form.dataset.form)) {
    if (!confirmUnsavedWizardClose(form)) ev.preventDefault();
    return;
  }
  if (!currentFlow || !draftKinds.includes(currentFlow.kind)) return;
  ev.preventDefault();
  stashDraft();
  clearTimeout(draftTimer);
  try {
    await persistDraft(draftKey(currentFlow));
    dialog.close();
  } catch (e) {
    toast(e.message);
  }
});
window.addEventListener('beforeunload', (ev) => {
  if ([...drafts.values()].some((d) => d.dirty || d.pendingWrite)) {
    ev.preventDefault();
    ev.returnValue = '';
  }
});
dialog.addEventListener('close', () => {
  const restoreSetupFocus = modalContext.setupGuide === true;
  stopCamera();
  contactCandidates = [];
  if (state.me) updateAssistant();
  if (state.me)
    api('/drafts')
      .then((items) => {
        state.drafts = items;
        if (route === 'home' && !dialog.open) {
          render();
          if (restoreSetupFocus) $('[data-action=setup-guide]')?.focus({ preventScroll: true });
        }
      })
      .catch(() => {});
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
});
window.addEventListener('pagehide', stopCamera);
document.addEventListener('click', (ev) => {
  if (!ev.target.closest('.global-search')) {
    const results = $('#search-results');
    if (results) results.hidden = true;
    $('#global-search')?.setAttribute('aria-expanded', 'false');
  }
  if (!ev.target.closest('.profile-menu')) $('.profile-menu')?.removeAttribute('open');
  if (assistantPanel && !ev.target.closest('.assistant-widget')) {
    assistantPanel = false;
    assistantInvitation = false;
    updateAssistant();
  }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (!dialog.open && (assistantPanel || assistantInvitation)) {
      assistantPanel = false;
      assistantInvitation = false;
      updateAssistant();
      $('.assistant-launcher')?.focus();
    }
    const results = $('#search-results');
    if (results) results.hidden = true;
    $('.profile-menu')?.removeAttribute('open');
    if ($('.sidebar.open')) {
      $('.sidebar').classList.remove('open');
      $('.nav-backdrop').hidden = true;
      $('[aria-controls="sidebar"]')?.setAttribute('aria-expanded', 'false');
    }
  }
  if (ev.target.id === 'global-search' && ev.key === 'ArrowDown') {
    $('#search-results :is(button,a)')?.focus();
    ev.preventDefault();
  }
  if (ev.target.closest('.search-results') && ['ArrowDown', 'ArrowUp'].includes(ev.key)) {
    const options = [...$('#search-results').querySelectorAll('button,a')],
      i = options.indexOf(ev.target);
    options[(i + (ev.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    ev.preventDefault();
  }
});
document.addEventListener('submit', async (ev) => {
  const submittedContext = { ...modalContext },
    submittedFlow = currentFlow;
  const form = ev.target.closest('form[data-form]');
  if (!form) return;
  ev.preventDefault();
  const submit = ev.submitter || form.querySelector('[type=submit]');
  if (!submit || submit.disabled || form.dataset.submitting === 'true') return;
  form.dataset.submitting = 'true';
  const submitLabel = submit.textContent,
    submitStates = [...form.querySelectorAll('[type=submit]')].map((el) => ({
      el,
      disabled: el.disabled,
    }));
  for (const { el } of submitStates) el.disabled = true;
  let b;
  try {
    b = formValues(form);
  } catch (e) {
    errorForm(form, e);
    delete form.dataset.submitting;
    for (const { el, disabled } of submitStates) el.disabled = disabled;
    return;
  }
  const kind = form.dataset.form;
  if (['detail-period', 'order-filter', 'cost-select', 'analytics-period'].includes(kind)) {
    try {
      if (b.from && b.to && b.from > b.to)
        throw new Error('A data inicial deve ser anterior ou igual à final.');
      const target =
        kind === 'analytics-period'
          ? 'analytics'
          : kind === 'order-filter'
            ? 'orders'
            : kind === 'cost-select'
              ? 'cost'
              : form.dataset.destination;
      location.hash = routeHref(
        target,
        kind === 'cost-select'
          ? { product: b.product, returnTo: returnHref(b.returnTo) }
          : kind === 'order-filter'
            ? {
                status: b.status,
                from: b.from,
                to: b.to,
                returnTo: routeParams.has('returnTo')
                  ? returnHref(routeParams.get('returnTo'))
                  : null,
              }
            : {
                from: b.from,
                to: b.to,
                returnTo: routeParams.has('returnTo')
                  ? returnHref(routeParams.get('returnTo'))
                  : null,
              },
      );
      analyticsError = '';
    } catch (e) {
      errorForm(form, e);
    } finally {
      delete form.dataset.submitting;
      for (const { el, disabled } of submitStates) el.disabled = disabled;
    }
    return;
  }
  const send = async (url, data, method = 'POST') => {
    if (form._command)
      return api(form._command.url, form._command.data, form._command.method, form._command.key);
    if (submittedFlow && draftKinds.includes(kind)) {
      stashDraft();
      clearTimeout(draftTimer);
      const saved = await persistDraft(draftKey(submittedFlow));
      if (saved)
        data = {
          ...data,
          draft: { key: draftKey(submittedFlow), version: saved.version, scope: saved.scope },
        };
    }
    const command = { url, data, method, key: (form.dataset.key ||= crypto.randomUUID()) };
    form._command = command;
    return api(url, data, method, command.key);
  };
  let done = true,
    nextRoute = null;
  try {
    switch (kind) {
      case 'access-code':
        await api('/access/redeem', { code: b.accessCode, workspace: b.workspace });
        form.elements.accessCode.value = '';
        await refresh();
        done = false;
        break;
      case 'company-finance': {
        const n = (v, scale = 100) => (v === '' || v == null ? null : scaledInteger(v, scale));
        await send(
          '/finance/settings',
          {
            version: state.me.financialSettings?.version || 0,
            expectedTenantId: b.expectedTenantId,
            expectedUserId: b.expectedUserId,
            mode: b.mode,
            hourlyTarget: n(b.hourlyTarget),
            monthlyPay: n(b.monthlyPay),
            productiveMinutes: n(b.productiveHours, 60),
            feesBps: n(b.feesPercent),
            defaultMarginBps: n(b.defaultMarginPercent),
          },
          'PUT',
        );
        break;
      }
      case 'recipe-work': {
        const n = (v) => (v === '' || v == null ? null : numberValue(v));
        await send('/recipes/' + submittedContext.productId + '/work', {
          recipeId: submittedContext.recipeId,
          version: submittedContext.version,
          activeMinutes: n(b.activeMinutes),
          passiveMinutes: n(b.passiveMinutes),
          includedLabor: b.includedLabor === '' ? null : cents(b.includedLabor),
          review: b.review,
          costsReviewed: b.costsReviewed === 'on',
        });
        break;
      }
      case 'product-pricing':
        await send(
          '/products/' + submittedContext.productId + '/pricing',
          {
            version: submittedContext.version,
            desiredMarginBps:
              b.desiredMarginPercent === '' ? null : scaledInteger(b.desiredMarginPercent, 100),
          },
          'PUT',
        );
        break;
      case 'simple-apply': {
        const s = submittedContext.simulation;
        await send('/finance/apply-price', {
          ...submittedContext.input,
          confirm: true,
          expectedPrice: s.selected.price,
          productVersion: s.productVersion,
          recipeId: s.recipeId,
          recipeVersion: s.recipeVersion,
          settingsVersion: s.settingsVersion,
        });
        break;
      }
      case 'ingredient-price':
        await send('/price-references', {
          ingredientId: submittedContext.ingredientId,
          amount: milli(b.amount),
          total: cents(b.total),
          date: b.date,
          source: b.source,
        });
        break;
      case 'financial-simple':
        done = false;
        scheduleSimple(form);
        break;
      case 'finance-month':
        financeError = '';
        location.hash = routeHref('finance', {
          month: b.month,
          product: routeParams.get('product'),
        });
        done = false;
        break;
      case 'financial-goals':
        await send(
          '/finance/goals',
          {
            month: submittedContext.month,
            version: submittedContext.version,
            revenue: b.revenue === '' ? null : cents(b.revenue),
            profit: b.profit === '' ? null : cents(b.profit),
          },
          'PUT',
        );
        break;
      case 'financial-cost':
        if (Array.isArray(submittedContext.costQueue) && (!form.isConnected || submittedContext.costScope !== costSelectionScope() || !state.insights?.finance))
          throw new Error('A empresa ou a sessão mudou. Abra o cadastro novamente.');
        await send(
          submittedContext.id ? `/finance/costs/${submittedContext.id}` : '/finance/costs',
          {
            name: b.name,
            kind: b.kind,
            frequency: b.frequency,
            behavior: b.behavior,
            scope: b.scope,
            includedInRecipe: b.includedInRecipe,
            productId: b.productId,
            evidence: b.evidence,
            amount: b.amount === '' ? null : cents(b.amount),
            businessShareBps:
              b.businessSharePercent == null || b.businessSharePercent === ''
                ? null
                : cents(b.businessSharePercent),
            fixedPart: b.fixedPart == null || b.fixedPart === '' ? null : cents(b.fixedPart),
            version: submittedContext.version,
          },
          submittedContext.id ? 'PUT' : 'POST',
        );
        break;
      case 'financial-cost-status':
        await send(`/finance/costs/${submittedContext.id}/status`, {
          version: submittedContext.version,
          status: submittedContext.status,
        });
        break;
      case 'financial-cost-payment':
        await send('/expenses', {
          description: b.description,
          amount: cents(b.amount),
          date: b.date,
          costId: submittedContext.id,
          costVersion: submittedContext.version,
        });
        break;
      case 'contacts-review': {
        const contacts = [...form.querySelectorAll('[name="contact"]:checked')]
          .map((el) => contactCandidates[Number(el.value)])
          .filter((c) => c && !c.reason)
          .map((c) => ({ name: c.name, phone: c.phone }));
        if (!contacts.length || contacts.length > 100)
          throw new Error('Marque de 1 a 100 contatos para importar.');
        const result = await send('/customers/import', { reviewed: b.reviewed === 'on', contacts });
        dialog.close();
        await refresh();
        toast(
          `${result.imported} ${result.imported === 1 ? 'contato importado' : 'contatos importados'}. ${result.skipped} repetidos ignorados. Nenhuma oferta autorizada automaticamente.`,
        );
        return;
      }
      case 'assistant': {
        let avatarId = b.removeAvatar === 'on' ? '' : b.avatarId || '',
          avatarKind = b.avatarKind;
        const file = form.elements.photo.files[0],
          generate = ev.submitter?.value === 'generate';
        if (generate && !file) throw new Error('Escolha uma foto sua para criar a ilustração.');
        if (file && b.removeAvatar === 'on')
          throw new Error('Escolha entre usar a nova imagem ou voltar ao símbolo padrão.');
        if (file) {
          if (b.authorized !== 'on')
            throw new Error('Confirme que tem autorização para usar a imagem escolhida.');
          submit.textContent = generate ? 'Criando sua personagem…' : 'Salvando imagem…';
          const raw = await fileBase64(file),
            image = await api('/portraits', { base64: raw, authorized: true, generate });
          avatarId = image.id;
          if (generate) avatarKind = 'illustration';
        }
        const preferences = {
          version: state.me.preferences.version,
          assistantName: b.assistantName,
          tone: b.tone,
          assistantEnabled: b.assistantEnabled === 'on',
          popups: b.popups === 'on',
          avatarId,
          avatarKind,
        };
        if (generate) {
          modal(
            'Confira sua ilustração',
            `<img class="portrait-review" src="/api/assets/${h(avatarId)}" alt="Ilustração gerada para sua revisão"><p class="muted">Confira se representa você como deseja. Só será aplicada quando você escolher usá-la.</p><div class="actions">${button('Voltar sem aplicar', 'close')}${button('Usar esta ilustração', 'portrait-use', '', 'primary')}</div>`,
            { preferences },
          );
          submit.textContent = 'Criar ilustração pela foto';
          return;
        }
        state.me.preferences = await send('/preferences', preferences, 'PUT');
        assistantPanel = false;
        assistantInvitation = false;
        render();
        toast('Sua personagem foi salva.');
        return;
      }
      case 'login':
      case 'register': {
        await api('/auth/' + kind, b);
        await refresh();
        return;
      }
      case 'forgot': {
        const result = await api('/auth/forgot', b);
        toast(result.message);
        done = false;
        break;
      }
      case 'reset': {
        await api('/auth/reset', { password: b.password, token: location.hash.slice(1) });
        history.replaceState(null, '', '/');
        authMode = 'login';
        renderAuth();
        toast('Senha atualizada. Entre novamente.');
        return;
      }
      case 'customer':
        await send(
          submittedContext.id ? `/customers/${submittedContext.id}` : '/customers',
          {
            ...b,
            marketing: b.marketing === 'on',
            opposed: b.opposed === 'on',
            version: submittedContext.version,
          },
          submittedContext.id ? 'PUT' : 'POST',
        );
        break;
      case 'product': {
        const photoId = (await upload(form.elements.photo.files[0])) || b.photoId;
        await send(
          submittedContext.id ? `/products/${submittedContext.id}` : '/products',
          {
            ...b,
            price: b.price ? cents(b.price) : null,
            minMargin: b.minMargin === '' ? null : Number(b.minMargin),
            shelfDays: b.shelfDays ? Number(b.shelfDays) : null,
            photoId,
            version: submittedContext.version,
          },
          submittedContext.id ? 'PUT' : 'POST',
        );
        break;
      }
      case 'order': {
        const items = [...form.querySelectorAll('[data-order-line]')].map((l) => ({
          productId: l.querySelector('[name=productId]').value,
          quantity: numberValue(l.querySelector('[name=quantity]').value),
          price: cents(l.querySelector('[name=price]').value),
        }));
        await send(
          submittedContext.id ? `/orders/${submittedContext.id}` : '/orders',
          {
            ...b,
            items,
            discount: cents(b.discount),
            freight: cents(b.freight),
            dueAt: b.dueAt + ':00-03:00',
            version: submittedContext.version,
          },
          submittedContext.id ? 'PUT' : 'POST',
        );
        break;
      }
      case 'ingredient':
        await send(
          submittedContext.id ? `/ingredients/${submittedContext.id}` : '/ingredients',
          { ...b, minimum: milli(b.minimum), version: submittedContext.version },
          submittedContext.id ? 'PUT' : 'POST',
        );
        break;
      case 'purchase': {
        const lines = [...form.querySelectorAll('[data-purchase-line]')].map((l) => {
          const val = (n) => l.querySelector(`[name=${n}]`).value;
          return {
            description: val('description'),
            category: val('category'),
            ingredientId: val('ingredientId'),
            amount: milli(val('amount')),
            total: cents(val('total')),
          };
        });
        await send('/purchases', {
          documentKey: b.documentKey,
          supplier: b.supplier,
          date: b.date,
          lines,
          source: submittedContext.source,
        });
        break;
      }
      case 'receive': {
        const lines = [...form.querySelectorAll('[data-receive-line]')]
          .map((l) => ({
            index: Number(l.dataset.index),
            amount: milli(l.querySelector('[name=amount]').value),
            expires: l.querySelector('[name=expires]').value,
            batch: l.querySelector('[name=batch]').value,
          }))
          .filter((l) => l.amount > 0);
        await send(`/purchases/${submittedContext.id}/receive`, {
          version: submittedContext.version,
          lines,
        });
        break;
      }
      case 'guided-recipe': {
        const saved = await send('/recipes/guided', kitchenInput(form, submittedContext));
        clearTimeout(draftTimer);
        if (submittedFlow) drafts.delete(draftKey(submittedFlow));
        currentFlow = null;
        await refresh();
        modal(
          'Receita salva',
          kitchenSummary(saved, pricingContext()) +
            '<div class="prep-saved-actions">' +
            button('Definir preço de venda', 'product', saved.product.id, 'primary') +
            `<a class="button" href="${h(routeHref('finance', { product: saved.product.id, section: 'simulator' }))}">Simular preço e margem</a>` +
            button('Voltar às receitas', 'close', '', 'ghost') +
            '</div>',
        );
        done = false;
        break;
      }
      case 'recipe': {
        const lines = [...form.querySelectorAll('[data-recipe-line]')].map((l) => ({
          ingredientId: l.querySelector('[name=ingredientId]').value,
          amount: milli(l.querySelector('[name=amount]').value),
        }));
        const energy = { kind: b.energyKind };
        if (!['none', 'unknown'].includes(b.energyKind))
          Object.assign(energy, {
            rateMilli: milli(b.rate),
            minutes: Number(b.minutes),
            unitPrice: cents(b.unitPrice),
            sharePercent: Number(b.sharePercent),
            bottleMassMilli: milli(b.bottleMass),
            measured: b.measured === 'on',
            evidence: b.evidence,
          });
        await send('/recipes', {
          productId: submittedContext.productId,
          activeMinutes: b.activeMinutes === '' ? null : Number(b.activeMinutes),
          passiveMinutes: b.passiveMinutes === '' ? null : Number(b.passiveMinutes),
          yield: Number(b.yield),
          lines,
          energy,
          extra: cents(b.extra),
          extraComplete: b.extraComplete === 'on',
        });
        break;
      }
      case 'produce':
        await send('/production', {
          recipeId: b.recipeId,
          batches: Number(b.batches),
          ...(b.output ? { output: Number(b.output) } : {}),
          expires: b.expires,
        });
        break;
      case 'payment':
        await send(`/orders/${submittedContext.id}/payment`, {
          version: submittedContext.version,
          amount: cents(b.amount),
          method: b.method,
        });
        break;
      case 'loss':
        await send(`/lots/${submittedContext.id}/loss`, {
          version: submittedContext.version,
          amount: milli(b.amount),
          reason: b.reason,
        });
        break;
      case 'expense':
        await send('/expenses', { ...b, amount: cents(b.amount) });
        break;
      case 'defer':
        await send('/reminders', { ...b, entityId: submittedContext.entityId });
        break;
      case 'profile':
        await send('/profile', { name: b.name }, 'PUT');
        break;
      case 'company': {
        const logoId = (await upload(form.elements.photo.files[0])) || b.logoId;
        await send(
          '/company',
          { ...b, logoId, showPhone: b.showPhone === 'on', version: state.me.tenant.version },
          'PUT',
        );
        break;
      }
      case 'member':
        await send('/members', { email: b.email, role: b.role });
        break;
      case 'new-company':
        await send('/tenants', { name: b.name });
        break;
      case 'period': {
        const ins = await api(
          `/insights?from=${encodeURIComponent(b.from)}&to=${encodeURIComponent(b.to)}`,
        );
        $('#ranking').innerHTML = ranking(ins);
        done = false;
        break;
      }
      case 'financial-simulate': {
        const simulationScope = state.me.tenant.id + '|' + state.me.user.id;
        const result = await api('/finance/simulate', {
          ...pricingInput(b),
          month:
            routeParams.get('month') ||
            state.insights.finance?.dashboard?.period.month ||
            localDay().slice(0, 7),
          expectedTenantId: state.me.tenant.id,
          expectedUserId: state.me.user.id,
        });
        if (
          !form.isConnected ||
          simulationScope !== state.me?.tenant.id + '|' + state.me?.user.id
        ) {
          done = false;
          break;
        }
        rememberPricing(form, result);
        if (form.closest('.finance-calculator')) {
          paintFinance(result, form);
          const detail = $('[data-finance-full-analysis]');
          detail.open = true;
          detail.scrollIntoView({ block: 'start', behavior: 'smooth' });
          done = false;
          break;
        }
        $('#financial-simulation').innerHTML = renderPricingResult(result, {
          h,
          cash,
          hiddenMoney: state.me.preferences?.hideMoney,
          month: routeParams.get('month'),
        });
        $('#financial-simulation').scrollIntoView({ block: 'start', behavior: 'smooth' });
        done = false;
        break;
      }
      case 'simulate': {
        const s = await api('/simulate', {
          productId: b.productId,
          discountPercent: Number(b.discountPercent),
        });
        $('#simulation').innerHTML =
          `<div class="notice success"><strong>${cash(s.original)} → ${cash(s.price)}</strong><p>Contribuição: ${s.contribution === null ? 'sem dados' : cash(s.contribution)} / unidade · ${h(s.cost?.state || 'SEM DADOS')}</p>${s.additionalUnitsFactor ? `<p>Para manter a mesma contribuição total: ${s.additionalUnitsFactor}× as unidades, como hipótese matemática. Isso não prevê aumento de vendas.</p>` : ''}<p>${h(s.label)}</p></div>`;
        done = false;
        break;
      }
      case 'message': {
        let link = '';
        const o = get('order', submittedContext.id);
        if (b.template === 'confirm') {
          currentLink = await api(`/orders/${o.id}/link`, { version: o.version });
          link = currentLink.url;
        }
        const draft = await send('/messages', {
          ...b,
          customerId: submittedContext.customerId,
          orderId: o?.id,
          orderVersion: o?.version,
          link,
          discountPercent: Number(b.discountPercent),
        });
        modal(
          'Revise o destinatário e a mensagem',
          `<p><strong>${h(draft.customer)}</strong> · ${h(draft.phone)}</p><label>Mensagem pronta (edite no WhatsApp antes de enviar)<textarea readonly>${h(draft.message)}</textarea></label>${draft.photoId ? `${photo(draft.photoId)}<p class="muted">Foto real do produto. <a href="/api/assets/${h(draft.photoId)}" download="produto.webp">Baixar para anexar manualmente</a></p>` : ''}<p class="muted">${h(draft.notice)}</p><div class="actions">${button('Abrir WhatsApp para revisar e enviar', 'open-whatsapp', '', 'primary')}${button('Copiar texto', 'copy-message')}</div>`,
          { draft },
        );
        done = false;
        break;
      }
      case 'ocr': {
        const assetId = await upload(form.elements.photo.files[0]),
          result = await api('/invoices/ocr', { assetId });
        modal(
          'Leitura assistida · confira cada item',
          `<div class="notice">${h(result.notice)}</div><label>Texto reconhecido · pode conter erros<textarea readonly>${h(result.text)}</textarea></label><div class="actions">${button('Continuar com compra revisada', 'purchase', '', 'primary')}</div>`,
        );
        done = false;
        break;
      }
      default:
        done = false;
    }
    if (done) {
      if (kind === 'financial-cost' && Array.isArray(submittedContext.costQueue)) {
        const sameDialog = form.isConnected && dialog.open && modalContext.costQueue === submittedContext.costQueue;
        if (!sameDialog || submittedContext.costScope !== costSelectionScope()) return;
        currentFlow = null;
        dialog.close();
        try { await refresh(); } catch (e) {
          toast('Gasto salvo. Não foi possível atualizar a lista; consulte os registros antes de continuar.');
          return;
        }
        if (!dialog.open && route === 'finance' && submittedContext.costScope === costSelectionScope())
          openCostSelectionQueue(submittedContext.costQueue, submittedContext.costScope);
        toast('Gasto salvo.');
        return;
      }
      clearTimeout(draftTimer);
      if (submittedFlow) drafts.delete(draftKey(submittedFlow));
      currentFlow = null;
      dialog.close();
      await refresh();
      if (nextRoute) location.hash = nextRoute;
      toast(
        kind === 'order'
          ? 'Encomenda registrada. Abra o pedido para preparar o resumo.'
          : ['recipe', 'guided-recipe'].includes(kind)
            ? 'Receita salva. Os custos já foram recalculados.'
            : 'Registro salvo.',
      );
    }
  } catch (e) {
    errorForm(form, e);
    if (e.status && e.status < 500) {
      delete form.dataset.key;
      delete form._command;
      for (const el of form.querySelectorAll('input,select,textarea')) el.disabled = false;
    } else if (form._command) {
      for (const el of form.querySelectorAll('input,select,textarea')) el.disabled = true;
      form.querySelector('.form-error').textContent +=
        ' O envio não foi confirmado. Tente salvar novamente para verificar o mesmo comando; os campos foram preservados.';
    }
  } finally {
    delete form.dataset.submitting;
    if (submit.isConnected) submit.textContent = submitLabel;
    for (const { el, disabled } of submitStates) if (el.isConnected) el.disabled = disabled;
  }
});
function renderPrivate() {
  root.innerHTML = `<div class="private-shell"><div class="brand"><img src="/brand.svg" alt="">docegestão</div>${summaryMarkup(privateSummary, true)}<div class="summary no-print">${privateSummary.confirmedAt ? `<p class="notice success">Você já confirmou esta versão do resumo.</p>` : `<p class="muted">Confira os itens, quantidades, valores e prazo. Confirmar aceita este resumo; não comprova pagamento, produção ou entrega.</p>${button('Revisei e confirmo este resumo', 'public-confirm', '', 'primary')}`}<p class="muted">Link privado: quem o recebe pode ver este resumo. Não compartilhe com outras pessoas.</p>${button('Imprimir / salvar PDF', 'print', '', 'small ghost')}</div></div>`;
  for (const img of document.querySelectorAll('[data-private-image]'))
    fetch('/api/public/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: privateToken, id: img.dataset.privateImage }),
    })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.blob();
      })
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        img.onload = () => URL.revokeObjectURL(url);
        img.src = url;
      })
      .catch(() => img.remove());
}
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('a[href^="#"]');
  if (
    !a ||
    ev.defaultPrevented ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.shiftKey ||
    ev.altKey ||
    ev.button !== 0 ||
    a.classList.contains('skip-link')
  )
    return;
  routeMemory.set(renderedRoute, { scroll: window.scrollY, focusHref: a.getAttribute('href') });
  if (dialog.open) {
    stashDraft();
    dialog.close();
  }
});
window.addEventListener('hashchange', () => {
  if (!state.me || location.pathname === '/r' || location.pathname === '/reset') return;
  analyticsError = '';
  financeError = '';
  assistantPanel = false;
  assistantInvitation = false;
  stopCamera();
  const old = routeMemory.get(renderedRoute) || {};
  routeMemory.set(renderedRoute, { ...old, scroll: window.scrollY });
  if (dialog.open) {
    stashDraft();
    dialog.close();
  }
  render();
  const saved = routeMemory.get(renderedRoute);
  requestAnimationFrame(() => {
    const section = routeParams.get('section'),
      target =
        route === 'finance' &&
        ['receipts', 'expenses', 'balance', 'simulator', 'result', 'costs', 'goals'].includes(
          section,
        )
          ? document.getElementById(section)
          : null;
    if (target) {
      if (target.tagName === 'DETAILS') target.open = true;
      target.scrollIntoView({ block: 'start' });
      target.querySelector('h2')?.focus({ preventScroll: true });
      return;
    }
    window.scrollTo(0, saved?.scroll || 0);
    const focus = saved?.focusHref
      ? [...document.querySelectorAll('#main a[href]')].find(
          (a) => a.getAttribute('href') === saved.focusHref,
        )
      : null;
    const heading = $('#main h1');
    if (heading) heading.tabIndex = -1;
    (focus || heading)?.focus({ preventScroll: true });
  });
});
async function start() {
  publicEnvironment = await api('/environment').catch(() => ({}));
  if (location.pathname === '/r') {
    try {
      privateToken = location.hash.slice(1);
      privateSummary = await api('/public/view', { token: privateToken });
      renderPrivate();
    } catch (e) {
      root.innerHTML = `<main class="error-page"><h1>Este resumo não está disponível.</h1><p>${h(e.message)}</p><p class="muted">Peça um novo link para a empresa que atende seu pedido.</p></main>`;
    }
    return;
  }
  if (location.pathname === '/reset') {
    renderAuth();
    return;
  }
  try {
    await refresh();
  } catch (e) {
    if (e.code === 'ACCESS_CODE_REQUIRED') renderAdmission();
    else if (e.status === 401) renderAuth();
    else
      root.innerHTML = `<div class="error-page"><h1>Não foi possível abrir o aplicativo.</h1><p>${h(e.message)}</p>${button('Tentar novamente', 'auth-login')}</div>`;
  }
}
window.addEventListener('hashchange', () => {
  if (!pendingSetupTask) return;
  const task = onboarding(state).tasks.find((t) => t.id === pendingSetupTask);
  pendingSetupTask = null;
  if (task && route === task.route)
    Promise.resolve(runSetupTask(task)).catch((e) => toast(e.message));
});
start();
