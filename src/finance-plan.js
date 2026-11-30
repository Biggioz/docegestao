import { fail, integer, text } from './security.js';
import { ratio } from './domain.js';
import { today } from './operations.js';

const optional = (v, label, max = 100000000) =>
  v == null || v === '' ? null : integer(v, label, 0, max);
const choice = (value, options, label) => {
  if (!options.includes(value)) fail(`Confira ${label}.`);
  return value;
};
export function financeMonth(value = today().slice(0, 7)) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value < '2000-01' || value > '2100-12')
    fail('Escolha um mês entre 2000 e 2100.');
  const end = new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5)), 0))
    .toISOString()
    .slice(0, 10);
  return { month: value, from: value + '-01', to: end };
}

// Classification uses reviewed everyday facts, never text matching or inferred tax rules.
export function classifyCost(facts) {
  let classification, reason;
  if (facts.scope === 'personal' || facts.kind === 'owner') {
    classification = 'personal';
    reason = 'Uso pessoal ou retirada: separado do custo dos doces.';
  } else if (facts.kind === 'equipment') {
    classification = 'investment';
    reason = 'Equipamento: investimento, sem depreciação automática.';
  } else if (facts.kind === 'supplies') {
    classification = 'inventory';
    reason = 'Compra de ingrediente/embalagem: custo nasce no consumo da receita.';
  } else if (['energy', 'water'].includes(facts.kind) || facts.behavior === 'partly') {
    classification = 'mixed';
    reason = 'Conta com parcela fixa e consumo: as partes precisam ser informadas.';
  } else if (facts.behavior === 'yes') {
    classification = 'variable';
    reason = 'Você informou que o gasto acompanha a produção ou as vendas.';
  } else if (facts.behavior === 'no') {
    classification = 'fixed';
    reason = 'Você informou que o gasto independe da quantidade produzida.';
  } else {
    classification = 'unknown';
    reason = 'Ainda falta saber como o gasto muda com a produção.';
  }
  return { classification, reason, ruleVersion: 1 };
}

function costData(r, b) {
  const facts = {
    kind: choice(
      b.kind,
      [
        'rent',
        'subscription',
        'energy',
        'water',
        'employee',
        'service',
        'supplies',
        'equipment',
        'owner',
        'other',
      ],
      'o que é este gasto',
    ),
    frequency: choice(b.frequency, ['monthly', 'once'], 'a frequência'),
    behavior: choice(b.behavior, ['yes', 'no', 'partly', 'unknown'], 'como o valor muda'),
    scope: choice(b.scope, ['business', 'shared', 'personal'], 'o uso do gasto'),
    includedInRecipe: choice(
      b.includedInRecipe,
      ['yes', 'no', 'unknown'],
      'se já consta na receita',
    ),
  };
  const amount = optional(b.amount, 'o valor do gasto');
  const businessShareBps =
    facts.scope === 'business'
      ? 10000
      : facts.scope === 'personal'
        ? 0
        : optional(b.businessShareBps, 'a parcela usada pelo negócio', 10000);
  const fixedPart = optional(b.fixedPart, 'a parte fixa da conta');
  if (fixedPart != null && (amount == null || fixedPart > amount))
    fail('A parte fixa precisa caber no valor total conhecido.');
  const productId = b.productId ? r.get('product', b.productId).id : '';
  return {
    name: text(b.name, 'o nome do gasto', 120),
    facts,
    amount,
    businessShareBps,
    fixedPart,
    productId,
    ...classifyCost(facts),
    source: {
      kind: 'manual-reviewed',
      evidence: text(b.evidence || '', 'a origem do valor', 300, false),
    },
  };
}

export function saveCost(r, b, id = null) {
  const old = id ? r.get('financial-cost', id) : null;
  if (old && old.status !== 'active') fail('Restaure ou reative o custo antes de editar.', 409);
  const data = costData(r, b);
  const next = old
    ? r.update('financial-cost', id, b.version, { ...old, ...data })
    : r.create('financial-cost', { ...data, status: 'active' });
  r.create('financial-cost-revision', {
    costId: next.id,
    costVersion: next.version,
    snapshot: next,
  });
  return next;
}

