import { formValues, scaledInteger } from './number-inputs.js';
import { icon } from './icons.js';
import { routeHref } from './routes.js';
const value = (v) => (v == null ? '' : v / 100);
export function renderCompanyFinance(c) {
  const s = c.state.me.financialSettings || { version: 0 },
    { field, select, formStart, formEnd } = c;
  return `<section class="card" id="finance-settings"><h2>Minha empresa · Finanças</h2><p>Cadastre uma vez. Receitas e simulações reutilizam esta referência.</p>${formStart('company-finance')}<input type="hidden" name="expectedTenantId" value="${c.h(c.state.me.tenant.id)}"><input type="hidden" name="expectedUserId" value="${c.h(c.state.me.user.id)}"><div class="fields">${select(
    'Como quer definir sua hora?',
    'mode',
    [
      ['direct', 'Definir um valor por hora'],
      ['monthly', 'Me ajude a calcular'],
    ],
    s.mode || 'direct',
  )}<div data-hour-direct ${s.mode === 'monthly' ? 'hidden' : ''}>${field('Quanto vale uma hora do seu trabalho? (R$)', 'hourlyTarget', value(s.hourlyTarget), 'number', 'min="0" step="0.01"')}</div><div data-hour-monthly ${s.mode === 'monthly' ? '' : 'hidden'}>${field('Quanto quer receber por mês? (R$)', 'monthlyPay', value(s.monthlyPay), 'number', 'min="0" step="0.01"')}${field('Horas produtivas disponíveis por mês', 'productiveHours', s.productiveMinutes == null ? '' : s.productiveMinutes / 60, 'number', 'min="0.02" step="0.01"')}<p class="muted">Desconte pausas, compras e administração. A sugestão usa a fração original, sem arredondar sua hora antes do cálculo.</p></div><details class="optional"><summary>Taxas e margem de referência · opcional</summary>${field('Taxas sobre cada venda (%) · zero se conferiu que não há', 'feesPercent', value(s.feesBps), 'number', 'min="0" max="99.99" step="0.01"')}${field('Margem de contribuição desejada (%) · pode definir depois', 'defaultMarginPercent', value(s.defaultMarginBps), 'number', 'min="0" max="99.99" step="0.01"')}<p class="muted">É a sobra após os custos e seu trabalho, antes das contas mensais. Cada produto pode ter sua própria margem.</p></details><p class="muted">Referência econômica para simular. Não registra salário, retirada ou pagamento.</p></div><div class="form-actions"><button class="primary" type="submit">Salvar referência da empresa</button></div></form></section>`;
}
export function renderRecipeWork(c, p, rec) {
  const w = rec.work || {},
    { field, check, select, formStart, formEnd } = c;
  return `${formStart('recipe-work')}<p>Receita de ${c.h(p.name)} · versão ${rec.number}. Salvar cria outra versão e preserva produções anteriores.</p><div class="fields">${field('Tempo de trabalho ativo por receita (min)', 'activeMinutes', w.activeMinutes ?? '', 'number', 'min="0" step="1"')}<small>Tempo preparando, montando e embalando. Forno e espera sem atividade ficam separados.</small>${field('Forno, espera ou descanso sem trabalho ativo (min) · opcional', 'passiveMinutes', w.passiveMinutes ?? '', 'number', 'min="0" step="1"')}${select(
    'De onde veio esse tempo?',
    'review',
    [
      ['estimated', 'Minha estimativa'],
      ['observed', 'Observei na produção'],
    ],
    w.review || 'estimated',
  )}<details class="optional" open><summary>Conferir o que já está no custo</summary>${field('Meu trabalho já incluído nos extras da receita (R$) · zero se não incluiu', 'includedLabor', value(w.includedLabor), 'number', 'min="0" step="0.01"')}${check('Conferi ingredientes, energia, embalagem e extras sem repetir meu trabalho ou taxas', 'costsReviewed', w.costsReviewed)}<p class="muted">O valor da hora vem de Minha empresa. Custos ausentes continuam parciais mesmo após esta conferência.</p></details></div>${formEnd('Salvar nova versão da receita')}`;
}
export function renderProductPricing(c, p) {
  return `${c.formStart('product-pricing')}<p>${c.h(p.name)} · preço atual ${c.cash(p.price)}. A margem orienta sugestões, sem mudar o preço atual.</p>${c.field('Margem de contribuição desejada (%) · em branco usa a referência da empresa', 'desiredMarginPercent', value(p.desiredMarginBps), 'number', 'min="0" max="99.99" step="0.01"')}<p class="muted">Sobra após custos variáveis, taxas e seu trabalho. Ainda deve cobrir as contas mensais.</p>${c.formEnd('Salvar margem do produto')}<button type="button" class="ghost small" data-action="price-history" data-id="${c.h(p.id)}">Histórico de preços revisados</button>`;
}
export function simpleInput(form) {
  const b = formValues(form),
    n = (k, scale = 1) => (b[k] === '' || b[k] == null ? undefined : scaledInteger(b[k], scale));
  return {
    productId: b.productId,
    intent: b.intent,
    marginBps: n('simpleMargin', 100),
    price: n('simplePrice', 100),
    multiplierBps: b.intent === 'multiple' ? n('simpleMultiplier', 10000) : undefined,
    costReductionBps: n('costReduction', 100),
    simulatedUnits: n('simulatedUnits'),
    month: b.month,
  };
}
export function renderSimpleSimulator(c) {
  const { state, h, field, select, formStart } = c,
    settings = state.me.financialSettings || {},
    p = state.data.product.find((p) => p.id === c.productId) || state.data.product.find((p) => !['archived', 'trashed'].includes(p.catalogStatus)),
    margin = p?.desiredMarginBps ?? settings.defaultMarginBps;
  return `<section class="card finance-simple" id="simulator"><div class="finance-panel-heading"><h2>${icon('trend')} Quanto devo cobrar pelo meu doce?</h2></div>${formStart('financial-simple')}${select(
    'Produto',
    'productId',
    state.data.product.map((p) => [p.id, p.name]),
    p?.id || c.productId,
  )}<input type="hidden" name="month" value="${h(c.month)}"><div data-simple-result aria-live="polite"><p class="muted">Recuperando receita, tempo e referências da empresa…</p></div><label class="simple-intent">O que você quer entender?<select name="intent"><option value="price" selected>Preço de venda</option><option value="margin">Margem desejada</option><option value="multiple">Multiplicador do custo</option><option value="cost">E se eu reduzir meus custos?</option><option value="goal">Quantas unidades para minha meta?</option></select></label><div data-simple-control="margin" hidden>${field('Margem desejada (%)', 'simpleMargin', value(margin), 'number', 'min="0" max="99.99" step="0.01"')}</div><div data-simple-control="price">${field('Preço que quero testar (R$)', 'simplePrice', value(p?.price), 'number', 'min="0.01" step="0.01"')}</div><div data-simple-control="multiple" hidden>${field('Multiplicador do custo (ex.: 2)', 'simpleMultiplier', '', 'number', 'min="0.01" max="100" step="0.01"')}<small>Sobre materiais, preparo e trabalho; taxas de venda são descontadas na margem.</small></div><div data-simple-control="cost" hidden>${field('Redução hipotética nos materiais, energia e extras (%)', 'costReduction', 0, 'number', 'min="0" max="100" step="1"')}<small>Não altera compras ou a receita. Seu trabalho é mantido.</small></div><div data-simple-control="goal" hidden>${field('Quantidade de vendas do cenário · não é previsão', 'simulatedUnits', 100, 'number', 'min="1" max="10000000" step="1"')}</div><div class="simple-actions"><button type="button" class="ghost small" data-action="simple-reset">Restaurar simulação</button><button type="button" class="small" data-action="simple-price-review" disabled>Revisar e atualizar preço do produto</button></div><p data-simple-status role="status"></p></form></section>`;
}
export function renderSimpleResult(s, c) {
  if (!s) return '<p class="muted">Confira os dados para atualizar o cenário.</p>';
  const cash = c.cash,
    selected = s.selected,
    exact = !s.missing.length,
    price = selected?.price,
    costHref = c.h(routeHref('cost', { product: s.productId, returnTo: routeHref('finance', { product: s.productId, month: c.month, section: 'simulator' }) })),
    margin = exact && selected?.marginBps != null ? (c.hiddenMoney ? '••••' : (selected.marginBps / 100).toLocaleString('pt-BR') + '%') : 'A conferir';
  return `<div class="simple-kpis"><div><small>${exact ? 'Custo por unidade' : 'Custo conhecido · parcial'}</small><strong><a href="${costHref}">${cash(s.variableUnitCost ?? s.knownUnitCost)} ${icon('arrow')}</a></strong></div><div><small>${s.intent === 'price' ? 'Vou vender por' : 'Preço do cenário'}</small><strong>${price == null ? 'A conferir' : cash(price)}</strong></div><div><small>Minha margem</small><strong>${margin}</strong></div><div><small>Fico com</small><strong>${exact && selected ? cash(selected.unitEconomicProfit) : 'A conferir'}</strong><small>Antes das despesas fixas</small></div></div><p class="simple-scope">${c.h(s.scope)}</p>${exact && selected ? `<details class="optional"><summary>Resultado no mês simulado</summary><div class="simple-scenario"><strong>Em ${selected.monthlyUnits} unidades</strong><span>${cash(selected.monthly?.economicProfit)} para cobrir contas e resultado</span><small>Se vender essa quantidade, neste preço e nestas condições. Não é previsão.</small></div></details>` : ''}${s.missing.length ? `<div class="simple-next"><strong>Ainda não consigo recomendar um preço completo.</strong><span>Falta conferir: ${c.h(s.missing.slice(0, 3).join(', '))}${s.missing.length > 3 ? ' e outras informações' : ''}.</span></div>` : ''}<details class="optional"><summary>De onde vêm estes dados?</summary><div class="simple-sources"><button type="button" data-action="recipe-work" data-id="${c.h(s.productId)}">Receita v${s.recipeNumber ?? 'a cadastrar'} · tempo ativo ${s.sources.recipe.activeMinutes ?? 'a informar'} min</button><a href="${c.h(routeHref('settings', { section: 'finance-settings', product: s.productId, returnTo: routeHref('finance', { product: s.productId, month: c.month }) }))}">Minha empresa · hora ${cash(s.sources.settings.hourlyTarget)} · taxas e referências</a><button type="button" data-action="product-pricing" data-id="${c.h(s.productId)}">Margem · ${s.sources.margin.origin === 'simulation' ? 'cenário em teste' : s.sources.margin.origin === 'product' ? 'produto' : 'referência da empresa'}</button><a href="${c.h(routeHref('cost', { product: s.productId, returnTo: routeHref('finance', { product: s.productId, month: c.month }) }))}">Ingredientes, custos e fontes de preço</a></div></details>`;
}
export function simpleNext(s, c) {
  const why =
    '<button type="button" class="finance-advice-text" data-action="finance-explain">Por quê?</button>';
  if (!s) return '';
  const w = s.sources.recipe,
    missing = s.missing;
  const action =
    w.id == null
      ? '<button data-action="guided-recipe" class="button">Cadastrar receita</button>'
      : w.activeMinutes == null
        ? `<button data-action="recipe-work" data-id="${c.h(s.productId)}" class="button">Informar tempo da receita</button>`
        : s.sources.settings.hourlyTarget == null
          ? `<a class="button" href="${routeHref('settings', { section: 'finance-settings', product: s.productId, returnTo: routeHref('finance', { product: s.productId, month: c.month }) })}">Calcular minha hora</a>`
          : missing.some((x) => x === 'taxas e tributos')
            ? `<a class="button" href="${routeHref('settings', { section: 'finance-settings', product: s.productId, returnTo: routeHref('finance', { product: s.productId, month: c.month }) })}">Conferir taxas de venda</a>`
            : missing.some((x) => x.includes('margem desejada'))
              ? `<button class="button" data-action="product-pricing" data-id="${c.h(s.productId)}">Definir margem do produto</button>`
              : s.reference?.missing?.length
                ? `<button class="button" data-action="recipe" data-id="${c.h(s.productId)}">Conferir custos da receita</button>`
                : missing.length
                  ? `<button data-action="recipe-work" data-id="${c.h(s.productId)}" class="button">Conferir receita</button>`
                  : `<a class="button" href="${routeHref('finance', { section: 'simulator', product: s.productId, month: c.month })}">Simular melhoria</a>`;
  return `<div class="finance-advice-copy"><span>${icon('sparkle')} O que posso melhorar agora?</span><h2>${missing.length ? 'Complete uma informação para decidir melhor.' : 'Compare seus caminhos antes de decidir.'}</h2><p>${missing.length ? c.h(missing[0]) + '. O restante continua disponível.' : 'Teste preço, margem ou uma economia hipotética, sem alterar registros.'}</p></div><div class="finance-advice-actions">${action}${why}</div>`;
}
