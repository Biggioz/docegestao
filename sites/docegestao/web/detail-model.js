import { dayInSaoPaulo } from './ui-model.js';
export function inPeriod(timestamp, { from = '', to = '' } = {}) {
  if (!timestamp) return false;
  const day = dayInSaoPaulo(timestamp);
  return (!from || day >= from) && (!to || day <= to);
}
export function selectOrders(orders, { status = 'all', from = '', to = '', product = '' } = {}) {
  return orders
    .filter(
      (o) =>
        (status === 'all' ||
          (status === 'receivable' && o.status !== 'cancelled' && o.total > o.paid) ||
          (status === 'active'
            ? !['delivered', 'cancelled'].includes(o.status)
            : o.status === status)) &&
        ((!from && !to) || inPeriod(o.dueAt, { from, to })) &&
        (!product || o.items.some((i) => i.productId === product)),
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
export function deliveredDetails(data, period = {}) {
  const orders = data.order
    .filter((o) => o.status === 'delivered' && inPeriod(o.deliveredAt, period))
    .sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt));
  const rows = orders.map((o) => {
    const costs = o.deliveryCosts || [];
    return {
      order: o,
      products: o.subtotal - o.discount,
      freight: o.freight,
      total: o.total,
      knownCost: costs.reduce((s, l) => s + l.cost, 0),
      incomplete: !costs.length || costs.some((l) => l.state === 'INCOMPLETO'),
    };
  });
  return {
    rows,
    count: rows.length,
    units: rows.reduce((s, r) => s + r.order.items.reduce((n, i) => n + i.quantity, 0), 0),
    revenue: rows.reduce((s, r) => s + r.products, 0),
    freight: rows.reduce((s, r) => s + r.freight, 0),
    cost: rows.reduce((s, r) => s + r.knownCost, 0),
    contribution: rows.reduce((s, r) => s + r.products - r.knownCost, 0),
    incomplete: rows.some((r) => r.incomplete),
  };
}
