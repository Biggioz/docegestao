import { integer, fail, text } from './security.js';
import { ratio } from './domain.js';
import { costRecipe, latestRecipe, today, day } from './operations.js';
import { financeMonth, productPlan, costAmounts } from './finance-plan.js';

// BRL cents, minutes and basis points throughout. Never round a unit cost before scaling.
const optional = (v, name, max = 100000000) =>
  v == null || v === '' ? null : integer(v, name, 0, max);
const ceil = (n, d) => {
  const value = Number((n + d - 1n) / d);
  if (!Number.isSafeInteger(value)) fail('Simulação fora do limite.');
  return value;
};
const roundedFraction = (n, d) =>
  integer(Number((n + d / 2n) / d), 'o custo simulado', 0, Number.MAX_SAFE_INTEGER);

export const marketEvidence = [
  {
    id: 'demarchi-brownie-60',
    product: 'Brownie com nozes Melhor Bocado, 60 g',
    price: 687,
    region: 'Loja De Marchi São Paulo',
    channel: 'Varejo online, frete separado',
    observedOn: '2026-11-06',
    source: 'https://www.demarchisaopaulo.com.br/brownie-unitario-60g-melhor-bocado',
  },
  {
    id: 'comcarinho-brownie-60',
    product: 'Brownie de aproximadamente 60 g',
    price: 990,
    region: 'Com Carinho Confeitaria; região não confirmada',
    channel: 'Cardápio 2026, mínimo 6 unidades; cento R$ 900',
    observedOn: '2026-11-06',
    source:
      'https://www.comcarinhoconfeitaria.com/_files/ugd/d6e7a1_5655038717b2455ea87af9bd608cd006.pdf',
  },
];

