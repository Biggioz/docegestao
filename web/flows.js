import { icon } from './icons.js';
export function customerFlow(c, id) {
  const p = c.get('customer', id) || {},
    { field, check, formStart, formEnd } = c;
  return {
    title: id ? 'Editar cliente' : 'Quem é seu cliente?',
    context: { id, version: p.version },
    content:
      formStart('customer') +
      `<p class="form-intro">Só o essencial para começar. O contato fica salvo para suas próximas encomendas.</p><div class="fields">${field('Como seu cliente se chama?', 'name', p.name || '', 'text', 'required maxlength="120" autocomplete="name"')}${field('WhatsApp com DDD · pode ser depois', 'phone', p.phone || '', 'tel', 'placeholder="(11) 99999-9999" autocomplete="tel"')}<details class="optional" ${p.email || p.marketing || p.opposed ? 'open' : ''}><summary>E-mail e preferências de contato · opcional</summary><div class="fields">${field('E-mail · opcional', 'email', p.email || '', 'email', 'autocomplete="email"')}${check('O cliente autorizou receber ofertas individuais', 'marketing', p.marketing)}<div id="marketing-evidence" ${p.marketing ? '' : 'hidden'}>${field('Como e quando ele autorizou?', 'marketingEvidence', p.marketingEvidence || '', 'text', `maxlength="300" ${p.marketing ? 'required' : ''}`)}</div>${check('O cliente pediu para não receber ofertas', 'opposed', p.opposed)}<small class="muted small-note">Um contato de encomenda não autoriza publicidade. Nenhuma mensagem é enviada automaticamente.</small></div></details></div>` +
      formEnd('Salvar cliente'),
  };
}
export function productFlow(c, id) {
  const p = c.get('product', id) || {},
    { field, select, wizardForm } = c;
  return {
    title: id ? 'Editar produto' : 'Vamos cadastrar seu produto',
    context: { id, version: p.version },
    content: wizardForm(
      'product',
      [
        {
          label: 'Seu produto',
          title: 'O que você vende?',
          hint: 'Nome e preço alimentam o catálogo e as próximas encomendas.',
          content: `<div class="fields">${field('Nome do produto', 'name', p.name || '', 'text', 'required maxlength="120" placeholder="Ex.: Brownie tradicional"')}${field('Preço de venda (R$) · pode definir depois', 'price', p.price ? p.price / 100 : '', 'number', 'min="0.01" max="100000" step="0.01" inputmode="decimal"')}${select(
            'Você produz ou revende pronto?',
            'kind',
            [
              ['made', 'Eu produzo'],
              ['resale', 'Revendo pronto'],
            ],
            p.kind || 'made',
          )}</div>`,
        },
        {
          label: 'Foto e cuidados',
          title: 'Deixe o produto com a sua cara',
          hint: 'A foto é opcional. A validade deve seguir o que você já verificou no seu produto.',
          content: `<div class="fields"><label class="photo-upload">${icon('camera')}<span>Adicionar uma foto real do produto</span><small>JPG, PNG ou WebP · até 5 MB · pode ser depois</small><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"><span class="capture-hint">No celular, você pode escolher uma foto ou usar a câmera.</span>${p.photoId ? `<img class="photo-preview" src="/api/assets/${c.h(p.photoId)}" alt="Foto atual do produto">` : ''}<span data-photo-preview></span></label><button type="button" data-action="camera-file" data-id="photo" class="secondary small">${icon('camera')} Tirar foto do produto</button><input type="hidden" name="photoId" value="${c.h(p.photoId || '')}">${field('Qual validade você já utiliza? (dias)', 'shelfDays', p.shelfDays ?? '', 'number', 'min="1" max="365" step="1" inputmode="numeric"')}<small class="muted small-note">O sistema não determina validade de alimentos. Confira suas condições de produção e conservação.</small><details class="optional"><summary>Meta de contribuição · pode ser ajustada depois</summary><div>${field('Meta mínima para acompanhar custos (%)', 'minMargin', p.minMargin ?? '', 'number', 'min="0" max="99" step="1"')}<p class="muted small-note">Escolha sua meta quando conhecer custos e necessidades do negócio. Não há margem universal.</p></div></details></div>`,
        },
      ],
      'Salvar produto',
    ),
  };
}
export function orderFlow(c, id) {
  const { state, button, wizardForm, select, field, orderLine, dateInput, h } = c;
  if (!id && !state.data.product.some((p) => !['archived', 'trashed'].includes(p.catalogStatus)))
    return {
      title: 'Vamos preparar sua primeira encomenda',
      context: {},
      content: `<div class="help-list"><p class="muted">Cadastre um produto para registrar a encomenda. Você pode informar o preço agora ou diretamente no pedido, sem precisar cadastrar uma receita.</p>${button(icon('box') + ' Cadastrar produto', 'product', '', 'primary')}</div>`,
    };
  const o = c.get('order', id) || {};
  return {
    title: id ? 'Revisar encomenda' : 'Nova encomenda',
    context: { id, version: o.version },
    content: wizardForm(
      'order',
      [
        {
          label: 'Cliente e itens',
          title: 'Para quem e quais produtos?',
          hint: 'Nós recuperamos o contato, os preços e as fotos do seu catálogo.',
          content: `<div class="fields">${select(
            'Escolha o cliente',
            'customerId',
            [['', 'Selecione ou cadastre um cliente'], ...state.data.customer.map((c) => [c.id, `${c.name} · ${c.phone || 'sem WhatsApp'}`])],
            o.customerId,
            'required',
          )}<details class="inline-create" ${state.data.customer.length ? '' : 'open'}><summary>${state.data.customer.length ? 'Não encontrei o cliente · cadastrar aqui' : 'Cadastrar meu primeiro cliente aqui'}</summary><div class="fields">${field('Nome do novo cliente', 'quickName', '', 'text', 'maxlength="120"')}${field('WhatsApp do novo cliente · opcional', 'quickPhone', '', 'tel', 'placeholder="DDD + número"')}${button('Salvar e selecionar cliente', 'quick-customer', '', 'small')}</div></details><div id="order-lines">${(o.items || [{}]).map(orderLine).join('')}</div>${button(icon('plus') + ' Adicionar outro produto', 'add-order-line', '', 'small')}</div>`,
        },
        {
          label: 'Prazo e valores',
          title: 'Como o cliente vai receber?',
          hint: 'Peça o endereço apenas se houver entrega. Horários no fuso de Brasília.',
          content: `<div class="fields">${field('Data e horário combinados', 'dueAt', dateInput(o.dueAt), 'datetime-local', 'required')}${select(
            'Como o cliente recebe?',
            'mode',
            [
              ['pickup', 'Retirada'],
              ['delivery', 'Entrega'],
            ],
            o.mode || 'pickup',
          )}<label id="address-field" ${o.mode === 'delivery' ? '' : 'hidden'}>Endereço para entrega<input name="address" value="${h(o.address || '')}" maxlength="400" ${o.mode === 'delivery' ? 'required' : ''}></label><div class="form-grid">${field('Desconto no pedido (R$)', 'discount', (o.discount || 0) / 100, 'number', 'min="0" step="0.01" required inputmode="decimal"')}${field('Frete combinado (R$)', 'freight', (o.freight || 0) / 100, 'number', 'min="0" step="0.01" required inputmode="decimal"')}</div><details class="optional" ${o.notes ? 'open' : ''}><summary>Observações para o cliente · opcional</summary><div><label>O que deve aparecer no resumo?<textarea name="notes" maxlength="500" placeholder="Ex.: retirar na portaria">${h(o.notes || '')}</textarea></label><small>Este texto será compartilhado no resumo privado.</small></div></details></div>`,
        },
        {
          label: 'Conferir',
          title: 'Tudo certo para registrar?',
          hint: 'Confira os itens, valores e o combinado antes de salvar.',
          content:
            '<div data-review></div><div class="notice">Salvar registra a encomenda. Confirmação do cliente, produção, entrega e pagamento continuam como etapas separadas.</div>',
        },
      ],
      id ? 'Salvar alteração e atualizar versão' : 'Confirmar encomenda',
    ),
  };
}
export function recipeFlow(c, productId) {
  const { state, button, field, select, check, wizardForm, recipeLine, h } = c;
  if (!state.data.ingredient.length)
    return {
      title: 'Quais ingredientes você usa?',
      context: {},
      content: `<p class="form-intro">Cadastre os ingredientes da receita uma vez. Depois, reaproveitamos nomes, unidades e preços das compras.</p>${button(icon('plus') + ' Cadastrar ingrediente', 'ingredient', '', 'primary')}`,
    };
  const p = c.get('product', productId),
    rec =
      state.data.recipe
        .filter((r) => r.productId === productId)
        .sort((a, b) => b.number - a.number)[0] || {},
    e = rec.energy || {},
    known = !['none', 'unknown'].includes(e.kind || 'unknown');
  return {
    title: `Receita · ${h(p.name)}`,
    context: { productId },
    content: wizardForm(
      'recipe',
      [
        {
          label: 'Sua receita',
          title: 'Quanto usa e quanto rende?',
          hint: 'Selecione os ingredientes que já cadastrou. As unidades acompanham cada ingrediente.',
          content: `<div class="fields">${rec.id ? `<div class="origin-note">${icon('check')} Já sabemos a receita v${rec.number}. Salvar cria uma nova versão.</div>` : ''}${field('Quantas unidades esta receita rende?', 'yield', rec.yield || '', 'number', 'min="1" step="1" required inputmode="numeric"')}<div id="recipe-lines">${(rec.lines || [{}]).map(recipeLine).join('')}</div>${button(icon('plus') + ' Adicionar ingrediente ou embalagem', 'add-recipe-line', '', 'small')}${field('Tempo ativo por receita (min) · pode completar depois', 'activeMinutes', rec.work?.activeMinutes ?? '', 'number', 'min="0" step="1"')}${field('Forno ou espera sem trabalho (min) · opcional', 'passiveMinutes', rec.work?.passiveMinutes ?? '', 'number', 'min="0" step="1"')}<small>Valor da hora vem da empresa. Espera não vira trabalho ativo.</small></div>`,
        },
        {
          label: 'Preparo e custos',
          title: 'Como você prepara?',
          hint: 'Pode completar os custos depois. O resultado ficará identificado como parcial.',
          content: `<div class="fields">${select(
            'Usa gás ou eletricidade no preparo?',
            'energyKind',
            [
              ['unknown', 'Ainda não sei · completar depois'],
              ['none', 'Não usa aquecimento · conferido'],
              ['electric', 'Eletricidade'],
              ['bottled_lpg', 'GLP de botijão'],
              ['piped_gn', 'Gás natural canalizado'],
              ['piped_lpg', 'GLP canalizado'],
            ],
            e.kind || 'unknown',
          )}<div id="energy-fields" ${known ? '' : 'hidden'}><div class="form-grid">${field('Consumo do equipamento por hora', 'rate', e.rateMilli ? e.rateMilli / 1000 : '', 'number', `min="0.001" step="0.001" ${known ? 'required' : ''} inputmode="decimal"`)}${field('Preço por kg / m³ / kWh (R$)', 'unitPrice', e.unitPrice ? e.unitPrice / 100 : '', 'number', `min="0.01" step="0.01" ${known ? 'required' : ''} inputmode="decimal"`)}${field('Minutos do ciclo + pré-aquecimento', 'minutes', e.minutes || '', 'number', `min="1" step="1" ${known ? 'required' : ''}`)}${field('Parcela do ciclo para esta receita (%)', 'sharePercent', e.sharePercent ?? 100, 'number', 'min="1" max="100" step="1"')}<div id="gas-mass-field" ${e.kind === 'bottled_lpg' ? '' : 'hidden'}>${field('Massa real do seu botijão (kg)', 'bottleMass', e.bottleMassMilli ? e.bottleMassMilli / 1000 : '', 'number', `min="0.001" step="0.001" ${e.kind === 'bottled_lpg' ? 'required' : ''}`)}</div>${field('De onde veio a informação de consumo?', 'evidence', e.evidence || '', 'text', `maxlength="250" ${known ? 'required' : ''} placeholder="Ex.: medição ou manual do forno"`)}</div><p class="muted small-note" id="energy-unit-hint">Eletricidade: kWh/h; botijão: kg/h; gás canalizado: m³/h. O preço do kg é o valor da recarga dividido pela massa do botijão. O pré-aquecimento entra uma vez no ciclo.</p>${check('O consumo foi medido, não apenas estimado', 'measured', e.state === 'MEDIDO')}</div>${field('Outros custos que você conhece por receita (R$)', 'extra', (rec.extra || 0) / 100, 'number', 'min="0" step="0.01" required inputmode="decimal"')}${check('Conferi embalagem e os demais custos aplicáveis', 'extraComplete', rec.extraComplete)}<small class="muted small-note">Inclua embalagem nos ingredientes ou em outros custos uma única vez.</small></div>`,
        },
        {
          label: 'Conferir',
          title: 'Confira sua ficha de receita',
          hint: 'Os mesmos ingredientes e rendimento alimentam estoque, custo e planejamento.',
          content: '<div data-review></div>',
        },
      ],
      'Salvar receita e calcular custo',
    ),
  };
}
export function produceFlow(c, options = {}) {
  const { state, button, field, select, check, wizardForm } = c;
  if (!state.data.recipe.length)
    return {
      title: 'Uma receita antes da fornada',
      context: {},
      content: `<p class="form-intro">A receita informa o que foi consumido e quanto a produção rendeu. Monte uma ficha para o seu produto primeiro.</p>${button('Ver minhas receitas ' + icon('arrow'), 'navigate', 'recipes', 'primary')}`,
    };
  const latest = state.data.recipe.filter(
    (r) => !state.data.recipe.some((x) => x.productId === r.productId && x.number > r.number),
  );
  return {
    title: 'Registrar produção realizada',
    context: {},
    content: wizardForm(
      'produce',
      [
        {
          label: 'O que você fez',
          title: 'Qual produção aconteceu?',
          hint: 'Este registro é para a fornada realizada. Apenas planejar não consome ingredientes.',
          content: `<div class="fields">${select(
            'Produto e receita utilizada',
            'recipeId',
            latest.map((r) => [
              r.id,
              `${c.get('product', r.productId)?.name} · v${r.number} · ${r.yield} un./receita`,
            ]),
            options.recipeId,
          )}${field('Quantas receitas / fornadas você fez?', 'batches', options.batches || 1, 'number', 'min="1" step="1" required inputmode="numeric"')}${field('Quantas unidades realmente ficaram prontas?', 'output', '', 'number', 'min="1" step="1" placeholder="Deixe vazio para usar o rendimento da receita" inputmode="numeric"')}${field('Qual a validade conferida do produto?', 'expires', '', 'date', 'required')}</div>`,
        },
        {
          label: 'Conferir e registrar',
          title: 'Confira antes de atualizar o estoque',
          hint: 'Ingredientes aptos serão consumidos e os produtos prontos entrarão no estoque.',
          content: `<div data-review></div><div class="confirm-box"><strong>Esta produção já foi feita?</strong>${check('Confirmo as quantidades produzidas e a validade informada', 'realConfirmed')}<p>O registro não entrega encomendas e não recebe pagamentos.</p></div>`,
        },
      ],
      'Confirmar produção realizada',
    ),
  };
}
export function purchaseFlow(c, parsed) {
  const { field, wizardForm, button, purchaseLine, localDay } = c;
  return {
    title: 'Registrar compra',
    context: { source: parsed ? 'XML' : 'manual' },
    content: wizardForm(
      'purchase',
      [
        {
          label: 'Sua compra',
          title: 'Vamos aproveitar os dados da nota?',
          hint: 'Importe um XML ou digite os dados. A compra só será registrada depois da revisão.',
          content: `<div class="fields"><label class="photo-upload">${icon('receipt')}<span>Importar XML da nota de compra · opcional</span><small>Os dados serão sugeridos para você conferir.</small><input type="file" id="xml-file" accept=".xml,text/xml,application/xml"></label>${parsed ? '<div class="origin-note">' + icon('check') + ' Dados extraídos do XML. Confira referência, fornecedor e data.</div>' : ''}${field('Referência da compra · chave ou identificação única', 'documentKey', parsed?.documentKey || '', 'text', 'required maxlength="100"')}${field('Onde você comprou?', 'supplier', parsed?.supplier || '', 'text', 'required maxlength="160"')}${field('Quando comprou?', 'date', parsed?.date || localDay(), 'date', 'required')}</div>`,
        },
        {
          label: 'Conferir itens',
          title: 'O que foi comprado para o seu negócio?',
          hint: 'Identifique os itens que usa nas receitas. Itens pessoais ficam fora do estoque.',
          content: `<div id="purchase-lines">${(parsed?.lines || [{}]).map(purchaseLine).join('')}</div>${button(icon('plus') + ' Adicionar outro item', 'add-purchase-line', '', 'small')}`,
        },
        {
          label: 'Revisar compra',
          title: 'Confira antes de registrar a compra',
          hint: 'Valores e quantidades devem estar conferidos. Recebimento físico e pagamento vêm depois.',
          content:
            '<div data-review></div><div class="notice">Salvar esta compra não aumenta estoque nem registra saída de dinheiro. Depois, confirme o que chegou e registre o pagamento efetivamente feito.</div>',
        },
      ],
      'Salvar compra revisada',
    ),
  };
}
export function receiveFlow(c, id) {
  const p = c.get('purchase', id),
    { field, wizardForm, check, h } = c;
  return {
    title: 'Confirmar o que chegou',
    context: { id, version: p.version },
    content: wizardForm(
      'receive',
      [
        {
          label: 'Itens recebidos',
          title: 'O que chegou de verdade?',
          hint: 'Confira a quantidade, o lote e a validade. Use zero para um item que ainda não chegou.',
          content: p.lines
            .map((l, index) =>
              l.ingredientId && l.received < l.amount
                ? `<div class="line-editor" data-receive-line data-index="${index}"><h3>${h(l.description)}</h3><p class="muted small-note">Falta receber ${(l.amount - l.received) / 1000} ${h(c.get('ingredient', l.ingredientId)?.unit)}</p><div class="form-grid">${field('Quantidade recebida agora (' + c.get('ingredient', l.ingredientId).unit + ')', 'amount', (l.amount - l.received) / 1000, 'number', `min="0" max="${(l.amount - l.received) / 1000}" step="0.001" required inputmode="decimal"`)}${field('Validade conferida do lote', 'expires', '', 'date', 'required')}${field('Identificação do lote · opcional', 'batch', '', 'text', 'maxlength="100"')}</div></div>`
                : '',
            )
            .join(''),
        },
        {
          label: 'Revisar entrada',
          title: 'Vamos atualizar seu estoque?',
          hint: 'Somente estas quantidades entrarão como lotes de ingredientes disponíveis.',
          content: `<div data-review></div><div class="confirm-box">${check('Conferi os produtos recebidos, as quantidades e as validades', 'realReceived')}</div><p class="review-caption">Receber ingredientes não significa pagar a compra nem consumir insumos.</p>`,
        },
      ],
      'Confirmar recebimento físico',
    ),
  };
}
