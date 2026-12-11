import { integer, fail } from './security.js';
import { ratio } from './domain.js';
import { latestRecipe, costRecipe } from './operations.js';
import { pricingSimulation, revenueGoalPath } from './finance.js';

const optional = (v, name, max = 100000000) =>
  v == null || v === '' ? null : integer(v, name, 0, max);
export function financeSettings(r) {
  return (
    r.list('finance-settings')[0] || {
      version: 0,
      mode: 'direct',
      hourlyTarget: null,
      monthlyPay: null,
      productiveMinutes: null,
      feesBps: null,
      defaultMarginBps: null,
    }
  );
}
export function saveFinanceSettings(r, b) {
  const old = financeSettings(r);
  if (b.version !== old.version) fail('A referência da empresa mudou. Atualize e confira.', 409);
  if (!['direct', 'monthly'].includes(b.mode)) fail('Escolha como definir sua hora.');
  const data = {
    mode: b.mode,
    hourlyTarget: b.mode === 'direct' ? optional(b.hourlyTarget, 'o valor da hora') : null,
    monthlyPay: b.mode === 'monthly' ? optional(b.monthlyPay, 'a remuneração mensal') : null,
    productiveMinutes:
      b.mode === 'monthly' ? optional(b.productiveMinutes, 'as horas produtivas', 100000) : null,
    feesBps: optional(b.feesBps, 'as taxas sobre venda', 9999),
    defaultMarginBps: optional(b.defaultMarginBps, 'a margem de contribuição', 9999),
    source: 'Referência informada para simulações; não é pagamento realizado.',
    workReference:
      b.workReference &&
      ['manual', 'monthly-target', 'minimum-wage'].includes(b.workReference.origin)
        ? {
            origin: b.workReference.origin,
            source:
              b.workReference.origin === 'minimum-wage'
                ? 'Decreto 12.797/2025 · referência mensal de 2026, com horas produtivas informadas'
                : 'Referência informada pelo usuário',
            date: new Date().toISOString(),
          }
        : {
            origin: 'manual',
            source: 'Configuração financeira da empresa',
            date: new Date().toISOString(),
          },
  };
  if (data.productiveMinutes === 0) fail('As horas produtivas devem ser maiores que zero.');
  if (
    data.feesBps != null &&
    data.defaultMarginBps != null &&
    data.feesBps + data.defaultMarginBps >= 10000
  )
    fail('Taxas mais margem devem ser menores que 100%.');
  const next = old.id
    ? r.update('finance-settings', old.id, old.version, data)
    : r.create('finance-settings', data);
  r.create('finance-settings-revision', {
    settingsId: next.id,
    settingsVersion: next.version,
    ...data,
  });
  return next;
}
export function recipeWork(r, productId, b) {
  r.get('product', productId);
  const rec = latestRecipe(r, productId);
  if (!rec) fail('Cadastre a receita antes de informar seu tempo.', 409);
  if (rec.id !== b.recipeId || rec.version !== b.version)
    fail('A receita mudou. Reabra a versão atual.', 409);
  const work = {
    activeMinutes: optional(b.activeMinutes, 'o tempo ativo', 100000),
    passiveMinutes: optional(b.passiveMinutes, 'o tempo de espera', 100000),
    includedLabor: optional(b.includedLabor, 'o trabalho já incluído'),
    costsReviewed: b.costsReviewed === true,
    review: b.review === 'observed' ? 'observed' : 'estimated',
  };
  const { id, type, version, createdAt, updatedAt, sequence, ...data } = rec;
  return r.create('recipe', { ...data, number: rec.number + 1, work, previousRecipeId: rec.id });
}
export function saveProductPricing(r, id, b) {
  const p = r.get('product', id);
  if (p.version !== b.version) fail('O produto mudou. Atualize antes de salvar.', 409);
  return r.update('product', id, p.version, {
    ...p,
    desiredMarginBps: optional(b.desiredMarginBps, 'a margem de contribuição', 9999),
  });
}
export function simpleSimulation(r, b) {
  const p = r.get('product', b.productId),
    rec = latestRecipe(r, p.id),
    settings = financeSettings(r);
  const cost = rec ? costRecipe(r, rec) : null,
    work = rec?.work || {};
  const intent = ['margin', 'price', 'multiple', 'cost', 'goal'].includes(b.intent) ? b.intent : 'margin';
  const margin = optional(
    b.marginBps ?? p.desiredMarginBps ?? settings.defaultMarginBps,
    'a margem',
    9999,
  );
  const directPrice = ['price', 'multiple'].includes(intent);
  const multiplierBps = intent === 'multiple' ? optional(b.multiplierBps, 'o multiplicador', 1000000) : null;
  if (multiplierBps != null && multiplierBps < 100) fail('Use um multiplicador maior ou igual a 0,01.');
  const reduction =
    intent === 'cost' ? optional(b.costReductionBps ?? 0, 'a redução hipotética', 10000) : 0;
  const units = optional(b.simulatedUnits ?? 100, 'as unidades do cenário', 10000000);
  if (units === 0) fail('Use uma quantidade maior que zero.');
  const included = work.includedLabor ?? 0;
  if (cost && included > cost.total)
    fail('O trabalho já incluído não pode superar o custo da receita.');
  const adjusted = cost ? included + ratio(cost.total - included, 10000 - reduction, 10000) : null;
  const s = pricingSimulation(r, {
    batchCost: adjusted,
    yield: rec?.yield,
    price: intent === 'price' ? optional(b.price, 'o preço a testar', 10000000) : intent === 'multiple' ? null : p.price,
    marginBps: directPrice ? 0 : margin,
    monthlyFixed: 0,
    monthlyUnits: units,
    workMinutes: work.activeMinutes,
    hourlyTarget: settings.hourlyTarget,
    monthlyPay: settings.monthlyPay,
    productiveMinutes: settings.productiveMinutes,
    feesBps: settings.feesBps,
    includedLabor: work.includedLabor,
    costsReviewed: work.costsReviewed,
  }, { costMultiplierBps: multiplierBps });
  s.productId = p.id;
  s.productVersion = p.version;
  s.recipeId = rec?.id ?? null;
  s.recipeNumber = rec?.number ?? null;
  s.recipeVersion = rec?.version ?? null;
  s.settingsVersion = settings.version;
  s.reference = cost;
  s.mode = 'contribution';
  s.intent = intent;
  s.missing = [...new Set([...s.missing, ...(!rec ? ['receita do produto'] : cost.missing)])];
  if (intent === 'price' && (b.price == null || b.price === '')) s.missing.push('preço a testar');
  if (intent === 'multiple' && multiplierBps == null) s.missing.push('multiplicador do custo');
  s.state = s.missing.length ? 'INCOMPLETO' : 'SIMULADO';
  if (s.missing.length) s.recommendation = null;
  if (directPrice) s.recommendation = null;
  const selected = s.scenarios.find(
    (x) => x.label === (directPrice ? 'Preço escolhido' : 'Meta escolhida'),
  );
  s.selected = selected || null;
  s.canApplyPrice = !s.missing.length && intent !== 'cost' && selected?.price > 0 &&
    s.floorPrice != null && selected.price >= s.floorPrice;
  s.knownUnitCost = cost?.unit ?? null;
  s.variableUnitCost =
    adjusted != null && s.addedLabor != null && rec?.yield
      ? ratio(adjusted + s.addedLabor, 1, rec.yield)
      : null;
  s.costReductionBps = reduction;
  s.multiplierBps = multiplierBps;
  s.baselinePrice = p.price;
  s.goalPath =
    !s.missing.length && selected?.price > 0 && b.month
      ? revenueGoalPath(r, b.month, selected.price)
      : null;
  s.scope =
    'Sobra após materiais, energia conhecida, extras, taxas e referência de trabalho. Ainda precisa cobrir as contas do negócio. Não é lucro líquido nem remuneração paga.';
  s.sources = {
    recipe: {
      id: rec?.id,
      version: rec?.version,
      number: rec?.number,
      activeMinutes: work.activeMinutes,
      passiveMinutes: work.passiveMinutes,
    },
    settings: {
      version: settings.version,
      mode: settings.mode,
      hourlyTarget: s.inputs.hourlyTarget,
    },
    margin: {
      origin:
        b.marginBps != null ? 'simulation' : p.desiredMarginBps != null ? 'product' : 'business',
      value: margin,
    },
  };
  s.breakdown = cost
    ? [
        ...cost.components.map((c) => ({
          label: c.name,
          value: c.cost,
          source: 'stock',
          ingredientId: c.ingredientId,
        })),
        { label: 'Energia', value: rec.energy.cost, source: 'cost' },
        {
          label: 'Outros custos da receita',
          value: rec.extraComplete ? rec.extra : null,
          source: 'cost',
        },
        { label: 'Meu trabalho', value: s.addedLabor, source: 'work' },
      ]
    : [];
  return s;
}
export function applySimplePrice(r, b) {
  if (b.confirm !== true) fail('Revise e confirme a alteração do preço.');
  if (b.intent === 'cost')
    fail('Uma redução hipotética de custo não pode alterar o preço do catálogo.');
  const s = simpleSimulation(r, b),
    p = r.get('product', b.productId);
  if (
    p.version !== b.productVersion ||
    s.recipeId !== b.recipeId ||
    s.recipeVersion !== b.recipeVersion ||
    s.settingsVersion !== b.settingsVersion
  )
    fail('As fontes mudaram. Recalcule antes de atualizar o preço.', 409);
  if (!s.canApplyPrice)
    fail('Complete e confira os dados antes de aplicar um preço seguro.');
  if ((b.intent === 'multiple' || b.expectedPrice != null) && b.expectedPrice !== s.selected.price)
    fail('O preço calculado mudou. Revise o novo valor antes de confirmar.', 409);
  const next = r.update('product', p.id, p.version, { ...p, price: s.selected.price });
  r.create('price-decision', {
    productId: p.id,
    previousPrice: p.price,
    price: next.price,
    intent: s.intent,
    multiplierBps: s.multiplierBps,
    recipeId: s.recipeId,
    recipeVersion: s.recipeVersion,
    settingsVersion: s.settingsVersion,
    marginBps: s.inputs.marginBps,
    scope: s.scope,
  });
  return next;
}
