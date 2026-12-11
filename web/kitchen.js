import { formValues, inputValue, scaledInteger } from './number-inputs.js';
export {
  compactEquipmentRow as equipmentRow,
  compactKitchenForm as kitchenForm,
} from './preparation.js';
import { equipmentInput } from './preparation.js';
export function kitchenInput(form, context) {
  const b = formValues(form),
    v = (row, name) => inputValue(row.querySelector('[name=' + name + ']')),
    num = (x, scale = 1) => scaledInteger(x, scale);
  return {
    journey: true,
    minimal: true,
    extraKinds: b.extraKinds,
    name: b.name,
    preparation: b.preparation,
    instructions: b.instructions,
    productId: b.productId || undefined,
    productVersion: context.version,
    expectedRecipeId: context.expectedRecipeId || '',
    yield: num(b.yield),
    ...(b.outputUnit ? { physicalOutput: { unit: b.outputUnit, amount: num(b.outputAmount, 1000) } } : {}),
    portions: [...form.querySelectorAll('[data-portion-line]')].map(row => ({name:v(row,'portionName'),unit:v(row,'portionUnit'),amount:num(v(row,'portionAmount'),1000),quantity:num(v(row,'portionQty'))})),
    activeMinutes:
      b.activeHours === '' && b.activeMinutes === ''
        ? null
        : (num(b.activeHours, 60) || 0) + (num(b.activeMinutes) || 0),
    noHeating: b.noHeating === 'on',
    extra: b.extraKinds === 'water' && b.waterMode === 'estimate' ? null : b.extraKinds === 'none' ? 0 : b.extraKinds ? num(b.extra, 100) : null,
    ...(b.extraKinds === 'water' && b.waterMode === 'estimate' ? { waterEstimate: { litersMilli: num(b.waterLiters, 1000), tariff: num(b.waterTariff, 100), source: b.waterSource, date: b.waterDate } } : {}),
    extraComplete: b.extraKinds === 'none' || (!!b.extraKinds && b.extraComplete === 'on'),
    extraDescription: b.extraDescription,
    includedLabor: num(b.includedLabor, 100),
    costsReviewed: b.costsReviewed === 'on',
    equipmentUses: [...form.querySelectorAll('[data-equipment-row]')].map((row) => {
      if (row.dataset.minimal) return equipmentInput(row);
      const id = v(row, 'equipmentId');
      return {
        equipmentId: id || undefined,
        version: Number(row.dataset.version) || undefined,
        minutes: num(v(row, 'equipmentMinutes')),
        preheatMinutes: num(v(row, 'preheatMinutes')),
        sharePercent: num(v(row, 'sharePercent')),
        configuration: id
          ? undefined
          : {
              name: v(row, 'equipmentName') || v(row, 'device'),
              device: v(row, 'device'),
              kind: v(row, 'energyKind'),
              rateMilli: num(v(row, 'rate'), 1000),
              unitPrice: num(v(row, 'unitPrice'), 100),
              bottleMassMilli: num(v(row, 'bottleMass'), 1000),
              bottlePrice: num(v(row, 'bottlePrice'), 100),
              evidence: v(row, 'equipmentEvidence'),
            },
      };
    }),
    lines: [...form.querySelectorAll('[data-guided-line]')].map((row) => ({
      ingredientId: v(row, 'ingredientId') || undefined,
      name: v(row, 'newName'),
      unit: v(row, 'unit'),
      amount: num(v(row, 'amount'), 1000),
      ...(v(row, 'referenceTotal') || v(row, 'referenceAmount')
        ? {
            reference: {
              total: num(v(row, 'referenceTotal'), 100),
              amount: num(v(row, 'referenceAmount'), 1000),
            },
          }
        : {}),
    })),
  };
}
export function portionSummary(out, c) {
  const s=out.preparationSummary?.portions;
  if (!s?.items?.length) return '';
  const quantity = (n, unit) => n == null ? 'A informar' : (n/1000).toLocaleString('pt-BR',{maximumFractionDigits:3})+' '+c.h(unit);
  return '<div class="prep-next"><h3>Formatos simulados</h3>' + s.items.map(x =>
    '<div class="prep-cost-row"><span>'+c.h(x.name || 'Formato sem nome')+'<small> · '+quantity(x.amount,x.unit)+(x.quantity == null ? '' : ' × '+x.quantity)+'</small></span><strong>'+c.cash(x.knownCost)+(x.state==='INCOMPLETO'?' · parcial':x.state==='ESTIMADO'?' · estimado':'')+'</strong></div>'+
    (x.missing?'<p class="small-note">'+c.h(x.missing)+'</p>':'')
  ).join('')+(s.balance?'<p class="small-note">Consumo planejado: '+quantity(s.balance.required,s.balance.unit)+' · '+(s.balance.shortage?'Falta '+quantity(s.balance.shortage,s.balance.unit):'Restante '+quantity(s.balance.remaining,s.balance.unit))+'</p>':'<p class="small-note">Informe quantidades e unidades compatíveis para comparar o rendimento total.</p>')+
  '<p class="small-note">Custo de referência da porção da receita, antes de complementos exclusivos, taxas e despesas fixas. Não é vínculo de produto, estoque disponível ou produção confirmada.</p></div>';
}

export function kitchenSummary(out, c) {
  const s = out.preparationSummary;
  if (!s) return '<p>Custo ainda não disponível.</p>';
  const label =
    s.state === 'partial'
      ? 'Custo parcial'
      : s.state === 'estimated'
        ? 'Custo com valores aproximados'
        : 'Confirmado';
  return (
    '<div class="prep-summary-title"><h3>Resumo de custo</h3><span class="badge">' +
    c.h(label) +
    '</span></div>' +
    s.rows
      .map(
        (row) =>
          '<div class="prep-cost-row"><span>' +
          c.h(row.label) +
          (row.estimated ? ' ≈' : '') +
          '</span><strong>' +
          c.cash(row.value) +
          '</strong></div>',
      )
      .join('') +
    '<div class="prep-cost-row prep-total"><strong>Custo conhecido por fornada</strong><strong>' +
    c.cash(s.total) +
    '</strong></div><div class="prep-cost-row"><span>Rendimento</span><strong>' +
    s.yield +
    ' unidades</strong></div>' +
    (s.output ? '<div class="prep-cost-row"><span>Rendimento físico</span><strong>' + c.h((s.output.amount / 1000).toLocaleString('pt-BR')) + ' ' + c.h(s.output.unit) + '</strong></div>' : '') +
    '<div class="prep-cost-row prep-unit"><strong>Custo por unidade</strong><strong>' +
    c.cash(s.unit) +
    '</strong></div>' +
    (s.missing.length
      ? '<details class="prep-pending"><summary>O que falta conferir</summary><ul>' +
        s.missing.map((m) => '<li>' + c.h(m) + '</li>').join('') +
        '</ul></details>'
      : '') +
    portionSummary(out,c) +
    '<small>Referência de custo; não é lucro, pagamento ou produção. ' +
    c.h(s.formula) +
    '</small>'
  );
}
