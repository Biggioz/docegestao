import { ratio } from './domain.js';

export function weightedAverage(rows) {
  const amount = rows.reduce((n, r) => n + r.amount, 0),
    total = rows.reduce((n, r) => n + r.cost, 0);
  if (
    !rows.length ||
    amount <= 0 ||
    !Number.isSafeInteger(amount) ||
    !Number.isSafeInteger(total) ||
    total < 0
  )
    throw Error('Estoque fora do limite de cálculo.');
  return { amount, total };
}

// Current stock reference: residual cents and quantities, never a mean of supplier quotes.
// Consumed cost follows the same accumulated-cent allocation used by physical operations.
export function stockCostReference(r, ingredientId, on) {
  const lots = r
    .list('lot')
    .filter(
      (l) =>
        l.ingredientId === ingredientId &&
        l.status === 'available' &&
        l.expires >= on &&
        l.amount > 0,
    );
  if (!lots.length) return null;
  const sources = lots.map((l) => ({
    id: l.id,
    version: l.version,
    amount: l.amount,
    cost: l.cost - ratio(l.cost, l.initialAmount - l.amount, l.initialAmount),
    expires: l.expires,
  }));
  const { amount, total } = weightedAverage(sources);
  return {
    amount,
    total,
    date: on,
    purchaseId: ingredientId,
    sourceKind: 'stock-average',
    lots: sources,
  };
}

// Compare the original fractions. Rounded cents per gram can hide price changes.
export function compareObservationPrices(a, b) {
  const delta = BigInt(a.total) * BigInt(b.amount) - BigInt(b.total) * BigInt(a.amount);
  return delta < 0n ? -1 : delta > 0n ? 1 : 0;
}

// The same ordered observations feed reference costing and the historical radar.
export function priceObservations(r, ingredientId, manual = true) {
  const purchases = r.list('purchase').flatMap((p) =>
    p.lines
      .filter((l) => l.ingredientId === ingredientId)
      .map((l) => ({
        ...l,
        purchaseId: p.id,
        documentId: p.id,
        date: p.date,
        supplier: p.supplier,
        createdAt: p.createdAt,
        sequence: p.sequence,
        sourceKind: 'purchase',
      })),
  );
  const references = manual
    ? r
        .list('price-reference')
        .filter((p) => p.ingredientId === ingredientId)
        .map((p) => ({
          ...p,
          purchaseId: p.id,
          documentId: p.id,
          supplier: 'Preço informado e confirmado',
          sourceKind: 'manual',
        }))
    : [];
  const ordered = [...purchases, ...references]
    .map((p) => ({
      ...p,
      perBase: ratio(p.total, 1000, p.amount),
      perThousandBase: ratio(p.total, 1000000, p.amount),
    }))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.sequence - a.sequence,
    );
  return ordered.map((p, index) => ({
    ...p,
    comparisonToPrevious: ordered[index + 1]
      ? compareObservationPrices(p, ordered[index + 1])
      : null,
  }));
}