export function pricingSimulation(r, b, { costMultiplierBps = null } = {}) {
  const product = b.productId ? r.get('product', b.productId) : null;
  const rec = product ? latestRecipe(r, product.id) : null;
  const reference = rec ? costRecipe(r, rec) : null;
  let batchCost = product
    ? (reference?.total ?? null)
    : optional(b.batchCost, 'o custo da receita');
  const recipeBatchCost = batchCost;
  const units = product ? (rec?.yield ?? null) : optional(b.yield, 'o rendimento', 10000000);
  if (units === 0) fail('O rendimento deve ser maior que zero.');
  const plan = b.usePlan === true && product ? productPlan(r, product.id) : null;
  if (b.usePlan === true && !product) fail('Escolha um produto para usar seus custos cadastrados.');
  const fixed = plan ? plan.fixed : optional(b.monthlyFixed, 'a parcela mensal de custos fixos');
  const volume = optional(b.monthlyUnits, 'as unidades mensais deste produto', 10000000);
  if (volume === 0) fail('Informe um volume mensal maior que zero.');
  const minutes = optional(b.workMinutes, 'os minutos de trabalho', 100000);
  const feesBps = optional(b.feesBps, 'as taxas e tributos percentuais', 9999);
  const marginBps = optional(b.marginBps, 'a margem desejada', 9999);
  const monthlyProfitTarget = optional(
    b.monthlyProfitTarget,
    'a meta mensal de lucro deste produto',
  );
  if (feesBps != null && marginBps != null && feesBps + marginBps >= 10000)
    fail('Taxas mais margem precisam ser menores que 100%.');
  let hourlyTarget = optional(b.hourlyTarget, 'a remuneração por hora');
  let hourlyFraction = hourlyTarget == null ? null : [BigInt(hourlyTarget), 1n];
  if (hourlyTarget == null && b.monthlyPay != null && b.productiveMinutes != null) {
    const pay = integer(b.monthlyPay, 'a remuneração mensal desejada', 0, 100000000);
    const productive = integer(b.productiveMinutes, 'os minutos produtivos mensais', 1, 100000);
    hourlyFraction = [BigInt(pay) * 60n, BigInt(productive)];
    hourlyTarget = ratio(pay, 60, productive); // Display only; labor uses the original fraction.
  }
  const includedLabor = optional(b.includedLabor, 'a remuneração já incluída na receita');
  if (batchCost != null && includedLabor != null && includedLabor > batchCost)
    fail('O trabalho já incluído não pode superar o custo da receita.');
  let price = optional(b.price ?? product?.price, 'o preço simulado', 10000000);
  const missing = [];
  if (plan) {
    missing.push(...plan.missing);
    if (batchCost != null && units != null && volume != null)
      batchCost += ratio(plan.variable, units, volume);
  }
  for (const [v, label] of [
    [batchCost, 'custo da receita'],
    [units, 'rendimento'],
    [fixed, 'parcela mensal de custos fixos'],
    [volume, 'volume mensal'],
    [minutes, 'tempo de trabalho'],
    [hourlyTarget, 'remuneração por hora'],
    [feesBps, 'taxas e tributos'],
    [
      monthlyProfitTarget == null ? marginBps : monthlyProfitTarget,
      'margem desejada ou meta mensal de lucro deste produto',
    ],
    [includedLabor, 'trabalho já incluído'],
  ])
    if (v == null) missing.push(label);
  if (reference?.state === 'INCOMPLETO') missing.push(...reference.missing);
  if (b.costsReviewed !== true)
    missing.push('conferência de embalagens, perdas, energia e duplicidades');
  if (minutes === 0 && hourlyTarget > 0) missing.push('tempo maior que zero para remunerar a hora');
  const laborTarget =
    hourlyFraction && minutes != null
      ? ratio(Number(hourlyFraction[0]), minutes, Number(hourlyFraction[1] * 60n))
      : null;
  const laborDenominator = hourlyFraction ? hourlyFraction[1] * 60n : null;
  const laborNumerator =
    hourlyFraction && minutes != null && includedLabor != null
      ? hourlyFraction[0] * BigInt(minutes) - BigInt(includedLabor) * laborDenominator
      : null;
  const addedLabor =
    laborTarget != null && includedLabor != null ? Math.max(0, laborTarget - includedLabor) : null;
  // Multiplicar o custo exato da receita, incluindo trabalho adicional, antes de arredondar a unidade.
  // Este parâmetro interno é usado apenas pelo simulador simplificado.
  if (costMultiplierBps != null) {
    integer(costMultiplierBps, 'o multiplicador', 100, 1000000);
    price = batchCost != null && units > 0 && laborNumerator != null
      ? ceil((BigInt(batchCost) * laborDenominator + (laborNumerator > 0n ? laborNumerator : 0n)) * BigInt(costMultiplierBps),
          laborDenominator * BigInt(units) * 10000n)
      : null;
    if (price != null) integer(price, 'o preço calculado', 0, 10000000);
  }
  const calculable = [batchCost, units, fixed, volume, feesBps, addedLabor].every((v) => v != null);
  const productiveMinutes = optional(b.productiveMinutes, 'os minutos produtivos mensais', 100000);
  const capacity =
    minutes != null && volume != null && units != null && productiveMinutes != null
      ? {
          batches: ceil(BigInt(volume), BigInt(units)),
          requiredMinutes: ceil(BigInt(volume), BigInt(units)) * minutes,
          availableMinutes: productiveMinutes,
          feasible:
            BigInt(ceil(BigInt(volume), BigInt(units))) * BigInt(minutes) <=
            BigInt(productiveMinutes),
        }
      : null;
  if (capacity && !capacity.feasible) missing.push('volume acima das horas produtivas informadas');
  const complete = missing.length === 0;
  const monthly = (p) => {
    if (!calculable || p == null) return null;
    const revenue = integer(
      p * volume,
      'o faturamento mensal simulado',
      0,
      Number.MAX_SAFE_INTEGER,
    );
    const fees = ratio(revenue, feesBps, 10000);
    const labor = roundedFraction(
      (laborNumerator > 0n ? laborNumerator : 0n) * BigInt(volume),
      laborDenominator * BigInt(units),
    );
    const costs = ratio(recipeBatchCost, volume, units) + labor + (plan?.variable ?? 0);
    return {
      revenue,
      fees,
      costs,
      fixed,
      economicProfit: revenue - fees - costs - fixed,
      marginBps: revenue ? ratio(revenue - fees - costs - fixed, 10000, revenue) : null,
    };
  };
  const evaluate = (p, label, q = volume, variable = batchCost) => {
    if (!calculable || p == null) return null;
    const revenue = p * units;
    integer(revenue, 'a receita simulada', 0, Number.MAX_SAFE_INTEGER);
    const fees = ratio(revenue, feesBps, 10000);
    const fixedAllocated = ratio(fixed, units, q);
    const contribution = revenue - fees - variable;
    const managerialProfit = contribution - fixedAllocated;
    const economicProfit = managerialProfit - addedLabor;
    return {
      label,
      price: p,
      units,
      monthlyUnits: q,
      revenue,
      variableCost: variable,
      fees,
      fixedAllocated,
      contribution,
      managerialProfit,
      economicProfit,
      unitEconomicProfit: ratio(economicProfit, 1, units),
      monthly: q === volume && variable === batchCost ? monthly(p) : null,
      marginBps: revenue ? ratio(economicProfit, 10000, revenue) : null,
      availableHourly: minutes > 0 ? ratio(managerialProfit + includedLabor, 60, minutes) : null,
      breakEvenUnits:
        contribution > addedLabor
          ? ceil(BigInt(fixed) * BigInt(units), BigInt(contribution - addedLabor))
          : null,
    };
  };
  const suggested = (margin) => {
    if (!calculable || margin == null) return null;
    const allocated = ratio(fixed, units, volume);
    const costs = BigInt(batchCost + addedLabor + allocated);
    // A rounded fee differs by at most half a cent. Start at the lowest possible
    // price, then validate the displayed batch. This avoids both underpricing and
    // an unnecessary extra cent caused by rounding the analytical formula up.
    const denominator = BigInt(units) * BigInt(10000 - feesBps - margin);
    let p = costs === 0n ? (margin > 0 ? 1 : 0) : ceil((2n * costs - 1n) * 5000n, denominator);
    while (
      p <= 10000000 &&
      (BigInt(evaluate(p, '').economicProfit) * 10000n <
        BigInt(p) * BigInt(units) * BigInt(margin) ||
        BigInt(monthly(p).economicProfit) * 10000n < BigInt(monthly(p).revenue) * BigInt(margin))
    )
      p++;
    if (p > 10000000) fail('O preço calculado supera o limite de R$ 100.000 por unidade.');
    return p;
  };
  const floorPrice = suggested(0),
    targetPrice = suggested(marginBps);
  let goalPrice = null;
  if (calculable && monthlyProfitTarget != null) {
    const costs = BigInt(monthly(0).costs + fixed + monthlyProfitTarget);
    goalPrice =
      costs === 0n ? 0 : ceil((2n * costs - 1n) * 5000n, BigInt(volume) * BigInt(10000 - feesBps));
    while (goalPrice <= 10000000 && monthly(goalPrice).economicProfit < monthlyProfitTarget)
      goalPrice++;
    if (goalPrice > 10000000) fail('O preço para a meta mensal supera o limite por unidade.');
  }
  const scenarioPrice = goalPrice ?? targetPrice;
  const scenarios = [
    evaluate(price, 'Preço escolhido'),
    evaluate(floorPrice, 'Cobrir custos e trabalho'),
    evaluate(targetPrice, 'Meta escolhida'),
    volume > 1
      ? evaluate(
          scenarioPrice,
          'Metade do volume mensal (arredondada)',
          Math.max(1, Math.floor(volume / 2)),
        )
      : null,
    evaluate(
      scenarioPrice,
      'Custo da receita +10%',
      volume,
      batchCost == null ? null : ratio(batchCost, 110, 100),
    ),
  ].filter(Boolean);
  if (goalPrice != null) scenarios.push(evaluate(goalPrice, 'Meta de lucro mensal deste produto'));
  const selectedMarket = b.marketId ? marketEvidence.find((x) => x.id === b.marketId) : null;
  if (b.marketId && !selectedMarket) fail('Referência de mercado não encontrada.');
  const market = selectedMarket
    ? {
        ...selectedMarket,
        stale:
          today() >
          new Date(Date.parse(selectedMarket.observedOn + 'T12:00:00Z') + 30 * 86400000)
            .toISOString()
            .slice(0, 10),
        comparable: b.marketComparable === true,
        scenario:
          b.marketComparable === true
            ? evaluate(selectedMarket.price, 'Preço público observado')
            : null,
        notice:
          'Observação pública pontual, sem amostra representativa, margem ou demanda conhecidas. Confira peso, canal, região, qualidade, embalagem e frete. Não é oferta atual.',
      }
    : null;
  return {
    version: 1,
    asOf: new Date().toISOString(),
    state: complete ? 'SIMULADO' : 'INCOMPLETO',
    productId: product?.id ?? null,
    recipeId: rec?.id ?? null,
    recipeNumber: rec?.number ?? null,
    productVersion: product?.version ?? null,
    reference,
    inputs: {
      price,
      batchCost,
      units,
      fixed,
      volume,
      minutes,
      hourlyTarget,
      feesBps,
      marginBps,
      includedLabor,
    },
    knownUnitCost: recipeBatchCost != null && units ? ratio(recipeBatchCost, 1, units) : null,
    missing: [...new Set(missing)],
    laborTarget,
    addedLabor,
    plan,
    capacity,
    monthlyProfitTarget,
    goalPrice,
    floorPrice,
    targetPrice,
    recommendation: complete
      ? {
          price: goalPrice ?? targetPrice,
          reason:
            goalPrice != null
              ? 'Preço calculado para o lucro mensal atribuído a este produto, após custos, taxas e trabalho, no volume informado. Isso não prevê demanda; valide capacidade e aceitação.'
              : 'Preço mínimo calculado para a margem escolhida após taxas, parcela de fixos e remuneração, no volume informado. Valide aceitação do cliente.',
        }
      : null,
    scenarios,
    goalPath:
      complete && scenarioPrice > 0 && b.month ? revenueGoalPath(r, b.month, scenarioPrice) : null,
    breakdown: reference
      ? [
          ...reference.components.map((x) => ({
            label: x.name,
            value: x.cost,
            source: 'stock',
            ingredientId: x.ingredientId,
          })),
          {
            label:
              rec.energy.cost == null && rec.energy.knownCost
                ? 'Energia conhecida · parcial'
                : 'Energia da receita',
            value: rec.energy.cost ?? (rec.energy.knownCost || null),
            source: 'cost',
          },
          { label: 'Outros custos da receita', value: rec.extra, source: 'cost' },
          ...(plan
            ? [
                {
                  label: 'Variáveis mensais atribuídos à receita',
                  value: volume && units ? ratio(plan.variable, units, volume) : null,
                  source: 'plan',
                },
              ]
            : []),
          { label: 'Meu trabalho adicional', value: addedLabor, source: 'work' },
          {
            label: 'Fixos atribuídos à receita',
            value: volume && units && fixed != null ? ratio(fixed, units, volume) : null,
            source: 'plan',
          },
        ].sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
      : [
          { label: 'Custo conhecido da receita', value: batchCost, source: 'cost' },
          { label: 'Meu trabalho adicional', value: addedLabor, source: 'work' },
          {
            label: 'Fixos atribuídos à receita',
            value: volume && units && fixed != null ? ratio(fixed, units, volume) : null,
            source: 'plan',
          },
        ],
    market,
    formula:
      'Preço = [(custo da receita + trabalho adicional) / rendimento + fixos atribuídos / volume mensal] / (1 − taxas sobre venda − margem desejada). Margem é sobre receita; markup é sobre custo.',
    notice:
      'Simulação sem gravação, sem previsão de demanda e sem mudar catálogo. Custos fixos devem ser apenas a parcela deste produto. Não repita energia, embalagens, taxas ou pró-labore já incluídos. Tributo fixo entra em fixos; percentual entra em taxas.',
  };
}

