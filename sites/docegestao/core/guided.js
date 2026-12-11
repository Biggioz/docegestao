import { kitchenEnergy } from './kitchen.js';
import { portionScenarios } from './recipe-composition.js';
import { simpleSimulation } from './simple-finance.js';
import { preparationSummary } from './preparation.js';
import { repository } from './db.js';
import { ingredient, recipe, latestRecipe, costRecipe, today, day } from './operations.js';
import { productData } from './domain.js';
import { text, integer, fail } from './security.js';

export const normalizeName = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
export function provenance(ctx, origin, source, completeness = 'sufficient', dependencies = []) {
  return {
    origin,
    review: 'confirmed',
    completeness,
    source,
    responsible: ctx.userId,
    date: new Date().toISOString(),
    version: 1,
    dependencies,
  };
}
export function priceReference(db, ctx, b) {
  const r = repository(db, ctx),
    i = r.get('ingredient', b.ingredientId),
    date = day(b.date || today());
  if (date > today()) fail('A referência não pode ter data futura.');
  return r.create('price-reference', {
    ingredientId: i.id,
    amount: integer(b.amount, 'a quantidade da referência', 1, 1000000000),
    total: integer(b.total, 'o valor da referência', 1, 100000000),
    date,
    evidence: text(
      b.evidence || 'Informado e confirmado no cadastro da receita',
      'a origem do preço',
      250,
    ),
    provenance: provenance(ctx, 'manual', { type: 'manual-price', ingredientId: i.id }),
  });
}
// Rendimento físico é uma referência adicional; nunca substitui a contagem legada de doces.
export function recipePhysicalOutput(raw) {
  if (raw == null || raw.unit === '') return null;
  if (!['g', 'ml'].includes(raw.unit)) fail('Escolha gramas ou mililitros para o rendimento físico.');
  return { unit: raw.unit, amount: integer(raw.amount, 'o rendimento físico em milésimos', 1, 1000000000) };
}
// A água estimada ocupa o campo existente de extras somente quando é o único extra.
export function recipeWaterEstimate(raw, extraKinds, manualExtra) {
  if (raw == null) return null;
  if (extraKinds !== 'water' || manualExtra != null)
    fail('Use o cálculo de água separado apenas quando ela for o único custo adicional.');
  const missing = [];
  const optional = (v, label, max) => {
    if (v == null || v === '') { missing.push(label); return null; }
    return integer(v, label, 0, max);
  };
  const litersMilli = optional(raw.litersMilli, 'volume de água', 1000000000);
  const tariff = optional(raw.tariff, 'tarifa marginal por m³', 100000000);
  const source = text(raw.source || '', 'a origem da tarifa de água', 250, false);
  const date = raw.date ? day(raw.date) : null;
  if (!source) missing.push('origem da tarifa de água');
  if (!date) missing.push('data da tarifa de água');
  if (date && date > today()) fail('A data da tarifa não pode ser futura.');
  // Milésimos de litro / 1.000.000 = m³. Tarifa em centavos por m³.
  const cost = missing.length ? null : Number((BigInt(litersMilli) * BigInt(tariff) + 500000n) / 1000000n);
  if (cost != null) integer(cost, 'o custo de água por receita', 0, 10000000);
  return { litersMilli, tariff, source, date, cost, state: missing.length ? 'INCOMPLETO' : 'ESTIMADO', missing, formulaVersion: 1 };
}

