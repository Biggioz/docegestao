import { kitchenForm } from './kitchen.js';
import { renderSetupRibbon } from './onboarding.js';
import { icon } from './icons.js';
export function guidedLine(c, line = {}) {
  const { state, h, field, select, button } = c;
  const reference = state.insights?.recipeReferences?.find(
    (p) => p.ingredientId === line.ingredientId,
  )?.reference;
  return `<div class="line-editor" data-guided-line><input type="hidden" name="sourceIngredient" value=""><p data-source-ingredient class="notice" hidden></p><div class="fields">${select('Ingrediente ou embalagem', 'ingredientId', [['', '+ Cadastrar ingrediente aqui'], ...state.data.ingredient.map((i) => [i.id, `${i.name} · ${i.unit}`])], line.ingredientId || '')}<div data-new-ingredient ${line.ingredientId ? 'hidden' : ''}>${field('Nome do ingrediente ou embalagem', 'newName', '', 'text', `${line.ingredientId ? '' : 'required'} maxlength="160" placeholder="Ex.: Açúcar refinado"`)}${select(
    'Como você mede?',
    'unit',
    [
      ['g', 'Gramas'],
      ['ml', 'Mililitros'],
      ['un', 'Unidades'],
    ],
    'g',
  )}</div>${field('Quantidade usada na receita', 'amount', line.amount != null ? line.amount / 1000 : '', 'number', 'required min="0.001" step="0.001" inputmode="decimal"')}<details data-reference class="recipe-reference" ${reference ? '' : 'open'}><summary>${reference ? 'Alterar preço de referência' : 'Informar preço · pode ser depois'}</summary><p data-price-origin class="muted small-note">${reference ? h(reference.sourceKind === 'stock-average' ? 'Média ponderada do saldo apto. Origem nos lotes; referência manual não substitui esse estoque.' : `Preço ${reference.sourceKind === 'manual' ? 'informado' : 'da compra'} de ${reference.date}. Em branco, reutilizamos essa referência.`) : 'Sem preço conhecido, o custo fica parcial. Pode completar depois.'}</p><div class="form-grid">${field('Quantidade comprada (g / ml / un)', 'referenceAmount', '', 'number', 'min="0.001" step="0.001" placeholder="Ex.: 1000"')}${field('Valor pago por essa quantidade (R$)', 'referenceTotal', '', 'number', 'min="0.01" step="0.01" placeholder="Ex.: 36,00"')}</div><small>Ex.: comprou 1 kg de chocolate por R$ 36? Informe 1000 g e R$ 36,00. Embalagem individual: quantidade comprada em unidades e valor do pacote. Não registra compra ou estoque.</small></details></div>${button('Remover desta receita', 'remove-line', '', 'small ghost')}</div>`;
}
export function portionLine(c, line = {}, unit = 'un') {
  return `<div class="line-editor" data-portion-line><div class="fields">${c.field('Nome do formato', 'portionName', line.name || '', 'text', 'maxlength="120" placeholder="Ex.: Brownie 60 g"')}${c.select('Unidade da porção', 'portionUnit', [['un','Unidades'],['g','Gramas'],['ml','Mililitros']], line.unit || unit)}${c.field('Quantidade da receita por produto', 'portionAmount', line.amount == null ? '' : line.amount / 1000, 'number', 'min="0.001" max="1000000" step="0.001"')}${c.field('Quantos pretende fazer? · opcional', 'portionQty', line.quantity ?? '', 'number', 'min="1" max="1000000" step="1"')}</div>${c.button('Remover formato', 'remove-line', '', 'small ghost')}</div>`;
}

