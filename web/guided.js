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
          title: 'O que você prepara?',
          hint: 'Comece pelo que sabe. Preço de venda, foto e custos complementares podem ficar para depois.',
          content: `<div class="fields">${select('Produto do catálogo · opcional', 'productId', [['', 'Cadastrar um novo doce'], ...state.data.product.filter((p) => p.kind !== 'resale').map((p) => [p.id, p.name])], productId)}${field('Nome do doce', 'name', p?.name || '', 'text', 'required maxlength="120" placeholder="Ex.: Brownie tradicional"')}${select(
            'Como você prepara?',
            'preparation',
            [
              ['baked', 'Assado · brownie, bolo e similares'],
              ['heated', 'Aquecido · brigadeiro e similares'],
              ['cold', 'Sem aquecimento'],
            ],
            rec?.preparation || 'baked',
          )}<p class="muted small-note">Revende pronto? Use Cadastrar produto: não precisa de receita de fabricação.</p><div class="fields">${field('Quantos doces esta receita rende?', 'yield', rec?.yield || '', 'number', 'required min="1" max="100000" step="1"')}<div id="guided-lines">${(rec?.lines || [{}]).map((l) => guidedLine(c, l)).join('')}</div>${c.button('Adicionar ingrediente', 'add-guided-line', '', 'small')}</div></div>`,
        },
        {
          label: 'Preparo e custos',
          title: 'Preparo e custos',
          hint: 'Trabalho e equipamentos ficam separados. Pode completar depois.',
          content: kitchenForm(c, rec),
        },
        {
          label: 'Resultado',
          title: 'Resultado da receita',
          hint: 'O sistema calcula o que já sabe e mostra o que falta. Salvar não movimenta estoque nem dinheiro.',
          content:
            '<div data-review></div>' +
            c.check(
              'Conferi os custos apresentados sem duplicidades',
              'costsReviewed',
              rec?.work?.costsReviewed,
            ) +
            '<div class="notice">O custo permanecerá parcial enquanto energia, embalagem e demais componentes aplicáveis não forem conferidos. Você poderá completar na receita.</div>',
        },
      ],
      'Salvar receita',
    ),
  };
}
export function renderJourney(c) {
  return renderSetupRibbon(c);
}
