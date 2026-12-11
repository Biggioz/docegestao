import { repository, audit } from './db.js';
import { text, integer, validDate, fail } from './security.js';
import { ratio } from './domain.js';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { priceObservations, stockCostReference } from './references.js';

export const today = (value = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
export function day(v) {
  if (
    typeof v !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(v) ||
    !Number.isFinite(Date.parse(v + 'T12:00:00Z')) ||
    new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) !== v
  )
    fail('Confira a validade.');
  return v;
}
export function ingredient(b) {
  return {
    name: text(b.name, 'o ingrediente e a variante', 160),
    unit: ['g', 'ml', 'un'].includes(b.unit) ? b.unit : fail('Escolha g, ml ou un.'),
    minimum: integer(b.minimum ?? 0, 'o mínimo', 0, 1000000000),
  };
}
export function parseInvoice(xml) {
  text(xml, 'o XML', 1000000);
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))
    fail('XML com recursos externos não é permitido.');
  if (XMLValidator.validate(xml) !== true) fail('XML inválido.');
  const parsed = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
    processEntities: false,
  }).parse(xml);
  const inf = (parsed.nfeProc?.NFe || parsed.NFe)?.infNFe;
  if (!inf) fail('XML de NF-e não reconhecido. Use a entrada manual.');
  const det = Array.isArray(inf.det) ? inf.det : [inf.det].filter(Boolean);
  if (!det.length || det.length > 200) fail('Quantidade de itens não suportada.');
  const decimal = (v) => {
    if (!/^\d+(\.\d{1,10})?$/.test(String(v))) fail('Valor fiscal inválido.');
    return Number(v);
  };
  return {
    source: 'XML local — precisa conferir',
    documentKey: String(inf['@_Id'] || '').replace(/^NFe/, ''),
    supplier: String(inf.emit?.xNome || ''),
    date: String(inf.ide?.dhEmi || inf.ide?.dEmi || '').slice(0, 10),
    lines: det.map((d) => ({
      description: String(d.prod?.xProd || ''),
      unit: String(d.prod?.uCom || ''),
      quantity: decimal(d.prod?.qCom),
      total:
        Math.round(decimal(d.prod?.vProd) * 100) - Math.round(decimal(d.prod?.vDesc || 0) * 100),
      category: 'review',
      validation: 'suggested',
    })),
    notice:
      'Confira equivalência, quantidade útil, frete/descontos e classificação. Importar não altera estoque.',
  };
}
export function purchase(db, ctx, b) {
  const r = repository(db, ctx);
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 200)
    fail('Confira os itens da compra.');
  const key = text(b.documentKey, 'a referência única da compra', 100);
  if (r.list('purchase').some((p) => p.documentKey === key))
    fail('Compra já registrada. Confira o documento existente.', 409);
  const lines = b.lines.map((l) => {
    const category = ['ingredient', 'packaging', 'expense', 'personal'].includes(l.category)
      ? l.category
      : fail('Classifique cada item.');
    if (['ingredient', 'packaging'].includes(category)) r.get('ingredient', l.ingredientId);
    return {
      category,
      ingredientId: ['ingredient', 'packaging'].includes(category) ? l.ingredientId : '',
      description: text(l.description, 'a descrição', 160),
      amount: integer(l.amount, 'a quantidade útil', 1, 1000000000),
      total: integer(l.total, 'o valor total', 1, 100000000),
      received: 0,
    };
  });
  return r.create('purchase', {
    documentKey: key,
    supplier: text(b.supplier, 'o fornecedor', 160),
    date: day(b.date),
    lines,
    source: b.source === 'XML' ? 'XML revisado' : 'manual',
    status: 'documented',
  });
}
export function receive(db, ctx, id, b) {
  const r = repository(db, ctx),
    p = r.get('purchase', id);
  if (p.version !== b.version) fail('A compra mudou. Revise o recebimento.', 409);
  if (!Array.isArray(b.lines) || !b.lines.length) fail('Informe os itens recebidos.');
  const lines = p.lines.map((l) => ({ ...l }));
  const seen = new Set();
  for (const x of b.lines) {
    const index = integer(x.index, 'o item', 0, lines.length - 1);
    if (seen.has(index)) fail('Item repetido.');
    seen.add(index);
    const l = lines[index];
    if (!['ingredient', 'packaging'].includes(l.category))
      fail('Item pessoal/despesa não entra no estoque.');
    const amount = integer(x.amount, 'a quantidade recebida', 1, l.amount - l.received);
    const expires = day(x.expires);
    if (expires < today()) fail('Recebimento de lote vencido bloqueado.');
    r.create('lot', {
      ingredientId: l.ingredientId,
      amount,
      initialAmount: amount,
      expires,
      batch: text(x.batch || p.documentKey, 'o lote', 100),
      purchaseId: id,
      cost: ratio(l.total, l.received + amount, l.amount) - ratio(l.total, l.received, l.amount),
      status: 'available',
    });
    l.received += amount;
    audit(db, ctx, 'inventory.received', id, { index, amount });
  }
  return r.update('purchase', id, p.version, {
    ...p,
    lines,
    status: lines
      .filter((l) => ['ingredient', 'packaging'].includes(l.category))
      .every((l) => l.received === l.amount)
      ? 'received'
      : 'partial',
  });
}
export function recipe(db, ctx, b) {
  const r = repository(db, ctx);
  r.get('product', b.productId);
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 100)
    fail('Inclua os ingredientes da receita.');
  const seen = new Set();
  const lines = b.lines.map((l) => {
    r.get('ingredient', l.ingredientId);
    if (seen.has(l.ingredientId)) fail('Agrupe o ingrediente em uma linha.');
    seen.add(l.ingredientId);
    return {
      ingredientId: l.ingredientId,
      amount: integer(l.amount, 'a quantidade usada', 1, 1000000000),
    };
  });
  const energy = b.energy || {};
  const kind = ['electric', 'bottled_lpg', 'piped_gn', 'piped_lpg', 'none', 'unknown'].includes(
    energy.kind,
  )
    ? energy.kind
    : 'unknown';
  let e = { kind, state: 'INCOMPLETO', cost: null };
  if (kind === 'none') e = { kind, state: 'MEDIDO', cost: 0 };
  else if (kind !== 'unknown' && energy.rateMilli != null) {
    const rate = integer(energy.rateMilli, 'o consumo por hora (milésimos)', 1, 1000000),
      minutes = integer(energy.minutes, 'os minutos incluindo pré-aquecimento', 1, 10000),
      unitPrice = integer(energy.unitPrice, 'o preço por kg/m³/kWh', 1, 1000000),
      share = integer(energy.sharePercent ?? 100, 'a parcela deste ciclo', 1, 100);
    e = {
      kind,
      state: energy.measured === true ? 'MEDIDO' : 'ESTIMADO',
      rateMilli: rate,
      minutes,
      unitPrice,
      sharePercent: share,
      cost: ratio(rate * minutes, unitPrice * share, 6000000),
      evidence: text(energy.evidence, 'a origem do consumo', 250),
    };
    if (kind === 'bottled_lpg') {
      e.bottleMassMilli = integer(
        energy.bottleMassMilli,
        'a massa real do botijão em milésimos de kg',
        1,
        1000000,
      );
    }
  }
  return r.create('recipe', {
    productId: b.productId,
    number: r.list('recipe').filter((x) => x.productId === b.productId).length + 1,
    yield: integer(b.yield, 'o rendimento', 1, 100000),
    lines,
    energy: e,
    extra: integer(b.extra ?? 0, 'os outros custos por fornada', 0, 10000000),
    extraComplete: b.extraComplete === true,
    work: {
      ...(latestRecipe(r, b.productId)?.work || {}),
      activeMinutes:
        b.activeMinutes == null || b.activeMinutes === ''
          ? (latestRecipe(r, b.productId)?.work?.activeMinutes ?? null)
          : integer(b.activeMinutes, 'o tempo ativo', 0, 100000),
      passiveMinutes:
        b.passiveMinutes == null || b.passiveMinutes === ''
          ? (latestRecipe(r, b.productId)?.work?.passiveMinutes ?? null)
          : integer(b.passiveMinutes, 'a espera sem trabalho', 0, 100000),
      costsReviewed: false,
    },
  });
}
export function latestRecipe(r, productId) {
  return r
    .list('recipe')
    .filter((x) => x.productId === productId)
    .sort((a, b) => b.number - a.number)[0];
}
export function aptLots(r, ingredientId, on = today()) {
  return r
    .list('lot')
    .filter(
      (l) =>
        l.ingredientId === ingredientId &&
        l.status === 'available' &&
        l.expires >= on &&
        l.amount > 0,
    )
    .sort((a, b) => a.expires.localeCompare(b.expires) || a.createdAt.localeCompare(b.createdAt));
}
export function costRecipe(r, rec) {
  let total = rec.extra,
    missing = [];
  const components = [];
  for (const l of rec.lines) {
    const obs = priceObservations(r, l.ingredientId);
    const stock = stockCostReference(r, l.ingredientId, today());
    const basis = stock || obs[0];
    const i = r.get('ingredient', l.ingredientId);
    if (!basis) {
      missing.push(i.name);
      continue;
    }
    const cost = ratio(basis.total, l.amount, basis.amount);
    total += cost;
    components.push({
      ingredientId: i.id,
      name: i.name,
      amount: l.amount,
      cost,
      source: basis.purchaseId,
      sourceKind: basis.sourceKind,
      ...(stock
        ? { stockLots: stock.lots, referenceAmount: stock.amount, referenceTotal: stock.total }
        : {}),
      review: 'confirmed',
      date: basis.date,
      unit: i.unit,
      previousCost: !stock && obs[1] ? ratio(obs[1].total, l.amount, obs[1].amount) : null,
    });
  }
  if (rec.energy.cost == null) {
    missing.push('energia/gás');
    total += rec.energy.knownCost ?? 0;
  } else total += rec.energy.cost;
  if (!rec.extraComplete) missing.push('outros custos não conferidos');
  if (rec.waterEstimate?.state === 'INCOMPLETO') missing.push(...rec.waterEstimate.missing);
  return {
    total,
    unit: ratio(total, 1, rec.yield),
    state: missing.length ? 'INCOMPLETO' : rec.waterEstimate?.state === 'ESTIMADO' ? 'ESTIMADO' : rec.energy.state,
    missing,
    components,
    provenance: {
      origin: 'calculation',
      review: 'confirmed',
      completeness: missing.length ? 'partial' : 'sufficient',
      source: { type: 'recipe', id: rec.id, version: rec.version },
      dependencies: components.flatMap((c) =>
        c.stockLots
          ? c.stockLots.map((l) => ({
              id: l.id,
              type: 'lot',
              version: l.version,
              amount: l.amount,
              cost: l.cost,
            }))
          : [{ id: c.source, type: c.sourceKind, date: c.date }],
      ),
      date: new Date().toISOString(),
      version: 1,
    },
    recipeId: rec.id,
    recipeNumber: rec.number,
    formula:
      'Σ(custo residual dos lotes aptos ÷ saldo apto × quantidade usada); sem saldo apto, referência histórica identificada. Somar energia e outros, dividir pelo rendimento. Média ponderada de referência, sem reescrever produções ou alterar consumo físico por lote.',
  };
}
export function produce(db, ctx, b) {
  const r = repository(db, ctx),
    rec = r.get('recipe', b.recipeId),
    p = r.get('product', rec.productId);
  if (r.list('product-composition').some(x => x.productId === p.id))
    fail('Produção composta ainda não está liberada. O fluxo legado não pode ignorar os componentes.', 409);
  const batches = integer(b.batches, 'as fornadas realizadas', 1, 10000);
  const expires = day(b.expires);
  if (expires < today()) fail('Validade do produto acabado já passou.');
  const consumed = [];
  let ingredientCost = 0;
  for (const line of rec.lines) {
    let need = line.amount * batches;
    integer(need, 'a quantidade total', 1, 1000000000);
    const lots = aptLots(r, line.ingredientId);
    if (lots.reduce((s, l) => s + l.amount, 0) < need)
      fail('Estoque apto insuficiente para esta produção.', 409);
    for (const lot of lots) {
      if (!need) break;
      const amount = Math.min(lot.amount, need),
        cost =
          ratio(lot.cost, lot.initialAmount - lot.amount + amount, lot.initialAmount) -
          ratio(lot.cost, lot.initialAmount - lot.amount, lot.initialAmount);
      r.update('lot', lot.id, lot.version, { ...lot, amount: lot.amount - amount });
      consumed.push({ lotId: lot.id, ingredientId: line.ingredientId, amount, cost });
      ingredientCost += cost;
      need -= amount;
    }
  }
  const output = integer(b.output ?? rec.yield * batches, 'o rendimento real', 1, 10000000),
    energy = (rec.energy.cost ?? rec.energy.knownCost ?? 0) * batches,
    totalCost = ingredientCost + energy + rec.extra * batches;
  const run = r.create('production', {
    productId: p.id,
    recipeId: rec.id,
    batches,
    output,
    consumed,
    expires,
    costSnapshot: {
      ingredientCost,
      energy,
      extra: rec.extra * batches,
      total: totalCost,
      state: rec.energy.cost == null || !rec.extraComplete || rec.waterEstimate?.state === 'INCOMPLETO' ? 'INCOMPLETO' : rec.waterEstimate?.state === 'ESTIMADO' ? 'ESTIMADO' : rec.energy.state,
      ...(rec.waterEstimate ? { waterEstimate: rec.waterEstimate } : {}),
    },
    completedAt: new Date().toISOString(),
  });
  r.create('finished', {
    productId: p.id,
    productionId: run.id,
    amount: output,
    initialAmount: output,
    expires,
    totalCost,
    costState: run.costSnapshot.state,
  });
  audit(db, ctx, 'production.completed', run.id, { output });
  return run;
}
export function deliver(db, ctx, id, b) {
  const r = repository(db, ctx),
    o = r.get('order', id);
  if (o.version !== b.version) fail('Pedido alterado. Revise.', 409);
  if (o.status !== 'accepted') fail('Aceite o pedido antes de entregar.');
  const costs = [];
  for (const item of o.items) {
    let need = item.quantity;
    const lots = r
      .list('finished')
      .filter((l) => l.productId === item.productId && l.amount > 0 && l.expires >= today())
      .sort((a, b) => a.expires.localeCompare(b.expires));
    if (lots.reduce((s, l) => s + l.amount, 0) < need)
      fail('Não há produto acabado apto suficiente. Registre a produção realizada.', 409);
    for (const l of lots) {
      if (!need) break;
      const amount = Math.min(need, l.amount);
      r.update('finished', l.id, l.version, { ...l, amount: l.amount - amount });
      costs.push({
        productId: item.productId,
        lotId: l.id,
        amount,
        cost:
          ratio(l.totalCost, l.initialAmount - l.amount + amount, l.initialAmount) -
          ratio(l.totalCost, l.initialAmount - l.amount, l.initialAmount),
        state: l.costState,
      });
      need -= amount;
    }
  }
  return r.update('order', id, o.version, {
    ...o,
    status: 'delivered',
    deliveredAt: new Date().toISOString(),
    deliveryCosts: costs,
  });
}
export function payment(db, ctx, id, b) {
  const r = repository(db, ctx),
    o = r.get('order', id);
  if (o.version !== b.version) fail('Pedido mudou. Revise o pagamento.', 409);
  if (o.status === 'cancelled') fail('Pedido cancelado.');
  const amount = integer(b.amount, 'o pagamento', 1, o.total - o.paid);
  const method = ['pix', 'cash', 'card'].includes(b.method)
    ? b.method
    : fail('Escolha o meio declarado.');
  r.create('payment', {
    orderId: id,
    amount,
    method,
    at: new Date().toISOString(),
    kind: 'receipt',
  });
  db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(ctx.tenantId, id);
  return r.update('order', id, o.version, {
    ...o,
    paid: o.paid + amount,
    summaryConfirmedAt: null,
  });
}