// Cross-module checks are observations. They never repair historical facts silently.
export function financialAudit(r) {
  const issues = [],
    orders = r.list('order'),
    payments = r.list('payment');
  const lots = r.list('lot'),
    runs = r.list('production'),
    finished = r.list('finished'),
    losses = r.list('loss');
  const add = (severity, code, entityId, message) =>
    issues.push({ severity, code, entityId, message });
  for (const o of orders) {
    const sum = o.items.reduce((s, i) => s + i.price * i.quantity, 0);
    if (sum !== o.subtotal || sum - o.discount + o.freight !== o.total)
      add('error', 'ORDER_TOTAL', o.id, 'Itens, desconto e frete não reconciliam com o total.');
    const paid = payments.filter((p) => p.orderId === o.id).reduce((s, p) => s + p.amount, 0);
    if (paid !== o.paid || paid > o.total || paid < 0)
      add('error', 'PAYMENT_BALANCE', o.id, 'Recebimentos divergem do saldo do pedido.');
    if (
      o.status === 'delivered' &&
      (!o.deliveryCosts?.length || o.deliveryCosts.some((c) => c.state === 'INCOMPLETO'))
    )
      add(
        'warning',
        'PARTIAL_DELIVERY_COST',
        o.id,
        'Entrega com custo parcial; não certificar lucro.',
      );
  }
  for (const p of payments)
    if (!orders.some((o) => o.id === p.orderId))
      add('error', 'ORPHAN_PAYMENT', p.id, 'Recebimento sem pedido na empresa.');
  for (const l of lots) {
    const used = runs.flatMap((p) => p.consumed).filter((c) => c.lotId === l.id);
    const lost = losses.filter((x) => x.lotId === l.id);
    const removed = [...used, ...lost].reduce((s, c) => s + c.amount, 0);
    if (l.initialAmount - removed !== l.amount || l.amount < 0)
      add(
        'error',
        'INGREDIENT_CONSERVATION',
        l.id,
        'Saldo não reconcilia com recebimento, produção e perdas.',
      );
    if (lost.some((x) => x.cost == null))
      add('warning', 'LEGACY_LOSS_COST', l.id, 'Perda histórica sem custo; requer revisão humana.');
    else if (
      [...used, ...lost].reduce((s, c) => s + c.cost, 0) +
        ratio(l.cost, l.initialAmount, l.initialAmount) -
        ratio(l.cost, l.initialAmount - l.amount, l.initialAmount) !==
      l.cost
    )
      add('error', 'INGREDIENT_COST', l.id, 'Custo removido e residual não reconciliam.');
  }
  for (const f of finished) {
    const run = runs.find((p) => p.id === f.productionId);
    if (
      !run ||
      run.output !== f.initialAmount ||
      run.costSnapshot.total !== f.totalCost ||
      run.productId !== f.productId
    )
      add(
        'error',
        'PRODUCTION_FINISHED',
        f.id,
        'Quantidade ou custo do acabado diverge da produção de origem.',
      );
    const costs = orders.flatMap((o) => o.deliveryCosts ?? []).filter((c) => c.lotId === f.id);
    if (f.initialAmount - costs.reduce((s, c) => s + c.amount, 0) !== f.amount || f.amount < 0)
      add('error', 'FINISHED_CONSERVATION', f.id, 'Acabados não reconciliam com as entregas.');
    if (
      costs.reduce((s, c) => s + c.cost, 0) !==
      ratio(f.totalCost, f.initialAmount - f.amount, f.initialAmount)
    )
      add('error', 'FINISHED_COST', f.id, 'Custo das entregas não reconcilia com custo do lote.');
  }
  for (const run of runs) {
    const ingredients = run.consumed.reduce((s, c) => s + c.cost, 0),
      snap = run.costSnapshot;
    if (
      ingredients !== snap.ingredientCost ||
      ingredients + snap.energy + snap.extra !== snap.total
    )
      add(
        'error',
        'PRODUCTION_COST',
        run.id,
        'Custo da produção não reconcilia com os consumos, energia e extras.',
      );
  }
  for (const e of r.list('expense'))
    if (e.date > today()) add('error', 'FUTURE_PAID_EXPENSE', e.id, 'Despesa paga no futuro.');
  return {
    asOf: new Date().toISOString(),
    checks: ['pedidos', 'recebimentos', 'lotes', 'produção', 'entregas', 'perdas', 'despesas'],
    checked: {
      orders: orders.length,
      payments: payments.length,
      lots: lots.length,
      production: runs.length,
      finished: finished.length,
      losses: losses.length,
    },
    state: issues.some((i) => i.severity === 'error')
      ? 'DIVERGENTE'
      : issues.length
        ? 'COM_PENDENCIAS'
        : 'SEM_DIVERGENCIA_NOS_TESTES',
    issues,
    notice:
      'Verificação determinística dos registros desta empresa. Não comprova fatos externos, impostos ou completude contábil. Sem correção automática de histórico.',
  };
}

