import { scaledInteger } from './number-inputs.js';
import { renderLiveSummary, renderUnitCost } from './finance-visual.js';
import { routeHref } from './routes.js';

export function pricingInput(b) {
  const n = (key, scale = 1) =>
    b[key] === '' || b[key] == null ? null : scaledInteger(b[key], scale);
  return {
    productId: b.productId || undefined,
    price: n('price', 100),
    batchCost: n('batchCost', 100),
    yield: n('yield'),
    marginBps: n('marginPercent', 100),
    workMinutes: n('workMinutes'),
    hourlyTarget: n('hourlyTarget', 100),
    monthlyPay: n('monthlyPay', 100),
    productiveMinutes: n('productiveHours', 60),
    monthlyFixed: n('monthlyFixed', 100),
    monthlyUnits: n('monthlyUnits'),
    feesBps: n('feesPercent', 100),
    includedLabor: n('includedLabor', 100),
    costsReviewed: b.costsReviewed === 'on',
    marketId: b.marketId || undefined,
    marketComparable: b.marketComparable === 'on',
    usePlan: b.usePlan === 'on',
    monthlyProfitTarget: n('monthlyProfitTarget', 100),
  };
}

export function renderPricingForm(c) {
  const { state, h, field, select, formStart, formEnd } = c;
  return `<section class="card ${c.compactFinance ? 'finance-calculator' : ''}" id="simulator"><details data-finance-simulator ${c.expanded || c.compactFinance ? 'open' : ''}><summary ${c.compactFinance ? 'hidden' : ''}>Simular custo, preço e minha hora</summary><h2 tabindex="-1">${c.compactFinance ? 'Calculadora de preço' : 'Meu preço paga meu trabalho?'}</h2>${c.compactFinance ? '' : '<p class="muted">Compare caminhos antes de decidir. Use custos da receita ou simule uma receita avulsa. Nada será salvo no catálogo.</p>'}${formStart('financial-simulate')}
  ${c.compactFinance ? '<div class="finance-price-workbench">' : ''}<div class="form-grid pricing-primary">${c.compactFinance ? '<div data-finance-unit-cost>' + renderUnitCost(null, c) + '</div>' : ''}${select('Produto', 'productId', [['', 'Receita avulsa'], ...state.data.product.map((p) => [p.id, p.name])], c.productId || '')}
  ${field(c.compactFinance ? 'Preço a testar (R$)' : 'Preço que quero testar por unidade (R$)', 'price', state.data.product.find((p) => p.id === c.productId)?.price == null ? '' : state.data.product.find((p) => p.id === c.productId).price / 100, 'number', 'min="0" max="100000" step="0.01"')}
  ${field(c.compactFinance ? 'Margem após meu trabalho (%)' : 'Margem desejada após meu trabalho (%)', 'marginPercent', '', 'number', 'min="0" max="99.99" step="0.01"')}${c.compactFinance ? '<label class="finance-margin-slider">Ajustar margem<input type="range" data-finance-margin min="0" max="99" step="1" value="0" aria-label="Ajustar margem desejada" aria-valuetext="Margem ainda não definida"></label>' : ''}
  ${field(c.compactFinance ? 'Tempo ativo por receita (min)' : 'Minutos de trabalho para uma receita', 'workMinutes', '', 'number', 'min="0" max="100000" step="1"')}
  ${field(c.compactFinance ? 'Valor da minha hora (R$)' : 'Quanto quero receber por hora (R$)', 'hourlyTarget', '', 'number', 'min="0" step="0.01"')}</div>${c.compactFinance ? '<div data-finance-live-summary aria-live="polite">' + renderLiveSummary(null, c) + '</div></div><details class="finance-extra-assumptions"><summary>Conferir custos, taxas e outras premissas</summary>' : ''}
  <details class="optional"><summary>Calcular minha hora a partir da meta mensal</summary><p>Use horas produtivas realistas, descontando atendimento, compras, pausas e administração. Se informar a hora acima, ela prevalece.</p><div class="form-grid">${field('Remuneração mensal desejada (R$)', 'monthlyPay', '', 'number', 'min="0" step="0.01"')}${field('Horas produtivas disponíveis no mês', 'productiveHours', '', 'number', 'min="0.02" max="1666" step="0.01"')}</div></details>
  <details class="optional" ${c.compactFinance ? '' : 'open'}><summary>Custos e volume que preciso conferir</summary><p class="muted">Informe zero quando confirmou que não há custo. Em branco significa que ainda falta saber.</p><label class="check"><input name="usePlan" type="checkbox">Usar custos mensais cadastrados e atribuídos ao produto, sem somá-los novamente aos fixos abaixo.</label><div class="form-grid">
  ${field('Parcela dos custos fixos mensais deste produto (R$)', 'monthlyFixed', '', 'number', 'min="0" step="0.01"')}
  ${field('Unidades que planejo vender por mês deste produto', 'monthlyUnits', '', 'number', 'min="1" max="10000000" step="1"')}
  ${field('Taxas e tributos sobre o preço de venda (%)', 'feesPercent', '', 'number', 'min="0" max="99.99" step="0.01"')}
  ${field('Meu trabalho já incluído no custo de uma receita (R$)', 'includedLabor', '', 'number', 'min="0" step="0.01"')}</div><p class="muted">Fixos: aluguel, contador, tributo mensal. Exclua daqui sua remuneração; ela será tratada pelo valor da hora. Divida esses custos entre produtos uma única vez. Trabalho já incluído: pró-labore ou mão de obra própria na receita; informe 0 se ainda não incluiu. Taxas percentuais entram somente aqui.</p>
  <div data-manual-pricing ${c.productId ? 'hidden' : ''}><h3>Somente para receita avulsa</h3><div class="form-grid">${field('Custo total conhecido de uma receita (R$)', 'batchCost', '', 'number', 'min="0" step="0.01"')}${field('Quantas unidades ela rende?', 'yield', '', 'number', 'min="1" max="10000000" step="1"')}</div><p class="muted">Ao escolher um produto, usamos custo e rendimento da última receita, com suas fontes e pendências.</p></div></details>
  <details class="optional"><summary>Quero descobrir a margem pela minha meta de lucro</summary><p>Informe somente a parcela de lucro que este produto deve gerar por mês, depois de pagar seu trabalho. O preço e a margem serão derivados dos seus custos e do volume informado. Não atribua a meta inteira a todos os produtos.</p>${field('Lucro mensal desejado deste produto (R$)', 'monthlyProfitTarget', '', 'number', 'min="0" max="1000000" step="0.01"')}<p class="muted">Ao preencher, esta meta orienta a sugestão. A margem percentual acima continua disponível para comparação.</p></details>
  <label class="check"><input type="checkbox" name="costsReviewed">Conferi ingredientes, embalagens, perdas, energia e custos extras, sem repetir fixos, taxas ou meu trabalho.</label>
  <details class="optional"><summary>Comparar com uma referência pública de estudo</summary><p class="muted">Duas observações verificadas em 06/11/2026, sem média de mercado e sem margem conhecida. Escolha somente se fizer sentido para seu produto.</p>${select(
    'Referência de estudo',
    'marketId',
    [
      ['', 'Sem referência'],
      ['demarchi-brownie-60', 'Brownie com nozes 60 g · De Marchi SP'],
      ['comcarinho-brownie-60', 'Brownie aprox. 60 g · Com Carinho'],
    ],
  )}<label class="check"><input type="checkbox" name="marketComparable">Conferi peso, qualidade, canal, região, embalagem, frete e pedido mínimo para esta comparação.</label></details>
  ${c.compactFinance ? '</details><p class="finance-small-note">O preço não muda no catálogo. Campos em branco são dados a conferir.</p>' : ''}<div class="form-actions"><button class="${c.compactFinance ? 'secondary small' : 'primary'}" type="submit">${c.compactFinance ? 'Ver análise completa' : 'Comparar cenários'}</button>${c.compactFinance ? '<span data-finance-preview-status role="status"></span>' : ''}</div></form></details></section>${c.compactFinance ? '' : '<div id="financial-simulation" aria-live="polite"></div>'}`;
}

