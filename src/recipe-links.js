import { repository } from './db.js';
import { integer, fail } from './security.js';
import { costRecipe } from './operations.js';
import { compositionCost } from './recipe-composition.js';

// Vínculos são revisões aditivas. Receitas e produções anteriores não são editadas.
export function saveComposition(db, ctx, productId, body) {
  const r = repository(db, ctx), product = r.get('product', productId);
  if (product.version !== body.productVersion) fail('O produto mudou. Reabra a composição.', 409);
  const previous = currentComposition(r, productId);
  if ((previous?.id || '') !== (body.expectedCompositionId || ''))
    fail('A composição mudou. Reabra antes de salvar.', 409);
  if (!Array.isArray(body.components) || !body.components.length || body.components.length > 100)
    fail('Inclua de 1 a 100 receitas.');
  const seen = new Set();
  const components = body.components.map(line => {
    const rec = r.get('recipe', line.recipeId);
    if (seen.has(rec.id)) fail('Agrupe o uso da mesma receita.');
    seen.add(rec.id);
    if (rec.version !== line.recipeVersion) fail('A receita mudou. Confira o vínculo.', 409);
    if (!['g', 'ml', 'un'].includes(line.unit)) fail('Unidade inválida.');
    // Rendimento em massa/volume nunca é deduzido do rendimento legado em doces.
    const output = rec.output || { amount: rec.yield * 1000, unit: 'un' };
    if (output.unit !== line.unit) fail('A receita precisa de rendimento na unidade escolhida.');
    return { recipeId: rec.id, recipeVersion: rec.version,
      amount: integer(line.amount, 'o consumo por produto', 1, 1000000000), unit: line.unit };
  });
  return r.create('product-composition', {
    productId, previousId: previous?.id || null, number: (previous?.number || 0) + 1,
    components, createdBy: ctx.userId,
  });
}
export function currentComposition(r, productId) {
  return r.list('product-composition').filter(x => x.productId === productId)
    .sort((a, b) => b.number - a.number)[0] || null;
}
export function quoteComposition(r, productId) {
  r.get('product', productId);
  const composition = currentComposition(r, productId);
  if (!composition) return { composition: null, cost: null };
  const cost = compositionCost(composition.components, id => {
    const rec = r.get('recipe', id), own = costRecipe(r, rec);
    const output = rec.output || { amount: rec.yield * 1000, unit: 'un' };
    return { id: rec.id, version: rec.version, outputAmount: output.amount,
      outputUnit: output.unit, ownCost: own.total, state: own.state };
  });
  cost.missing.push('Trabalho, complementos e embalagem da composição ainda não integrados');
  cost.state = 'INCOMPLETO';
  cost.total = null;
  return { composition, cost };
}
