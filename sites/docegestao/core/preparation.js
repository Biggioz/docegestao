import { portionScenarios } from './recipe-composition.js';
import { ratio } from './domain.js';
import { financeSettings, saveFinanceSettings } from './simple-finance.js';
import { integer, fail } from './security.js';
import { minimumWageReference } from './energy-profiles.js';
import { equipmentCost } from './kitchen.js';
export function saveWorkReference(r, b) {
  const old = financeSettings(r);
  if (!['direct', 'monthly', 'minimum'].includes(b.mode)) fail('Escolha como definir sua hora.');
  const minimum = b.mode === 'minimum';
  if (
    minimum &&
    new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(
      new Date(),
    ) !== String(minimumWageReference.year)
  )
    fail('Atualize a referência oficial de salário antes de usar.');
  return saveFinanceSettings(r, {
    ...old,
    version: b.version,
    mode: b.mode === 'direct' ? 'direct' : 'monthly',
    hourlyTarget: b.hourlyTarget,
    monthlyPay: minimum ? minimumWageReference.monthly : b.monthlyPay,
    productiveMinutes:
      b.mode === 'direct'
        ? null
        : integer(b.productiveMinutes, 'os minutos produtivos por mês', 1, 100000),
    workReference: {
      origin: minimum ? 'minimum-wage' : b.mode === 'direct' ? 'manual' : 'monthly-target',
    },
  });
}
export function preparationSummary(out) {
  const { recipe: rec, cost, pricing: p } = out;
  const labor = p.addedLabor;
  const total = cost.total + (labor ?? 0);
  const missing = [...cost.missing];
  if (labor == null) missing.push('referência de trabalho e valor da hora');
  const uses = rec.energy.uses || [];
  const estimated = uses.some((u) => u.state === 'ESTIMADO') || rec.energy.state === 'ESTIMADO' || rec.waterEstimate?.state === 'ESTIMADO';
  return {
    total,
    unit: ratio(total, 1, rec.yield),
    yield: rec.yield,
    output: rec.output || null,
    portions: portionScenarios(rec.portionScenarios, rec.output || {unit:'un',amount:rec.yield*1000},total,missing.length?'INCOMPLETO':estimated?'ESTIMADO':'MEDIDO'),
    state: missing.length ? 'partial' : estimated ? 'estimated' : 'confirmed',
    missing,
    rows: [
      {
        label: 'Ingredientes e embalagens',
        value: cost.components.reduce((n, c) => n + c.cost, 0),
      },
      { label: 'Trabalho a acrescentar', value: labor },
      ...(uses.length
        ? uses.map((u) => ({
            label: u.snapshot.name,
            value: u.cost,
            estimated: u.state === 'ESTIMADO',
            missing: u.missing,
          }))
        : [
            {
              label: 'Energia',
              value: rec.energy.cost,
              estimated: rec.energy.state === 'ESTIMADO',
            },
          ]),
      {
        label: rec.waterEstimate ? 'Água' : 'Outros custos informados',
        value: rec.waterEstimate ? rec.waterEstimate.cost : rec.extraComplete || rec.extra > 0 ? rec.extra : null,
        estimated: rec.waterEstimate?.state === 'ESTIMADO',
      },
    ],
    tables: uses.map((use) =>
      [30, 60, 90, 120, 180, 240, 300].map((minutes) => ({
        minutes,
        cost: equipmentCost(use.snapshot, { ...use, minutes, preheatMinutes: 0 }).cost,
      })),
    ),
    formula:
      'Custo conhecido da receita + trabalho ainda não incluído; divisão pelo rendimento, com arredondamento único para exibição.',
    // Same integer cost, including known energy components, feeds simulations.
  };
}