export function paidExpense(r, b) {
  const date = day(b.date);
  if (date > today()) fail('Uma despesa paga não pode ter data futura.');
  let category = ['purchase', 'fixed', 'variable', 'owner', 'other'].includes(b.category)
    ? b.category
    : 'other';
  let purchaseId = '';
  const amount = integer(b.amount, 'o valor pago', 1, 100000000);
  let cost = null;
  if (b.costId) {
    cost = r.get('financial-cost', b.costId);
    if (cost.status !== 'active' || cost.version !== b.costVersion)
      fail('O custo mudou. Reabra o pagamento e revise.', 409);
    if (b.purchaseId) fail('Vincule o pagamento ao custo ou à compra, sem duplicar vínculos.');
    category =
      cost.facts.scope === 'business' &&
      cost.facts.includedInRecipe === 'no' &&
      ['fixed', 'variable'].includes(cost.classification)
        ? cost.classification
        : cost.classification === 'personal'
          ? 'owner'
          : 'other';
  }
  if (b.purchaseId) {
    if (category !== 'purchase') fail('Vínculo de compra exige categoria pagamento de compra.');
    const purchase = r.get('purchase', b.purchaseId);
    if (date < purchase.date)
      fail('Pagamento anterior à compra exige fluxo de adiantamento ainda não disponível.');
    const total = purchase.lines
      .filter((l) => l.category !== 'personal')
      .reduce((s, l) => s + l.total, 0);
    const paid = r
      .list('expense')
      .filter((e) => e.purchaseId === purchase.id)
      .reduce((s, e) => s + e.amount, 0);
    if (amount > total - paid) fail('O pagamento excede o saldo empresarial desta compra.');
    purchaseId = purchase.id;
  }
  return r.create('expense', {
    description: text(b.description, 'a despesa paga', 200),
    amount,
    date,
    category,
    purchaseId,
    ...(cost ? { costId: cost.id, costVersion: cost.version, costSnapshot: cost } : {}),
  });
}

