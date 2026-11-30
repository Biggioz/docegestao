import { repository, audit } from './db.js';
import { text, integer, phone, email, validDate, fail } from './security.js';

export const money = (n, d = 1) => {
  return ratio(n, 1, d);
};
export const ratio = (a, b, d) => {
  if (![a, b, d].every(Number.isSafeInteger) || d <= 0) fail('Valor fora do limite.');
  const n = BigInt(a) * BigInt(b),
    sign = n < 0n ? -1n : 1n;
  const result = Number(sign * ((n * sign + BigInt(Math.floor(d / 2))) / BigInt(d)));
  if (!Number.isSafeInteger(result)) fail('Valor fora do limite.');
  return result;
};
export const brl = (n) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n / 100);
export function assetExists(db, ctx, id) {
  if (!id) return '';
  text(id, 'a imagem', 40);
  if (!db.prepare('SELECT 1 FROM assets WHERE tenant_id=? AND id=?').get(ctx.tenantId, id))
    fail('Imagem não encontrada.', 404);
  if (
    db
      .prepare('SELECT 1 FROM personal_assets WHERE tenant_id=? AND asset_id=?')
      .get(ctx.tenantId, id)
  )
    fail('Uma imagem pessoal não pode ser usada em produtos ou resumos.', 403);
  return id;
}
export function customerData(b) {
  return {
    name: text(b.name, 'o nome', 120),
    phone: phone(b.phone),
    email: b.email ? email(b.email) : '',
    marketing: b.marketing === true,
    marketingEvidence: b.marketing
      ? text(b.marketingEvidence, 'a autorização promocional', 300)
      : '',
    opposed: b.opposed === true,
  };
}
export function saveCustomer(db, ctx, b, id) {
  const r = repository(db, ctx),
    data = customerData(b);
  const duplicate = r
    .list('customer')
    .find((c) => c.id !== id && data.phone && c.phone === data.phone);
  if (duplicate) fail('Este telefone já está cadastrado. Revise o cliente existente.', 409);
  if (id) {
    r.get('customer', id);
    const out = r.update('customer', id, b.version, data);
    for (const o of r.list('order').filter((o) => o.customerId === id)) {
      db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(
        ctx.tenantId,
        o.id,
      );
    }
    return out;
  }
  return r.create('customer', data);
}
export function productData(db, ctx, b) {
  return {
    name: text(b.name, 'o produto', 120),
    price: b.price == null || b.price === '' ? null : integer(b.price, 'o preço', 1, 10000000),
    photoId: assetExists(db, ctx, b.photoId),
    kind: ['made', 'resale'].includes(b.kind) ? b.kind : 'made',
    shelfDays:
      b.shelfDays === null ? null : integer(b.shelfDays ?? 3, 'a validade em dias', 1, 365),
    minMargin:
      b.minMargin == null || b.minMargin === ''
        ? null
        : integer(b.minMargin, 'a margem mínima', 0, 99),
  };
}
export function transitionProduct(db, ctx, id, b) {
  const r = repository(db, ctx), p = r.get('product', id);
  if (!['remove', 'restore'].includes(b.action)) fail('Escolha excluir ou restaurar.');
  const linked = ['recipe', 'order', 'production', 'finished', 'financial-cost', 'financial-goal']
    .some(type => r.list(type).some(row => JSON.stringify(row).includes(id)));
  const catalogStatus = b.action === 'restore' ? 'active' : linked ? 'archived' : 'trashed';
  return r.update('product', id, b.version, {
    ...p, catalogStatus,
    catalogChangedAt: new Date().toISOString(), catalogChangedBy: ctx.userId,
  });
}
export function orderData(db, ctx, b, old) {
  const r = repository(db, ctx),
    c = r.get('customer', text(b.customerId, 'o cliente', 40));
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50)
    fail('Escolha de 1 a 50 itens.');
  const seen = new Set();
  const items = b.items.map((i) => {
    const p = r.get('product', text(i.productId, 'o produto', 40));
    if (['archived', 'trashed'].includes(p.catalogStatus) && !old?.items.some(x => x.productId === p.id))
      fail('Produto fora do catálogo. Restaure-o antes de criar uma nova encomenda.', 409);
    if (seen.has(p.id)) fail('Agrupe o produto em uma linha.');
    seen.add(p.id);
    return {
      productId: p.id,
      name: p.name,
      photoId: p.photoId,
      price: integer(i.price ?? p.price, 'o preço de venda deste item', 1, 10000000),
      quantity: integer(i.quantity, 'a quantidade', 1, 10000),
    };
  });
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  integer(subtotal, 'o total', 1, 1000000000);
  const discount = integer(b.discount ?? 0, 'o desconto', 0, subtotal),
    freight = integer(b.freight ?? 0, 'o frete', 0, 1000000);
  const total = subtotal - discount + freight;
  if (old && old.paid > total)
    fail('O novo total é menor que o recebido. Registre estorno antes de alterar.');
  const mode = b.mode === 'delivery' ? 'delivery' : 'pickup';
  return {
    customerId: c.id,
    items,
    subtotal,
    discount,
    freight,
    total,
    dueAt: validDate(b.dueAt),
    mode,
    address: mode === 'delivery' ? text(b.address, 'o endereço da entrega', 400) : '',
    notes: text(b.notes ?? '', 'as observações', 500, false),
    paid: old?.paid ?? 0,
    status: old?.status ?? 'open',
    summaryConfirmedAt: null,
    deliveredAt: old?.deliveredAt ?? null,
  };
}
export function saveOrder(db, ctx, b, id) {
  const r = repository(db, ctx);
  let out;
  if (id) {
    const old = r.get('order', id);
    if (['delivered', 'cancelled'].includes(old.status))
      fail('Pedido encerrado não pode ser reescrito.');
    out = r.update('order', id, b.version, orderData(db, ctx, b, old));
    db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(ctx.tenantId, id);
  } else out = r.create('order', orderData(db, ctx, b));
  return out;
}
export function snapshot(db, ctx, o) {
  const r = repository(db, ctx),
    c = r.get('customer', o.customerId);
  const t = db.prepare('SELECT * FROM tenants WHERE id=?').get(ctx.tenantId),
    s = JSON.parse(t.settings);
  return {
    orderId: o.id,
    version: o.version,
    company: t.name,
    logoId: s.logoId || '',
    businessPhone: s.showPhone ? s.phone : '',
    customer: c.name.split(' ')[0],
    items: o.items,
    total: o.total,
    discount: o.discount,
    freight: o.freight,
    paid: o.paid,
    balance: o.total - o.paid,
    dueAt: o.dueAt,
    mode: o.mode,
    notes: o.notes,
    confirmedAt: o.summaryConfirmedAt,
    notice:
      'RESUMO DO PEDIDO — não é nota fiscal. A confirmação aceita este resumo e não comprova pagamento ou entrega.',
  };
}
export function ics(o) {
  const dt = (s) => s.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(o.dueAt),
    end = new Date(start.getTime() + 1800000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DoceGestao//Agenda//PT-BR',
    'CALSCALE:GREGORIAN',
    'X-WR-TIMEZONE:America/Sao_Paulo',
    'BEGIN:VEVENT',
    `UID:${o.id}@docegestao.local`,
    `SEQUENCE:${o.version}`,
    `DTSTAMP:${dt(new Date().toISOString())}`,
    `DTSTART:${dt(start.toISOString())}`,
    `DTEND:${dt(end.toISOString())}`,
    'SUMMARY:Encomenda DoceGestão',
    'DESCRIPTION:Consulte os detalhes no aplicativo. Atualizações devem ser importadas manualmente.',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
export function prepareMessage(db, ctx, b) {
  const r = repository(db, ctx),
    c = r.get('customer', text(b.customerId, 'o cliente', 40));
  phone(c.phone, true);
  let message = '',
    photoId = '',
    simulation = null;
  let o;
  if (b.orderId) {
    o = r.get('order', b.orderId);
    if (o.customerId !== c.id) fail('Cliente e pedido não correspondem.');
    if (b.orderVersion !== o.version) fail('O pedido mudou. Revise a mensagem.', 409);
  }
  switch (b.template) {
    case 'confirm':
      if (!o || !b.link) fail('Gere e revise o link privado primeiro.');
      {
        const u = new URL(b.link);
        if (u.origin !== ctx.origin || u.pathname !== '/r' || !/^#[A-Za-z0-9_-]{43}$/.test(u.hash))
          fail('Link inválido.');
      }
      message = `Olá, ${c.name}! Confira e confirme o resumo da sua encomenda (${brl(o.total)}): ${b.link}`;
      break;
    case 'status':
      if (!o) fail('Escolha o pedido.');
      message = `Olá, ${c.name}! Sua encomenda está ${{ open: 'registrada', accepted: 'aceita para atendimento', delivered: 'entregue', cancelled: 'cancelada' }[o.status]}.`;
      break;
    case 'payment':
      if (!o) fail('Escolha o pedido.');
      message =
        o.total > o.paid
          ? `Olá, ${c.name}! O saldo da encomenda é ${brl(o.total - o.paid)}. Podemos combinar o pagamento?`
          : `Olá, ${c.name}! Obrigado pelo pagamento registrado da sua encomenda.`;
      break;
    case 'offer': {
      if (!c.marketing || c.opposed)
        fail('Este cliente não tem autorização promocional ativa.', 403);
      const p = r.get('product', text(b.productId, 'o produto', 40));
      if (!p.photoId) fail('Cadastre uma foto real do produto para a oferta.');
      const discount = integer(b.discountPercent, 'o desconto', 0, 100),
        price = ratio(p.price, 100 - discount, 100);
      simulation = { price, original: p.price, discount };
      photoId = p.photoId;
      message = `Olá, ${c.name}! Oferta individual de ${p.name}: ${brl(price)} (${discount}% de desconto). Consulte disponibilidade. Foto: anexe manualmente.`;
      break;
    }
    case 'free':
      message = '';
      break;
    default:
      fail('Escolha um modelo de mensagem.');
  }
  audit(db, ctx, 'message.prepared', c.id, { template: b.template, orderId: o?.id ?? null });
  return {
    customerId: c.id,
    customer: c.name,
    phone: c.phone,
    message,
    url: `https://wa.me/${c.phone.slice(1)}${message ? '?text=' + encodeURIComponent(message) : ''}`,
    state: 'PREPARED',
    photoId,
    simulation,
    notice:
      'Abre a conversa. Você revisa e envia no WhatsApp. Fotos precisam ser anexadas; o aplicativo não confirma envio.',
  };
}
