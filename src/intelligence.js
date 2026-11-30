import { financialOverview, financialDashboard } from './finance.js';
import { simpleSimulation } from './simple-finance.js';
import { preparationSummary } from './preparation.js';
import { repository } from './db.js';
import { latestRecipe, costRecipe, aptLots, today } from './operations.js';
import { priceObservations, compareObservationPrices, stockCostReference } from './references.js';
import { ratio } from './domain.js';
import { integer, fail } from './security.js';

export const activeModules = [
  'Leitor inteligente de notas fiscais',
  'Lista de compras inteligente',
  'Radar de preços e fornecedores',
  'Alerta preventivo de estoque e validade',
  'Planejador inteligente de produção',
  'Custo inteligente por receita',
  'Protetor de margem',
  'Radar de rentabilidade',
  'Simulador de preços e descontos',
  'Consultor: próxima melhor ação',
];
export const futureModules = [
  [
    'Melhor dia para comprar',
    'Analisar padrões de preço entre datas quando houver histórico suficiente.',
  ],
  [
    'Comparador de cestas e fornecedores',
    'Comparar o custo total de cestas e condições de compra.',
  ],
  ['Pesquisa de preços atuais', 'Consultar ofertas vigentes de fontes permitidas e atualizadas.'],
  ['Previsão de demanda e vendas', 'Estimar demanda com histórico suficiente e modelos validados.'],
  ['Pergunte ao DoceGestão', 'Conversar para compreender os indicadores do negócio.'],
  ['Sugestão inteligente de campanhas', 'Apoiar campanhas com base em vendas, margens e estoque.'],
];
export function planning(r) {
  const orders = r
    .list('order')
    .filter((o) => o.status === 'accepted')
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const balances = new Map(r.list('lot').map((l) => [l.id, l.amount])),
    finished = new Map(r.list('finished').map((l) => [l.id, l.amount]));
  const needs = new Map(),
    plans = [];
  for (const o of orders) {
    const due = today(o.dueAt);
    for (const item of o.items) {
      let units = item.quantity;
      const identity = { productId: item.productId, requested: item.quantity };
      for (const f of r
        .list('finished')
        .filter(
          (f) => f.productId === item.productId && f.expires >= due && f.expires >= today(),
        )) {
        const use = Math.min(units, finished.get(f.id));
        units -= use;
        finished.set(f.id, finished.get(f.id) - use);
      }
      const rec = latestRecipe(r, item.productId);
      if (!units) {
        plans.push({
          ...identity,
          fromStock: item.quantity,
          requirements: [],
          orderId: o.id,
          product: item.name,
          units: 0,
          batches: 0,
          state: 'acabado disponível',
          dueAt: o.dueAt,
        });
        continue;
      }
      if (!rec) {
        plans.push({
          ...identity,
          fromStock: item.quantity - units,
          requirements: [],
          orderId: o.id,
          product: item.name,
          units,
          state: 'falta receita',
          dueAt: o.dueAt,
        });
        continue;
      }
      const batches = Math.ceil(units / rec.yield);
      let possible = batches;
      const shortages = [];
      const requirements = [];
      for (const line of rec.lines) {
        const i = r.get('ingredient', line.ingredientId),
          lots = aptLots(r, i.id, due > today() ? due : today());
        const available = lots.reduce((s, l) => s + balances.get(l.id), 0);
        possible = Math.min(possible, Math.floor(available / line.amount));
        let need = line.amount * batches,
          used = 0;
        for (const l of lots) {
          const take = Math.min(need, balances.get(l.id));
          need -= take;
          used += take;
          balances.set(l.id, balances.get(l.id) - take);
        }
        const entry = needs.get(i.id) || {
          ingredientId: i.id,
          name: i.name,
          unit: i.unit,
          required: 0,
          available: 0,
          missing: 0,
        };
        entry.required += line.amount * batches;
        entry.available += used;
        entry.missing += need;
        requirements.push({
          ingredientId: i.id,
          name: i.name,
          unit: i.unit,
          required: line.amount * batches,
          available: used,
          missing: need,
        });
        needs.set(i.id, entry);
        if (need) shortages.push(i.name);
      }
      plans.push({
        ...identity,
        fromStock: item.quantity - units,
        requirements,
        orderId: o.id,
        product: item.name,
        productId: item.productId,
        recipeId: rec.id,
        units,
        batches,
        possibleBatches: possible,
        shortages,
        dueAt: o.dueAt,
        state: shortages.length ? 'faltam ingredientes' : 'plano revisável',
      });
    }
  }
  return {
    shopping: [...needs.values()],
    plans,
    formula:
      'Pedidos aceitos − acabados aptos por data; arredondar unidades/rendimento para fornadas inteiras. Alocar lotes por vencimento. Plano não movimenta estoque.',
    basis: orders.map((o) => ({ id: o.id, version: o.version, dueAt: o.dueAt })),
  };
}
export function insights(db, ctx, from = '0000-01-01', to = '9999-12-31') {
  const r = repository(db, ctx),
    products = r.list('product'),
    ingredients = r.list('ingredient'),
    lots = r.list('lot'),
    orders = r.list('order');
  const plan = planning(r);
  const costs = products.map((p) => {
    const rec = latestRecipe(r, p.id);
    const cost = rec ? costRecipe(r, rec) : null;
    const complete = rec
      ? preparationSummary({ recipe: rec, cost, pricing: simpleSimulation(r, { productId: p.id }) })
      : null;
    return {
      productId: p.id,
      name: p.name,
      price: p.price,
      minimumMargin: p.minMargin,
      cost,
      preparation: complete
        ? {
            total: complete.total,
            unit: complete.unit,
            state: complete.state,
            missing: complete.missing,
            baseTotal: cost.total,
            work: complete.rows.find((r) => r.label === 'Trabalho a acrescentar').value,
          }
        : null,
    };
  });
  const prices = ingredients.map((i) => {
    const observations = priceObservations(r, i.id, false);
    return {
      ingredientId: i.id,
      name: i.name,
      unit: i.unit,
      label: 'HISTÓRICO OBSERVADO — não é oferta atual',
      observations,
      last: observations[0] ?? null,
      previous: observations[1] ?? null,
      lowest: observations.length
        ? observations.reduce((a, b) => (compareObservationPrices(a, b) <= 0 ? a : b))
        : null,
    };
  });
  const alerts = [];
  for (const o of orders.filter(
    (o) => ['open', 'accepted'].includes(o.status) && Date.parse(o.dueAt) < Date.now(),
  ))
    alerts.push({
      kind: 'overdue',
      priority: 0,
      entityId: o.id,
      fact: 'Uma encomenda passou do prazo combinado.',
      impact: 'Confira com o cliente e revise o atendimento antes de marcar qualquer entrega.',
      action: 'Revisar encomenda',
      source: o.id,
      why: 'O prazo registrado já passou e a encomenda continua aberta ou aceita.',
      route: 'order?id=' + o.id,
    });
  for (const l of lots.filter((l) => l.amount > 0)) {
    const i = r.get('ingredient', l.ingredientId),
      days = Math.floor((Date.parse(l.expires + 'T23:59:59-03:00') - Date.now()) / 86400000);
    if (days < 0)
      alerts.push({
        kind: 'expired',
        priority: 0,
        entityId: l.id,
        fact: `Lote de ${i.name} vencido.`,
        impact: 'Este saldo está excluído da produção.',
        action: 'Revisar perda e descarte',
        source: l.purchaseId,
        why: `Validade ${l.expires}; ${l.amount / 1000} ${i.unit}.`,
        route: 'stock',
      });
    else if (days <= 7)
      alerts.push({
        kind: 'expiry',
        priority: 1,
        entityId: l.id,
        fact: `${i.name} vence em ${l.expires}.`,
        impact: 'Use apenas dentro da validade e se apto.',
        action: 'Revisar estoque',
        source: l.purchaseId,
        why: 'Lote registrado com validade próxima (até 7 dias).',
        route: 'stock',
      });
  }
  for (const s of plan.shopping.filter((s) => s.missing > 0))
    alerts.push({
      kind: 'shortage',
      priority: 1,
      entityId: s.ingredientId,
      fact: `Faltam ${s.missing / 1000} ${s.unit} de ${s.name}.`,
      impact: 'Pedidos aceitos dependem deste ingrediente.',
      action: 'Revisar lista de compras',
      source: plan.basis,
      why: plan.formula,
      route: 'int-2',
    });
  for (const i of ingredients) {
    const amount = aptLots(r, i.id).reduce((s, l) => s + l.amount, 0);
    if (
      i.minimum &&
      amount < i.minimum &&
      !plan.shopping.some((s) => s.ingredientId === i.id && s.missing)
    )
      alerts.push({
        kind: 'minimum',
        priority: 2,
        entityId: i.id,
        fact: `${i.name} está abaixo do mínimo informado.`,
        impact: `Disponível: ${amount / 1000} ${i.unit}.`,
        action: 'Revisar estoque',
        source: i.id,
        why: `Mínimo manual: ${i.minimum / 1000} ${i.unit}. Sem previsão de demanda.`,
        route: 'stock',
      });
  }
  const margins = costs.map((c) => {
    const impact = c.cost
      ? c.cost.components.reduce(
          (s, x) => s + (x.previousCost === null ? 0 : x.cost - x.previousCost),
          0,
        )
      : null;
    return {
      ...c,
      contribution: c.cost && c.price != null ? c.price - c.cost.unit : null,
      margin:
        c.cost && c.price != null
          ? ratio(
              c.price * r.get('recipe', c.cost.recipeId).yield - c.cost.total,
              10000,
              c.price * r.get('recipe', c.cost.recipeId).yield,
            ) / 100
          : null,
      deltaPerBatch: impact,
      deltaPerUnit: c.cost ? ratio(impact, 1, r.get('recipe', c.cost.recipeId).yield) : null,
    };
  });
  for (const m of margins.filter(
    (m) => m.cost && m.margin !== null && m.minimumMargin != null && m.margin < m.minimumMargin,
  ))
    alerts.push({
      kind: 'margin',
      priority: 3,
      entityId: m.productId,
      fact: `${m.name}: contribuição de referência abaixo do mínimo informado.`,
      impact:
        m.cost.state === 'INCOMPLETO'
          ? 'Custos parciais; complete os dados antes de decidir.'
          : 'Revise preço e custos antes de oferecer desconto.',
      action: 'Revisar custo e preço',
      source: m.cost.recipeId,
      why: m.cost.formula,
      route: 'int-7',
    });
  alerts.sort((a, b) => a.priority - b.priority);
  const periodOrders = orders.filter(
    (o) =>
      o.deliveredAt &&
      today(o.deliveredAt) >= from &&
      today(o.deliveredAt) <= to &&
      o.status === 'delivered',
  );
  const ranking = products
    .map((p) => {
      const sold = periodOrders.flatMap((o) =>
        o.items.filter((i) => i.productId === p.id).map((i) => ({ o, i })),
      );
      let qty = 0,
        revenue = 0,
        cost = 0,
        complete = true;
      for (const { o, i } of sold) {
        qty += i.quantity;
        const previous = o.items
          .slice(
            0,
            o.items.findIndex((x) => x.productId === i.productId),
          )
          .reduce((s, x) => s + x.price * x.quantity, 0);
        revenue +=
          i.price * i.quantity -
          (ratio(o.discount, previous + i.price * i.quantity, o.subtotal) -
            ratio(o.discount, previous, o.subtotal));
        const cs = o.deliveryCosts?.filter((c) => c.productId === p.id) ?? [];
        if (!cs.length || cs.some((c) => c.state === 'INCOMPLETO')) complete = false;
        cost += cs.reduce((s, c) => s + c.cost, 0);
      }
      return {
        productId: p.id,
        name: p.name,
        quantity: qty,
        revenue,
        cost,
        contribution: revenue - cost,
        state: complete ? 'ESTIMADO' : 'INCOMPLETO',
      };
    })
    .filter((p) => p.quantity)
    .sort((a, b) => b.contribution - a.contribution);
  const payments = r.list('payment').filter((p) => today(p.at) >= from && today(p.at) <= to),
    expenses = r.list('expense').filter((e) => e.date >= from && e.date <= to),
    received = payments.reduce((s, p) => s + p.amount, 0),
    spent = expenses.reduce((s, e) => s + e.amount, 0);
  const clients = r.list('customer').map((c) => {
    const os = periodOrders.filter((o) => o.customerId === c.id);
    return {
      customerId: c.id,
      name: c.name,
      deliveredOrders: os.length,
      total: os.reduce((s, o) => s + o.total, 0),
      average: os.length
        ? ratio(
            os.reduce((s, o) => s + o.total, 0),
            1,
            os.length,
          )
        : null,
    };
  });
  return {
    asOf: new Date().toISOString(),
    period: { from, to },
    activeModules,
    futureModules,
    ...plan,
    costs,
    recipeReferences: ingredients.map((i) => {
      const p = stockCostReference(r, i.id, today()) || priceObservations(r, i.id)[0];
      return {
        ingredientId: i.id,
        reference: p
          ? {
              id: p.documentId || i.id,
              date: p.date,
              amount: p.amount,
              total: p.total,
              sourceKind: p.sourceKind,
            }
          : null,
      };
    }),
    margins,
    prices,
    alerts,
    ranking,
    clients,
    finance: {
      dashboard: financialDashboard(r),
      ...financialOverview(r, { from, to }),
      received,
      spent,
      cash: received - spent,
      receivable: orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((s, o) => s + o.total - o.paid, 0),
      label: financialOverview(r).label,
    },
    summary: {
      customers: clients.length,
      buyers: clients.filter((c) => c.deliveredOrders > 0).length,
      recurring: clients.filter((c) => c.deliveredOrders > 1).length,
      openOrders: orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length,
    },
    notice: 'Sem previsão de vendas. Valores dependem dos fatos e custos registrados.',
  };
}
export function simulate(r, b) {
  const p = r.get('product', b.productId),
    rec = latestRecipe(r, p.id);
  if (p.price == null) fail('Defina um preço de venda para simular o desconto.');
  const discount = integer(b.discountPercent, 'o desconto', 0, 100),
    price = ratio(p.price, 100 - discount, 100),
    cost = rec ? costRecipe(r, rec) : null;
  const batchContribution = cost ? price * rec.yield - cost.total : null,
    originalBatchContribution = cost ? p.price * rec.yield - cost.total : null,
    contribution = cost ? ratio(batchContribution, 1, rec.yield) : null;
  return {
    original: p.price,
    price,
    discountPercent: discount,
    cost,
    contribution,
    batchContribution,
    yield: rec?.yield ?? null,
    additionalUnitsFactor:
      batchContribution > 0 && originalBatchContribution > 0
        ? Math.ceil((originalBatchContribution / batchContribution) * 100) / 100
        : null,
    label:
      'SIMULAÇÃO: não altera catálogo ou demanda. Tributos/taxas devem estar incluídos nos custos adicionais; sem conferência, custo incompleto.',
  };
}