export function guidedFlow(c, productId = '') {
  const { state, get, h, field, select, wizardForm } = c,
    p = get('product', productId),
    rec =
      p &&
      state.data.recipe.filter((r) => r.productId === p.id).sort((a, b) => b.number - a.number)[0];
  return {
    kind: 'guided-recipe',
    title: p ? `Receita · ${h(p.name)}` : 'Nova receita',
    context: {
      ...(p ? { productId: p.id, version: p.version } : {}),
      ...(rec ? { expectedRecipeId: rec.id } : {}),
    },
    content: wizardForm(
      'guided-recipe',
      [
        {
          label: 'Ingredientes',
          title: 'O que vai na receita?',
          hint: 'Use ingredientes cadastrados ou adicione os que faltam.',
          content: `<div class="fields">${select('Produto', 'productId', [['', 'Novo doce'], ...state.data.product.filter((p) => p.kind !== 'resale').map((p) => [p.id, p.name])], productId)}${field('Nome do doce', 'name', p?.name || '', 'text', 'required maxlength="120" placeholder="Ex.: Brownie tradicional"')}<p class="muted small-note">Revende pronto? Use Cadastrar produto: não precisa de receita de fabricação.</p><div class="fields"><div id="guided-lines">${(rec?.lines || [{}]).map((l) => guidedLine(c, l)).join('')}</div>${c.button('Adicionar ingrediente', 'add-guided-line', '', 'small')}</div></div>`,
        },
        {
          label: 'Preparo e custos',
          title: 'Preparo e custos',
          hint: 'Trabalho e equipamentos ficam separados. Pode completar depois.',
          content: `<div class="fields">${select(
            'Como você prepara?',
            'preparation',
            [
              ['baked', 'Assado · brownie, bolo e similares'],
              ['heated', 'Aquecido · brigadeiro e similares'],
              ['cold', 'Sem aquecimento'],
            ],
            rec?.preparation || 'baked',
          )}</div>` + kitchenForm(c, rec),
        },
        {
          label: 'Rendimento',
          title: 'Quanto rende?',
          hint: 'Informe as unidades comerciais. Se souber, registre também o peso ou volume pronto, sem conversões automáticas.',
          content: `<div class="fields">${field('Rendimento da receita (unidades)', 'yield', rec?.yield || '', 'number', 'required min="1" max="100000" step="1"')}<details class="optional"${rec?.output ? ' open' : ''}><summary>Peso ou volume da receita pronta</summary>${select('Unidade', 'outputUnit', [['', 'Não informar'], ['g', 'Gramas'], ['ml', 'Mililitros']], rec?.output?.unit || '')}<div data-output-amount ${rec?.output ? '' : 'hidden'}>${field('Quantidade pronta na unidade escolhida', 'outputAmount', rec?.output?.amount == null ? '' : rec.output.amount / 1000, 'number', 'min="0.001" max="1000000" step="0.001"')}</div><small>Esta medida é a receita inteira, não o peso de cada doce.</small></details></div>`,
        },
        {
          label: 'Produtos',
          title: 'O que você faz com esta receita?',
          hint: 'Simule os formatos e quantidades que pretende produzir. Você pode completar depois.',
          content: `<details class="optional"${rec?.portionScenarios?.length ? ' open' : ''}><summary>Simular um ou vários formatos de produto</summary><p class="small-note">Use a mesma unidade do rendimento escolhido. A simulação não vincula produtos do catálogo nem reserva estoque.</p><div id="portion-lines">${(rec?.portionScenarios || []).map(l => portionLine(c,l,rec?.output?.unit || 'un')).join('')}</div>${c.button('Adicionar formato', 'add-portion-line', '', 'small')}<div data-portion-summary aria-live="polite"></div></details>`,
        },
        {
          label: 'Resultado',
          title: 'Resultado da receita',
          hint: 'Confira o custo e o rendimento antes de salvar.',
          content:
            '<div data-review></div>' +
            c.check(
              'Conferi os custos apresentados sem duplicidades',
              'costsReviewed',
              rec?.work?.costsReviewed,
            ) +
            '<p class="muted small-note">Custos não conferidos permanecem parciais. Salvar não movimenta estoque nem dinheiro.</p>',
        },
      ],
      'Salvar receita',
    ),
  };
}
export function renderJourney(c) {
  return renderSetupRibbon(c);
}