export function transitionCost(r, id, b) {
  const old = r.get('financial-cost', id);
  const status = choice(b.status, ['active', 'archived', 'trashed'], 'o destino do custo');
  if (old.status === status) fail('O custo já está nesse estado.', 409);
  const linked = r.list('expense').some((e) => e.costId === id);
  if (status === 'trashed' && linked)
    fail('Este custo tem pagamentos vinculados. Arquive para preservar o histórico.', 409);
  const next = r.update('financial-cost', id, b.version, { ...old, status });
  r.create('financial-cost-revision', {
    costId: next.id,
    costVersion: next.version,
    snapshot: next,
  });
  return next;
}

export function saveGoals(r, b) {
  const { month } = financeMonth(b.month);
  const old = r.list('financial-goal').find((g) => g.month === month);
  if ((old?.version ?? 0) !== b.version) fail('As metas mudaram. Atualize e revise.', 409);
  const data = {
    month,
    revenue: optional(b.revenue, 'a meta de faturamento'),
    profit: optional(b.profit, 'a meta de lucro após remunerar seu trabalho'),
  };
  const next = old
    ? r.update('financial-goal', old.id, b.version, data)
    : r.create('financial-goal', data);
  r.create('financial-goal-revision', { goalId: next.id, snapshot: next });
  return next;
}

export function costAmounts(c) {
  const excluded = ['investment', 'inventory', 'personal'].includes(c.classification);
  const missing = [];
  if (excluded || c.facts.includedInRecipe === 'yes')
    return { fixed: 0, variable: 0, excluded: true, missing };
  if (c.amount == null) missing.push('valor');
  if (c.businessShareBps == null) missing.push('parcela do negócio');
  if (c.classification === 'unknown') missing.push('comportamento do gasto');
  if (c.classification === 'mixed' && c.fixedPart == null) missing.push('parte fixa da conta');
  if (c.facts.includedInRecipe === 'unknown') missing.push('conferência com a receita');
  if (c.facts.frequency !== 'monthly') missing.push('período de atribuição do gasto avulso');
  if (missing.length) return { fixed: null, variable: null, excluded: false, missing };
  const business = ratio(c.amount, c.businessShareBps, 10000);
  const fixed =
    c.classification === 'mixed'
      ? ratio(c.fixedPart, c.businessShareBps, 10000)
      : c.classification === 'fixed'
        ? business
        : 0;
  // Allocate once, then obtain the residual: the two parts conserve every cent.
  return { fixed, variable: business - fixed, excluded: false, missing };
}

export function productPlan(r, productId) {
  r.get('product', productId);
  const costs = r
    .list('financial-cost')
    .filter((c) => c.status === 'active' && (!c.productId || c.productId === productId));
  const missing = [];
  let fixed = 0,
    variable = 0;
  for (const c of costs) {
    const amounts = costAmounts(c);
    if (amounts.excluded) continue;
    if (!c.productId) missing.push(`${c.name}: atribuir a um produto, sem repetir o valor`);
    missing.push(...amounts.missing.map((m) => `${c.name}: ${m}`));
    if (c.productId && amounts.fixed != null) {
      fixed += amounts.fixed;
      variable += amounts.variable;
    }
  }
  if (!costs.some((c) => c.productId === productId && !costAmounts(c).excluded))
    missing.push(
      'cadastro/conferência de custos mensais deste produto (zero precisa ser confirmado)',
    );
  integer(fixed, 'a soma dos fixos', 0, Number.MAX_SAFE_INTEGER);
  integer(variable, 'a soma dos variáveis', 0, Number.MAX_SAFE_INTEGER);
  return {
    fixed,
    variable,
    missing,
    costs: costs.map((c) => ({ id: c.id, version: c.version, name: c.name, ...costAmounts(c) })),
  };
}
