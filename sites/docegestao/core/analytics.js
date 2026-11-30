import { ratio } from './domain.js';
import { today, day } from './operations.js';
import { fail } from './security.js';
const shift = (date, n) =>
  new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const between = (d, from, to) => d >= from && d <= to;
export function analyticsPeriod(from, to, now = today()) {
  to = to ? day(to) : now;
  from = from ? day(from) : shift(to, -29);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days < 1 || days > 366) fail('Escolha um período de 1 a 366 dias.');
  return { from, to, days, previousFrom: shift(from, -days), previousTo: shift(from, -1) };
}
export function analytics(data, period, canFinance = true) {
  const { from, to, days, previousFrom, previousTo } = period;
  const all = data.order || [],
    deliveries = all.filter((o) => o.status === 'delivered' && o.deliveredAt),
    rows = deliveries.filter((o) => between(today(o.deliveredAt), from, to)),
    previous = deliveries.filter((o) => between(today(o.deliveredAt), previousFrom, previousTo));
  const summarize = (os) => ({
    count: os.length,
    units: os.reduce((s, o) => s + o.items.reduce((n, i) => n + i.quantity, 0), 0),
    revenue: os.reduce((s, o) => s + o.subtotal - o.discount, 0),
    cost: os.reduce((s, o) => s + (o.deliveryCosts || []).reduce((n, c) => n + c.cost, 0), 0),
  });
  const summary = summarize(rows),
    prior = summarize(previous);
  summary.contribution = summary.revenue - summary.cost;
  summary.average = summary.count ? ratio(summary.revenue, 1, summary.count) : null;
  summary.incomplete = rows.some(
    (o) => !o.deliveryCosts?.length || o.deliveryCosts.some((c) => c.state === 'INCOMPLETO'),
  );
  const buckets = new Map(
    Array.from({ length: days }, (_, i) => {
      const date = shift(from, i);
      return [date, { date, revenue: 0, cost: 0, orders: 0, units: 0, received: 0, spent: 0 }];
    }),
  );
  for (const o of rows) {
    const b = buckets.get(today(o.deliveredAt));
    b.revenue += o.subtotal - o.discount;
    b.cost += (o.deliveryCosts || []).reduce((s, c) => s + c.cost, 0);
    b.orders++;
    b.units += o.items.reduce((s, i) => s + i.quantity, 0);
  }
  const payments = (data.payment || []).filter((p) => between(today(p.at), from, to)),
    expenses = (data.expense || []).filter((e) => between(e.date, from, to));
  if (canFinance) {
    for (const p of payments) buckets.get(today(p.at)).received += p.amount;
    for (const e of expenses) buckets.get(e.date).spent += e.amount;
  }
  const products = new Map(),
    clients = new Map();
  for (const o of rows) {
    let cumulative = 0;
    for (const i of o.items) {
      const p = products.get(i.productId) || {
        id: i.productId,
        name: i.name,
        units: 0,
        revenue: 0,
        cost: 0,
        incomplete: false,
      };
      const gross = i.price * i.quantity,
        discount =
          ratio(o.discount, cumulative + gross, o.subtotal) -
          ratio(o.discount, cumulative, o.subtotal);
      cumulative += gross;
      const costs = (o.deliveryCosts || []).filter((c) => c.productId === i.productId);
      p.units += i.quantity;
      p.revenue += gross - discount;
      p.cost += costs.reduce((s, c) => s + c.cost, 0);
      p.incomplete ||= !costs.length || costs.some((c) => c.state === 'INCOMPLETO');
      products.set(i.productId, p);
    }
    const buyer = clients.get(o.customerId) || {
      id: o.customerId,
      name: (data.customer || []).find((c) => c.id === o.customerId)?.name || 'Cliente',
      orders: 0,
      revenue: 0,
    };
    buyer.orders++;
    buyer.revenue += o.subtotal - o.discount;
    clients.set(o.customerId, buyer);
  }
  const funnel = { open: 0, accepted: 0, delivered: 0, cancelled: 0 };
  for (const o of all.filter((o) => between(today(o.dueAt), from, to)))
    if (o.status in funnel) funnel[o.status]++;
  return {
    period,
    summary,
    previous: { ...prior, contribution: prior.revenue - prior.cost },
    change: prior.revenue
      ? Math.round(((summary.revenue - prior.revenue) * 10000) / prior.revenue) / 100
      : null,
    series: [...buckets.values()],
    products: [...products.values()]
      .map((p) => ({ ...p, contribution: p.revenue - p.cost }))
      .sort((a, b) => b.revenue - a.revenue),
    clients: [...clients.values()].sort((a, b) => b.revenue - a.revenue),
    buyers: clients.size,
    recurring: [...clients.values()].filter((c) => c.orders > 1).length,
    funnel,
    finance: canFinance
      ? {
          received: payments.reduce((s, p) => s + p.amount, 0),
          spent: expenses.reduce((s, e) => s + e.amount, 0),
          receivable: all
            .filter((o) => o.status !== 'cancelled')
            .reduce((s, o) => s + o.total - o.paid, 0),
        }
      : null,
    notice:
      'Entregas pela data em Brasília. Produtos após descontos; frete separado. Resultado parcial antes das despesas; não é lucro líquido. Sem previsão de vendas.',
  };
}
