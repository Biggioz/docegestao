// Modelos de apresentação. Nunca gravam registros nem substituem os cálculos do servidor.
export function dayInSaoPaulo(value) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}
export function nextDay(day) {
  return new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
}
export function productionView(
  data,
  insights,
  scope = 'tomorrow',
  today = dayInSaoPaulo(new Date()),
) {
  const target = scope === 'today' ? today : scope === 'tomorrow' ? nextDay(today) : null;
  const plans = insights.plans.filter((p) => !target || dayInSaoPaulo(p.dueAt) === target);
  const shopping = new Map();
  for (const p of plans)
    for (const line of p.requirements || []) {
      const existing = shopping.get(line.ingredientId) || {
        ...line,
        required: 0,
        available: 0,
        missing: 0,
      };
      for (const n of ['required', 'available', 'missing']) existing[n] += line[n];
      shopping.set(line.ingredientId, existing);
    }
  const finished = data.finished.filter(
    (f) => f.expires >= (target && target > today ? target : today) && f.amount > 0,
  );
  return {
    target,
    plans,
    shopping: [...shopping.values()],
    requested: plans.reduce((s, p) => s + (p.requested ?? p.units), 0),
    fromStock: plans.reduce((s, p) => s + (p.fromStock ?? 0), 0),
    toProduce: plans.reduce((s, p) => s + p.units, 0),
    orderCount: new Set(plans.map((p) => p.orderId)).size,
    finished: finished.reduce((s, f) => s + f.amount, 0),
    finishedLots: finished,
    focus: plans.find((p) => p.units > 0) || plans[0] || null,
  };
}
export function setupProgress(data) {
  return [
    { label: 'Produto no catálogo', done: data.product.length > 0, action: 'product' },
    { label: 'Ingredientes cadastrados', done: data.ingredient.length > 0, action: 'ingredient' },
    { label: 'Primeira receita', done: data.recipe.length > 0, action: 'recipes' },
    { label: 'Primeira encomenda', done: data.order.length > 0, action: 'order' },
  ];
}
export function productionCheck(data, recipeId, batches, today = dayInSaoPaulo(new Date())) {
  const rec = data.recipe.find((r) => r.id === recipeId);
  return (rec?.lines || []).map((line) => {
    const i = data.ingredient.find((i) => i.id === line.ingredientId),
      required = line.amount * batches,
      available = data.lot
        .filter(
          (l) =>
            l.ingredientId === line.ingredientId && l.status === 'available' && l.expires >= today,
        )
        .reduce((s, l) => s + l.amount, 0);
    return {
      name: i?.name || 'Ingrediente',
      unit: i?.unit || '',
      required,
      available,
      missing: Math.max(0, required - available),
    };
  });
}
export function searchRecords(data, query) {
  const normalize = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const categories = [
    ['product', 'Produto', 'product'],
    ['ingredient', 'Ingrediente', 'ingredient'],
    ['customer', 'Cliente', 'customer-detail'],
  ];
  return categories
    .flatMap(([type, label, action]) =>
      (data[type] || [])
        .filter((x) => normalize(x.name + ' ' + (x.phone || '')).includes(q))
        .map((x) => ({ id: x.id, name: x.name, label, action })),
    )
    .slice(0, 8);
}
