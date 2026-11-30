import { repository, audit } from './db.js';
import { ingredient, today } from './operations.js';
import { productData, ratio } from './domain.js';
import { weightedAverage } from './references.js';
import { normalizeName, priceReference } from './guided.js';
import { saveDraft } from './drafts.js';
import { text, integer, fail, digest, validDate } from './security.js';

const list = (v, maximum, name) => {
  if (!Array.isArray(v) || v.length > maximum) fail(`Confira ${name}.`);
  return v;
};
const key = (v) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(v)) fail('Chave de origem inválida.');
  return v;
};
const note = (v, size = 1000) => text(v || '', 'a observação de origem', size, false);
export function importPayload(b) {
  if (b?.schema !== 'docegestao-sheet-1' || JSON.stringify(b).length > 250000)
    fail('Use o arquivo de importação preparado para o DoceGestão, até 250 KB.');
  let url;
  try {
    url = new URL(b.source.url);
  } catch {
    fail('Origem da planilha inválida.');
  }
  if (
    url.origin !== 'https://docs.google.com' ||
    !/^\/spreadsheets\/d\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    fail('Origem da planilha inválida.');
  if (!/^[a-f0-9]{64}$/.test(b.source.snapshotHash)) fail('Resumo da origem inválido.');
  const source = {
    url: url.href,
    title: text(b.source.title, 'o título da origem', 150),
    capturedAt: validDate(b.source.capturedAt),
    snapshotHash: b.source.snapshotHash,
  };
  const ingredients = list(b.ingredients, 200, 'os ingredientes').map((i) => ({
    key: key(i.key),
    ...ingredient({ name: i.name, unit: i.unit }),
    sourceRange: text(i.sourceRange, 'a célula de origem', 180),
    prices: list(i.prices, 20, 'os preços').map((p) => ({
      key: key(p.key),
      stockAmount:
        p.stockAmount == null ? null : integer(p.stockAmount, 'o saldo declarado', 0, 1000000000),
      amount: integer(p.amount, 'a quantidade da referência', 1, 1000000000),
      total: integer(p.total, 'o valor da referência', 1, 100000000),
      supplier: text(p.supplier, 'o fornecedor', 160),
      sourceRange: text(p.sourceRange, 'a origem do preço', 180),
    })),
  }));
  const products = list(b.products, 100, 'os produtos').map((p) => ({
    key: key(p.key),
    name: text(p.name, 'o produto', 120),
    price: p.price == null ? null : integer(p.price, 'o preço', 1, 100000000),
    description: note(p.description, 1500),
    sourceRange: text(p.sourceRange, 'a origem do produto', 180),
  }));
  const drafts = list(b.drafts, 40, 'as fichas').map((d) => ({
    key: key(d.key),
    productKey: d.productKey ? key(d.productKey) : '',
    name: text(d.name, 'a ficha', 120),
    preparation: ['baked', 'heated', 'cold'].includes(d.preparation) ? d.preparation : 'cold',
    yield: d.yield == null ? null : integer(d.yield, 'o rendimento', 1, 100000),
    instructions: note(d.instructions, 5000),
    sourceRange: text(d.sourceRange, 'a origem da ficha', 180),
    lines: list(d.lines, 100, 'os ingredientes da ficha').map((l) => ({
      ingredientKey: l.ingredientKey ? key(l.ingredientKey) : '',
      sourceName: l.ingredientKey ? '' : text(l.sourceName, 'o ingrediente da origem', 160),
      unit: ['g', 'ml', 'un'].includes(l.unit) ? l.unit : 'g',
      amount: integer(l.amount, 'a quantidade usada', 1, 1000000000),
    })),
  }));
  for (const items of [ingredients, products, drafts])
    if (new Set(items.map((i) => i.key)).size !== items.length) fail('Chave de origem repetida.');
  for (const items of [ingredients, products])
    if (new Set(items.map((i) => normalizeName(i.name))).size !== items.length)
      fail('Nomes repetidos na importação. Confira as variantes.');
  for (const i of ingredients)
    if (new Set(i.prices.map((p) => p.key)).size !== i.prices.length) fail('Referência repetida.');
  const ingredientKeys = new Set(ingredients.map((i) => i.key)),
    productKeys = new Set(products.map((p) => p.key));
  for (const d of drafts) {
    if (d.productKey && !productKeys.has(d.productKey)) fail('Produto da ficha ausente.');
    if (d.lines.some((l) => l.ingredientKey && !ingredientKeys.has(l.ingredientKey)))
      fail('Ingrediente da ficha ausente.');
  }
  const observations = list(b.observations, 150, 'os saldos e observações').map((x) =>
    note(x, 700),
  );
  const warnings = list(b.warnings, 60, 'as pendências').map((x) => note(x, 700));
  return { schema: b.schema, source, ingredients, products, drafts, observations, warnings };
}
export function previewSheetImport(db, ctx, body) {
  const data = importPayload(body),
    r = repository(db, ctx);
  const imported = r.list('sheet-import').find((x) => x.source.url === data.source.url);
  const conflicts = [];
  if (imported && imported.source.snapshotHash !== data.source.snapshotHash)
    conflicts.push(
      'Já existe uma versão desta planilha. A atualização exige revisão dos vínculos; nenhum registro será sobrescrito.',
    );
  if (!imported)
    for (const [type, items] of [
      ['ingredient', data.ingredients],
      ['product', data.products],
    ]) {
      const current = r.list(type);
      for (const item of items)
        if (current.some((x) => normalizeName(x.name) === normalizeName(item.name)))
          conflicts.push(
            `Já existe ${type === 'product' ? 'produto' : 'ingrediente'}: ${item.name}. Confira o cadastro antes de importar; não unimos automaticamente.`,
          );
    }
  const revision = digest(
    JSON.stringify(
      ['ingredient', 'product', 'sheet-import'].map((t) => r.list(t).map((x) => [x.id, x.version])),
    ),
  );
  return {
    source: data.source,
    counts: {
      ingredients: data.ingredients.length,
      products: data.products.length,
      drafts: data.drafts.length,
      prices: data.ingredients.reduce((n, i) => n + i.prices.length, 0),
    },
    warnings: data.warnings,
    conflicts,
    alreadyImported: !!imported && imported.source.snapshotHash === data.source.snapshotHash,
    previewToken: digest(ctx.tenantId + ctx.userId + JSON.stringify(data) + revision),
  };
}
export function commitSheetImport(db, ctx, b) {
  const data = importPayload(b.bundle),
    p = previewSheetImport(db, ctx, data),
    r = repository(db, ctx);
  if (b.reviewed !== true) fail('Confira a prévia antes de importar.');
  if (p.previewToken !== b.previewToken)
    fail('Os cadastros ou a planilha mudaram. Confira a prévia novamente.', 409);
  if (p.conflicts.length) fail(p.conflicts[0], 409);
  if (p.alreadyImported)
    return {
      id: r.list('sheet-import').find((x) => x.source.url === data.source.url).id,
      alreadyImported: true,
    };
  const origin = (range) => ({
    origin: 'spreadsheet',
    review: 'needs-review',
    completeness: 'partial',
    source: { url: data.source.url, range, snapshotHash: data.source.snapshotHash },
    responsible: ctx.userId,
    date: data.source.capturedAt,
    version: 1,
  });
  const ingredients = new Map(),
    products = new Map(),
    prices = [],
    draftKeys = [];
  for (const i of data.ingredients) {
    const record = r.create('ingredient', {
      ...ingredient(i),
      provenance: { name: origin(i.sourceRange), unit: origin(i.sourceRange) },
    });
    ingredients.set(i.key, record);
    for (const price of i.prices)
      prices.push({
        ...price,
        ingredientId: record.id,
        ingredientName: record.name,
        unit: record.unit,
        status: 'needs-review',
        purchaseDate: null,
      });
  }
  for (const p of data.products) {
    const record = r.create('product', {
      ...productData(db, ctx, { name: p.name, price: p.price, shelfDays: null }),
      description: p.description,
      provenance: { name: origin(p.sourceRange), price: origin(p.sourceRange) },
    });
    products.set(p.key, record);
  }
  for (const d of data.drafts) {
    const product = d.productKey ? products.get(d.productKey) : null;
    const values = [];
    const add = (name, value, checked = false) =>
      values.push({ name, value: value == null ? '' : String(value), checked });
    add('productId', product?.id || '');
    add('name', d.name);
    add('preparation', d.preparation);
    add('yield', d.yield);
    add('instructions', d.instructions);
    add('activeHours', '');
    add('activeMinutes', '');
    add('extra', '');
    add('extraComplete', '', false);
    add('includedLabor', '');
    add('costsReviewed', '', false);
    for (const line of d.lines.length ? d.lines : [null]) {
      const i = line ? ingredients.get(line.ingredientKey) : null;
      add('ingredientId', i?.id || '');
      add('sourceIngredient', line?.sourceName || '');
      add('newName', '');
      add('unit', i?.unit || line?.unit || 'g');
      add('amount', line ? line.amount / 1000 : '');
      add('referenceAmount', '');
      add('referenceTotal', '');
    }
    const draftKey = 'sheet-' + digest(data.source.url).slice(0, 16) + '-' + d.key;
    saveDraft(db, ctx, draftKey, {
      kind: 'guided-recipe',
      version: 0,
      data: {
        values,
        context: product ? { productId: product.id, version: product.version } : {},
        counts: { guided: Math.max(1, d.lines.length) },
        step: 0,
      },
    });
    draftKeys.push({ key: draftKey, name: d.name, sourceRange: d.sourceRange });
  }
  const averages = [];
  for (const i of ingredients.values()) {
    const rows = prices.filter((p) => p.ingredientId === i.id && p.stockAmount > 0);
    if (!rows.length) continue;
    const weighted = weightedAverage(
      rows.map((p) => ({ amount: p.stockAmount, cost: ratio(p.total, p.stockAmount, p.amount) })),
    );
    averages.push({
      key: 'avg_' + i.id,
      ingredientId: i.id,
      ingredientName: i.name,
      unit: i.unit,
      ...weighted,
      supplier: 'Saldo declarado na planilha',
      sourceRange: rows.map((p) => p.sourceRange).join('; '),
      sources: rows.map((p) => ({
        key: p.key,
        amount: p.stockAmount,
        total: p.total,
        packageAmount: p.amount,
        range: p.sourceRange,
      })),
      status: 'needs-review',
      purchaseDate: null,
    });
  }
  const imported = r.create('sheet-import', {
    source: data.source,
    counts: p.counts,
    prices,
    averages,
    drafts: draftKeys,
    observations: data.observations,
    warnings: data.warnings,
    ingredientIds: [...ingredients.values()].map((i) => i.id),
    productIds: [...products.values()].map((i) => i.id),
  });
  audit(db, ctx, 'spreadsheet.imported', imported.id, p.counts);
  return { id: imported.id, ...p.counts };
}
export function confirmSheetPrice(db, ctx, id, b) {
  const r = repository(db, ctx),
    record = r.get('sheet-import', id);
  if (record.version !== b.version)
    fail('As referências mudaram. Atualize antes de confirmar.', 409);
  if (b.reviewed !== true) fail('Confira quantidade, unidade e valor antes de usar a referência.');
  const collection = record.averages?.some((p) => p.key === b.priceKey) ? 'averages' : 'prices';
  const selected = record[collection].find((p) => p.key === b.priceKey);
  if (!selected) fail('Referência não encontrada.', 404);
  if (selected.referenceId) return { referenceId: selected.referenceId };
  const ref = priceReference(db, ctx, {
    ingredientId: selected.ingredientId,
    amount: selected.amount,
    total: selected.total,
    date: today(),
    evidence:
      `Planilha revisada em ${today()}; compra sem data. ${collection === 'averages' ? 'Média ponderada do saldo declarado. ' : ''}${selected.supplier}. ${selected.sourceRange}`.slice(
        0,
        250,
      ),
  });
  const provenance = {
    ...ref.provenance,
    origin: 'spreadsheet',
    source: {
      url: record.source.url,
      range: selected.sourceRange,
      snapshotHash: record.source.snapshotHash,
    },
    review: 'confirmed',
    purchaseDate: null,
    ...(collection === 'averages'
      ? { method: 'weighted-stock-declaration', dependencies: selected.sources }
      : {}),
  };
  r.update('price-reference', ref.id, ref.version, { ...ref, provenance });
  r.update('sheet-import', id, record.version, {
    ...record,
    [collection]: record[collection].map((p) =>
      p.key === b.priceKey ? { ...p, status: 'confirmed', referenceId: ref.id } : p,
    ),
  });
  return { referenceId: ref.id };
}