export function guidedRecipe(db, ctx, b) {
  const r = repository(db, ctx);
  const name = text(b.name, 'o nome do doce', 120);
  if (!['baked', 'heated', 'cold'].includes(b.preparation))
    fail('Escolha como prepara este doce. Revenda pode ser cadastrada diretamente em Produtos.');
  let p;
  if (b.productId) {
    p = r.get('product', b.productId);
    if (['archived', 'trashed'].includes(p.catalogStatus))
      fail('Restaure o produto antes de cadastrar uma nova receita.', 409);
    if (normalizeName(p.name) !== normalizeName(name))
      fail('O nome vem do produto selecionado. Para mudar o nome, edite o produto.');
    if (p.kind === 'resale') fail('Produto de revenda não exige receita de fabricação.');
    if (
      p.version !== b.productVersion ||
      (latestRecipe(r, p.id)?.id || '') !== (b.expectedRecipeId || '')
    )
      fail('O produto ou a receita mudou. Reabra antes de salvar.', 409);
  } else {
    if (r.list('product').some((p) => normalizeName(p.name) === normalizeName(name)))
      fail('Já existe um produto com este nome. Selecione-o para continuar.', 409);
    p = r.create('product', {
      ...productData(db, ctx, { name, price: null, shelfDays: null }),
      provenance: { name: provenance(ctx, 'manual', null) },
    });
  }
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 100)
    fail('Inclua de 1 a 100 ingredientes.');
  const lines = b.lines.map((l) => {
    let i;
    if (l.ingredientId) i = r.get('ingredient', l.ingredientId);
    else {
      const data = ingredient({ name: l.name, unit: l.unit });
      const duplicate = r
        .list('ingredient')
        .find((x) => normalizeName(x.name) === normalizeName(data.name));
      if (duplicate)
        fail(
          `Confira o ingrediente já cadastrado: ${duplicate.name}. Selecione-o; não vamos unir automaticamente.`,
          409,
        );
      i = r.create('ingredient', {
        ...data,
        provenance: {
          name: provenance(ctx, 'manual', null),
          unit: provenance(ctx, 'manual', null),
        },
      });
    }
    if (l.reference) priceReference(db, ctx, { ...l.reference, ingredientId: i.id });
    return { ingredientId: i.id, amount: integer(l.amount, 'a quantidade usada', 1, 1000000000) };
  });
  const previous = latestRecipe(r, p.id);
  const output = recipePhysicalOutput(b.physicalOutput);
  const water = b.journey === true ? recipeWaterEstimate(b.waterEstimate, b.extraKinds, b.extra) : null;
  if (water && b.includedLabor > 0) fail('O valor estimado da água não inclui trabalho. Confira o trabalho já incluído.');
  const extra = water ? water.cost : b.extra;
  const portions = b.portions === undefined ? [] : b.portions;
  const validatedPortions = portionScenarios(portions, output || {unit:'un',amount:integer(b.yield,'o rendimento',1,100000)*1000}, null, 'INCOMPLETO').items.map(({name,unit,amount,quantity})=>({name,unit,amount,quantity}));
  const preserveEnergy =
    previous && (!previous.preparation || previous.preparation === b.preparation);
  const rec = recipe(db, ctx, {
    productId: p.id,
    lines,
    yield: b.yield,
    activeMinutes: b.activeMinutes,
    energy: preserveEnergy ? previous.energy : { kind: 'unknown' },
    extra: b.journey === true ? (extra ?? 0) : (previous?.extra ?? 0),
    extraComplete:
      b.journey === true
        ? b.extraComplete === true && extra != null
        : (previous?.extraComplete ?? false),
  });
  const energy =
    b.journey === true
      ? !b.noHeating &&
        !b.equipmentUses?.length &&
        previous?.energy.cost != null &&
        !['none', 'equipment'].includes(previous.energy.kind)
        ? previous.energy
        : kitchenEnergy(r, b, previous)
      : rec.energy;
  const saved = r.update('recipe', rec.id, rec.version, {
    ...rec,
    preparation: b.preparation,
    ...(output ? { output } : {}),
    ...(validatedPortions.length ? { portionScenarios: validatedPortions } : {}),
    ...(water ? { waterEstimate: water } : {}),
    instructions:
      b.instructions === undefined
        ? previous?.instructions || ''
        : text(b.instructions, 'o modo de preparo', 5000, false),
    extraKinds: text(
      b.extraKinds ?? previous?.extraKinds ?? '',
      'os componentes adicionais',
      100,
      false,
    ),
    ...(b.journey === true
      ? {
          energy,
          extraDescription: text(
            b.extraDescription || '',
            'a descrição de outros custos',
            250,
            false,
          ),
          work: {
            ...rec.work,
            includedLabor:
              b.includedLabor == null
                ? null
                : integer(b.includedLabor, 'trabalho já incluído', 0, 10000000),
            costsReviewed: b.costsReviewed === true,
          },
        }
      : {}),
    provenance: {
      yield: provenance(ctx, 'manual', null),
      lines: provenance(ctx, 'manual', null),
      energy: {
        ...provenance(
          ctx,
          b.journey === true ? 'calculation' : preserveEnergy ? 'previous-record' : 'manual',
          b.journey === true
            ? {
                type: 'equipment-uses',
                sources: (energy.uses || []).map((u) => ({
                  id: u.equipmentId,
                  version: u.equipmentVersion,
                })),
              }
            : previous
              ? { type: 'recipe', id: previous.id, version: previous.version }
              : null,
          energy.cost == null ? 'partial' : 'sufficient',
        ),
        review: energy.cost == null ? 'needs-review' : 'confirmed',
      },
    },
  });
  const out = {
    product: p,
    recipe: saved,
    cost: costRecipe(r, saved),
    pricing: simpleSimulation(r, { productId: p.id }),
  };
  out.preparationSummary = preparationSummary(out);
  return out;
}