export function financialOverview(r, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  const orders = r.list('order'),
    allExpenses = r.list('expense');
  const between = (value) => value >= from && value <= to;
  const payments = r.list('payment').filter((p) => between(today(p.at)));
  const expenses = allExpenses.filter((e) => between(e.date));
  const deliveries = orders.filter(
    (o) => o.status === 'delivered' && o.deliveredAt && between(today(o.deliveredAt)),
  );
  const received = payments.reduce((s, p) => s + p.amount, 0),
    spent = expenses.reduce((s, e) => s + e.amount, 0);
  const productRevenue = deliveries.reduce((s, o) => s + o.subtotal - o.discount, 0);
  const freightRevenue = deliveries.reduce((s, o) => s + o.freight, 0);
  const deliveredCost = deliveries.reduce(
    (s, o) => s + (o.deliveryCosts ?? []).reduce((n, c) => n + c.cost, 0),
    0,
  );
  const incompleteDeliveries = deliveries.filter(
    (o) => !o.deliveryCosts?.length || o.deliveryCosts.some((c) => c.state === 'INCOMPLETO'),
  ).length;
  const allLosses = r.list('loss');
  const losses = allLosses.filter((l) => l.at && between(today(l.at)));
  const lossCost = losses.reduce((s, l) => s + (l.cost ?? 0), 0);
  const operatingPaid = expenses
    .filter((e) => ['fixed', 'variable'].includes(e.category))
    .reduce((s, e) => s + e.amount, 0);
  const pendingOrders = orders.filter((o) => ['open', 'accepted'].includes(o.status));
  const purchases = r.list('purchase');
  const payables = purchases.map((p) => {
    const total = p.lines.filter((l) => l.category !== 'personal').reduce((s, l) => s + l.total, 0);
    const paid = allExpenses.filter((e) => e.purchaseId === p.id).reduce((s, e) => s + e.amount, 0);
    return {
      purchaseId: p.id,
      supplier: p.supplier,
      total,
      paid,
      balance: Math.max(0, total - paid),
    };
  });
  return {
    received,
    spent,
    cash: received - spent,
    confirmedOrders: orders.filter((o) => o.status === 'accepted').reduce((s, o) => s + o.total, 0),
    receivable: orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((s, o) => s + o.total - o.paid, 0),
    advances: pendingOrders.reduce((s, o) => s + o.paid, 0),
    productRevenue,
    freightRevenue,
    deliveredCost,
    contribution: productRevenue - deliveredCost,
    lossCost,
    operatingPaid,
    partialResult: productRevenue - deliveredCost - lossCost - operatingPaid,
    state: 'INCOMPLETO',
    completeness: { deliveries: deliveries.length, incompleteDeliveries },
    payables,
    payable: payables.reduce((s, p) => s + p.balance, 0),
    missing: [
      ...(incompleteDeliveries ? [`${incompleteDeliveries} entrega(s) com custo incompleto`] : []),
      'competência das despesas, taxas e tributos',
      'frete e custo da entrega',
      'conferência de custos fixos e duplicidades',
      'remuneração do trabalho',
    ],
    period: { from, to },
    balanceScope: 'Saldo atual de pedidos/compras; não é fotografia histórica.',
    historicalLossesIncomplete: allLosses.some((l) => l.cost == null || !l.at),
    label:
      'Saldo dos registros, sem saldo inicial ou conciliação bancária. Resultado parcial: receita de produtos entregues − custos das entregas − perdas registradas − despesas fixas/variáveis pagas; mistura competência e caixa. Não é lucro líquido. Compras de estoque não são descontadas novamente no resultado.',
    payableNotice:
      'Saldo documental sem vencimentos, considerando somente pagamentos vinculados. Compras antigas pagas sem vínculo precisam de conciliação; não é cobrança confirmada.',
  };
}

