// REC-MULTI-001: quantidades em milésimos da unidade-base, moeda em centavos.
// Funções puras: não alteram catálogo, preços, estoque ou snapshots.
import { fail, integer } from './security.js';

const units = new Set(['g', 'ml', 'un']);
const positive = (n) => integer(n, 'a quantidade', 1, 1000000000);
const gcd = (a, b) => b === 0n ? a : gcd(b, a % b);
function add(a, b) {
  const n = a.n * b.d + b.n * a.d, d = a.d * b.d, g = gcd(n, d);
  return { n: n / g, d: d / g };
}
function rounded(f) {
  const value = Number((2n * f.n + f.d) / (2n * f.d));
  if (!Number.isSafeInteger(value)) fail('Custo fora do limite.');
  return value;
}

/** Resolver deve fornecer exclusivamente versões da empresa autorizada. */
export function compositionCost(components, resolve) {
  if (!Array.isArray(components) || !components.length || components.length > 100)
    fail('Informe os componentes do produto.');
  const dependencies = [], missing = new Set();
  let estimated = false, visited = 0;
  function portion(line, path) {
    if (++visited > 1000 || path.length > 30) fail('Composição excede o limite.');
    positive(line.amount);
    if (!units.has(line.unit)) fail('Escolha g, ml ou un.');
    if (path.includes(line.recipeId)) fail('A composição contém um ciclo.');
    const rec = resolve(line.recipeId);
    if (!rec || rec.id !== line.recipeId) fail('Receita não encontrada.', 404);
    if (!units.has(rec.outputUnit) || rec.outputAmount == null) {
      missing.add(`Rendimento: ${rec.id}`);
      return { n: 0n, d: 1n };
    }
    positive(rec.outputAmount);
    if (rec.outputUnit !== line.unit) fail('Unidades incompatíveis; confirme uma conversão.');
    let cost = { n: 0n, d: 1n };
    // ownCost exclui componentes: inclui somente custos próprios desta preparação.
    if (rec.ownCost == null) missing.add(`Custo: ${rec.id}`);
    else cost.n = BigInt(integer(rec.ownCost, 'o custo próprio', 0, 100000000));
    if (rec.state === 'INCOMPLETO') missing.add(`Componentes pendentes: ${rec.id}`);
    if (rec.state !== 'MEDIDO') estimated = true;
    dependencies.push({ id: rec.id, version: rec.version, amount: line.amount, unit: line.unit });
    const children = rec.components || [];
    if (!Array.isArray(children) || children.length > 100) fail('Composição inválida.');
    for (const child of children) cost = add(cost, portion(child, [...path, rec.id]));
    return { n: cost.n * BigInt(line.amount), d: cost.d * BigInt(rec.outputAmount) };
  }
  let total = { n: 0n, d: 1n };
  for (const line of components) total = add(total, portion(line, []));
  return {
    knownCost: rounded(total),
    total: missing.size ? null : rounded(total),
    fraction: { numerator: String(total.n), denominator: String(total.d) },
    state: missing.size ? 'INCOMPLETO' : estimated ? 'ESTIMADO' : 'MEDIDO',
    missing: [...missing], dependencies,
  };
}

/** Disponibilidade recebida já deve excluir vencimentos, bloqueios e reservas. */
export function sharedDemand(lines, availability) {
  if (!Array.isArray(lines) || lines.length > 1000) fail('Planejamento inválido.');
  const demand = new Map();
  for (const line of lines) {
    if (!units.has(line.unit)) fail('Unidade inválida.');
    const key = line.recipeId;
    const old = demand.get(key);
    if (old && old.unit !== line.unit) fail('Unidades incompatíveis.');
    const amount = BigInt(positive(line.amount)) * BigInt(positive(line.quantity));
    demand.set(key, { unit: line.unit, amount: (old?.amount || 0n) + amount });
  }
  return [...demand].map(([recipeId, item]) => {
    const stock = availability(recipeId);
    if (!stock || stock.unit !== item.unit) fail('Disponibilidade sem unidade compatível.');
    const available = BigInt(integer(stock.amount, 'o saldo apto', 0, 1000000000));
    if (item.amount > BigInt(Number.MAX_SAFE_INTEGER)) fail('Demanda fora do limite.');
    return { recipeId, unit: item.unit, required: Number(item.amount),
      available: Number(available), shortage: Number(item.amount > available ? item.amount - available : 0n),
      remaining: Number(available > item.amount ? available - item.amount : 0n) };
  });
}

/** A named scenario is a calculation, not a product link or a stock reservation. */
export function portionScenarios(raw, output, knownCost, state) {
  if (raw == null) return { items: [], balance: null };
  if (!Array.isArray(raw) || raw.length > 50) fail('Inclua até 50 cenários de porção.');
  const items = raw.map((line) => {
    if (!line || typeof line.name !== 'string' || line.name.length > 120) fail('Confira o nome do cenário.');
    const name = line.name.trim();
    const unit = line.unit;
    if (!units.has(unit)) fail('Confira a unidade da porção.');
    const amount = line.amount == null ? null : positive(line.amount);
    const quantity = line.quantity == null ? null : integer(line.quantity, 'as unidades planejadas', 1, 1000000);
    if (!name && amount == null && quantity == null) return null;
    const compatible = amount != null && unit === output.unit && output.amount != null;
    const cost = compatible && Number.isSafeInteger(knownCost) && knownCost >= 0 && knownCost <= 100000000
      ? compositionCost([{ recipeId:'scenario',amount,unit }], () => ({id:'scenario',version:1,outputAmount:output.amount,outputUnit:output.unit,ownCost:knownCost,state})).knownCost
      : null;
    return { name, unit, amount, quantity, knownCost:cost, state:cost == null || !name ? 'INCOMPLETO' : state,
      missing: !name ? 'Nome do cenário' : amount == null ? 'Quantidade por produto' : !compatible ? 'Unidade incompatível com o rendimento' : cost == null ? 'Custo não disponível' : null };
  }).filter(Boolean);
  const balance = items.length && items.every(x=>x.name && x.amount != null && x.quantity != null && x.unit === output.unit)
    ? sharedDemand(items.map(x=>({recipeId:'scenario',amount:x.amount,unit:x.unit,quantity:x.quantity})),()=>({amount:output.amount,unit:output.unit}))[0] : null;
  return {items,balance};
}