export function renderPricingResult(s, c) {
  const { h, cash } = c,
    percent = (v) => (v == null ? 'Sem base' : (v / 100).toLocaleString('pt-BR') + '%');
  const back = routeHref('finance', { section: 'simulator', product: s.productId, month: c.month });
  const costLink = routeHref('cost', { product: s.productId, returnTo: back });
  const known = (s.breakdown || []).reduce((total, x) => total + (x.value ?? 0), 0);
  const main = s.scenarios.find(
    (x) =>
      x.label === (s.goalPrice != null ? 'Meta de lucro mensal deste produto' : 'Meta escolhida'),
  );
  return `<section class="card"><h2>${s.recommendation ? 'Preço calculado para sua meta' : 'Simulação parcial'}</h2>
  ${s.recommendation ? `<p class="big-value">${cash(s.recommendation.price)} / unidade</p><p>${h(s.recommendation.reason)}</p>` : `<div class="notice">Falta conferir: ${s.missing.map(h).join(', ')}. Os valores abaixo são condicionais e podem subestimar custos.</div>`}
  <p>Meta de remuneração: ${cash(s.inputs.hourlyTarget)} / hora. Trabalho por receita: ${cash(s.laborTarget)}; desconto adicional no resultado: ${cash(s.addedLabor)} (parte ainda não incluída).</p>
  ${s.capacity ? `<p class="notice ${s.capacity.feasible ? 'success' : ''}">Para o volume informado: ${s.capacity.batches} receitas inteiras, ${s.capacity.requiredMinutes} minutos ativos/mês; você dispõe de ${s.capacity.availableMinutes}. ${s.capacity.feasible ? 'O tempo ativo informado cabe nessa disponibilidade.' : 'O volume excede suas horas. Revise tempo ou quantidade antes de decidir.'} Equipamentos, atendimento, destino de sobras e demanda ainda precisam de validação.</p>` : ''}
  ${main?.monthly ? `<div class="finance-monthly"><strong>Se vender ${s.inputs.volume} unidades neste preço</strong><p>Faturamento simulado: ${cash(main.monthly.revenue)} · após custos e trabalho: ${cash(main.monthly.economicProfit)} · margem econômica do mês: ${percent(main.monthly.marginBps)}.</p><small>Hipótese, sem previsão. Os totais mensais são calculados no agregado, sem multiplicar custos unitários arredondados.</small></div>` : ''}
  <div class="grid two"><section class="finance-chart"><h3>O que mais pesa no custo?</h3><p class="muted">Custos conhecidos por receita, antes das taxas sobre venda. Toque para conferir ou editar a premissa.</p>${(
    s.breakdown || []
  )
    .map((x) => {
      const label = `<span>${h(x.label)}</span><strong>${cash(x.value)}</strong>${!c.hiddenMoney && x.value != null && known > 0 ? `<meter min="0" max="${known}" value="${x.value}" aria-label="${h(x.label)} no custo conhecido"></meter>` : ''}`;
      if (x.source === 'plan' && s.plan)
        return `<a class="finance-bar" href="${h(routeHref('finance', { section: 'costs', month: c.month }))}">${label}</a>`;
      return x.source === 'work' || x.source === 'plan'
        ? `<button type="button" class="finance-bar" data-action="financial-edit-input" data-id="${x.source === 'work' ? 'hourlyTarget' : 'monthlyFixed'}">${label}</button>`
        : s.productId
          ? `<a class="finance-bar" href="${h(costLink)}">${label}</a>`
          : `<button type="button" class="finance-bar" data-action="financial-edit-input" data-id="batchCost">${label}</button>`;
    })
    .join(
      '',
    )}</section><section class="finance-chart"><h3>Compare caminhos</h3><p class="muted">Preço e sobra por receita. Toque em um cenário para testar o preço, sem salvar no produto.</p>${s.scenarios.map((x) => `<button type="button" class="finance-bar" data-action="financial-scenario" data-id="${x.price}"><span>${h(x.label)} · ${cash(x.price)}/un.</span><strong>${cash(x.economicProfit)} após trabalho</strong>${!c.hiddenMoney ? `<meter min="0" max="${Math.max(1, ...s.scenarios.map((v) => Math.abs(v.economicProfit)))}" value="${Math.max(0, x.economicProfit)}" aria-label="Sobra positiva de ${h(x.label)} por receita"></meter>` : ''}</button>`).join('')}<p class="muted">Volume menor e custo maior são testes de resistência, não previsões. Um resultado negativo aparece em texto; a barra mostra somente sobra positiva.</p></section></div>
  <div class="actions"><button type="button" class="small" data-action="financial-edit-input" data-id="monthlyUnits">Revisar volume</button><button type="button" class="small" data-action="financial-edit-input" data-id="workMinutes">Revisar meu tempo</button>${s.productId ? `<a class="button small" href="${h(costLink)}">Receita e custos</a>` : ''}<a class="button small" href="${h(routeHref('production', { returnTo: back }))}">Conferir produção</a><a class="button small" href="${h(routeHref('stock', { returnTo: back }))}">Conferir estoque</a></div>
  ${s.scenarios.length ? `<details class="optional"><summary>Ver todos os números e fórmulas</summary><div class="table-wrap" tabindex="0" role="region" aria-label="Comparação de cenários, role horizontalmente para ver todas as colunas"><table><thead><tr><th>Cenário</th><th>Preço / un.</th><th>Receita</th><th>Custos e taxas</th><th>Fixos rateados</th><th>Resultado antes do trabalho adicional</th><th>Após trabalho</th><th>Margem</th><th>Disponível / hora</th></tr></thead><tbody>${s.scenarios.map((x) => `<tr><td>${h(x.label)}<p>${x.units} un. / receita · ${x.monthlyUnits} un. / mês</p></td><td>${cash(x.price)}</td><td>${cash(x.revenue)}</td><td>${cash(x.variableCost + x.fees)}</td><td>${cash(x.fixedAllocated)}</td><td>${cash(x.managerialProfit)}</td><td>${cash(x.economicProfit)}</td><td>${percent(x.marginBps)}</td><td>${cash(x.availableHourly)}</td></tr>`).join('')}</tbody></table></div><p class="muted">Resultados por receita. Disponível por hora inclui remuneração já embutida e resultado residual; não é salário garantido. Ponto de equilíbrio na margem escolhida: ${s.scenarios.find((x) => x.label === 'Meta escolhida')?.breakEvenUnits ?? 'sem base suficiente'} unidades/mês, hipótese de custos e preço constantes.</p></details>` : ''}
  ${s.market ? `<details open><summary>Referência pública e limites</summary><p><a href="${h(s.market.source)}" target="_blank" rel="noopener noreferrer">${h(s.market.product)}</a> · ${cash(s.market.price)} · ${h(s.market.region)} · ${h(s.market.channel)}. Observada em ${h(s.market.observedOn)}. ${s.market.stale ? 'Referência vencida para decisão atual.' : ''}</p><p>${h(s.market.notice)}</p>${s.market.scenario ? `<p>Ao preço observado, resultado após trabalho: ${cash(s.market.scenario.economicProfit)} por receita, margem ${percent(s.market.scenario.marginBps)}. ${s.market.scenario.economicProfit < 0 ? 'Esse preço não cobre suas premissas. Revise custos, tamanho, canal ou posicionamento.' : 'Valide aceitação e custos antes de decidir.'}</p>` : `<p>${s.market.comparable ? 'Comparabilidade confirmada, mas faltam dados financeiros para calcular o cenário.' : 'Comparabilidade ainda não confirmada; nenhum preço foi aplicado à simulação.'}</p>`}</details>` : ''}
  <details><summary>Como foi calculado</summary><p>${h(s.formula)}</p><p>${h(s.notice)}</p><p>Fonte: ${s.recipeId ? `receita ${h(s.recipeId)}, revisão ${h(s.recipeNumber)}` : 'valores avulsos informados nesta simulação'}. Custos conhecidos da receita: ${cash(s.inputs.batchCost)}; rendimento: ${s.inputs.units ?? 'não informado'}.</p>${s.reference ? `<p>Composição: ${s.reference.components.map((x) => `${h(x.name)} ${cash(x.cost)} (${h(x.date)})`).join('; ')}. Energia e extras seguem a ficha.</p>` : ''}</details></section>`;
}