export function financialDashboard(r, month) {
  const period = financeMonth(month);
  const overview = financialOverview(r, period);
  const goal = r.list('financial-goal').find((g) => g.month === period.month) ?? null;
  const revenueGap =
    goal?.revenue == null ? null : Math.max(0, goal.revenue - overview.productRevenue);
  return {
    period,
    overview,
    costs: financialCostSummary(r),
    goal,
    revenue: {
      actual: overview.productRevenue,
      target: goal?.revenue ?? null,
      gap: revenueGap,
      progressBps: goal?.revenue > 0 ? ratio(overview.productRevenue, 10000, goal.revenue) : null,
    },
    profit: {
      actual: null,
      partial: overview.partialResult,
      target: goal?.profit ?? null,
      progressBps: null,
      state: 'INCOMPLETO',
      missing: overview.missing,
    },
    nextAction:
      revenueGap == null
        ? {
            title: 'Defina uma meta que faça sentido para você',
            reason: 'Sem meta escolhida, não presumimos faturamento, lucro ou margem.',
            action: 'goals',
          }
        : {
            title:
              revenueGap > 0
                ? 'Revise o preço e a capacidade antes de buscar mais vendas'
                : 'A meta de faturamento foi alcançada nos registros',
            reason:
              'A diferença usa produtos entregues no mês, com descontos e sem frete. O lucro continua parcial; vender mais não garante atingir a meta de lucro.',
            action: 'simulator',
          },
  };
}

export function financialCostSummary(r) {
  const rows = r
    .list('financial-cost')
    .filter((c) => c.status === 'active')
    .map((c) => ({
      id: c.id,
      version: c.version,
      name: c.name,
      classification: c.classification,
      frequency: c.facts.frequency,
      ...costAmounts(c),
    }));
  const known = rows.filter((c) => !c.excluded && !c.missing.length);
  const fixed = known.reduce((s, c) => s + c.fixed, 0);
  const variable = known.reduce((s, c) => s + c.variable, 0);
  return {
    fixed,
    variable,
    total: fixed + variable,
    fixedKnown: known.some((c) => ['fixed', 'mixed'].includes(c.classification)),
    variableKnown: known.some((c) => ['variable', 'mixed'].includes(c.classification)),
    knownCount: known.length,
    pendingCount: rows.filter((c) => !c.excluded && c.missing.length).length,
    excludedCount: rows.filter((c) => c.excluded).length,
    fixedBps: fixed + variable > 0 ? ratio(fixed, 10000, fixed + variable) : null,
    variableBps: fixed + variable > 0 ? 10000 - ratio(fixed, 10000, fixed + variable) : null,
    rows,
    basis:
      'Premissas mensais atuais do cadastro, com parcela empresarial conferida. Não são pagamentos do mês nem custos realizados de vendas.',
  };
}

export function revenueGoalPath(r, month, price) {
  const period = financeMonth(month),
    overview = financialOverview(r, period);
  const goal = r.list('financial-goal').find((g) => g.month === period.month);
  if (goal?.revenue == null || price <= 0) return null;
  const remaining = Math.max(0, goal.revenue - overview.productRevenue);
  return {
    month: period.month,
    remaining,
    price,
    units: ceil(BigInt(remaining), BigInt(price)),
    basis:
      'Cenário condicional: se apenas este produto gerar a receita restante neste preço. Não prevê procura, vendas ou capacidade física.',
  };
}
