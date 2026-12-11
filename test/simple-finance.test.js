import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  simpleSimulation,
  financeSettings,
  saveFinanceSettings,
  recipeWork,
  applySimplePrice,
} from '../src/simple-finance.js';
const fixture = (patch = {}) => {
  const data = {
    product: [{ id: 'p', version: 1, name: 'Brownie', price: 650, desiredMarginBps: 3000 }],
    recipe: [
      {
        id: 'r',
        version: 1,
        productId: 'p',
        number: 1,
        yield: 20,
        lines: [],
        energy: { cost: 0, state: 'MEDIDO' },
        extra: 10000,
        extraComplete: true,
        work: { activeMinutes: 0, passiveMinutes: 40, includedLabor: 0, costsReviewed: true },
      },
    ],
    'finance-settings': [
      {
        id: 'settings',
        version: 1,
        mode: 'direct',
        hourlyTarget: 0,
        feesBps: 0,
        defaultMarginBps: null,
      },
    ],
    ...patch,
  };
  let counter = 0;
  return {
    data,
    list: (t) => data[t] || [],
    get(t, id) {
      const x = (data[t] || []).find((x) => x.id === id);
      if (!x) throw Object.assign(Error('Não encontrado'), { status: 404 });
      return structuredClone(x);
    },
    create(t, d) {
      const x = { id: 'new' + ++counter, version: 1, ...structuredClone(d) };
      (data[t] ||= []).unshift(x);
      return structuredClone(x);
    },
    update(t, id, v, d) {
      const i = data[t].findIndex((x) => x.id === id);
      assert.equal(data[t][i].version, v);
      data[t][i] = { ...structuredClone(d), id, version: v + 1 };
      return structuredClone(data[t][i]);
    },
  };
};
test('R$5 variável e 30% sobre venda sugerem R$7,15, sem markup e sem atribuir aluguel', () => {
  const r = fixture();
  const before = JSON.stringify(r.data);
  const s = simpleSimulation(r, { productId: 'p', intent: 'margin' });
  assert.equal(s.recommendation.price, 715);
  assert.equal(s.selected.unitEconomicProfit, 215);
  assert.equal(s.selected.monthly.economicProfit, 21500);
  assert.equal(s.mode, 'contribution');
  assert.match(s.scope, /cobrir as contas/);
  assert.equal(JSON.stringify(r.data), before);
});
test('referência mensal usa fração original; espera não entra em trabalho ativo', () => {
  const r = fixture();
  saveFinanceSettings(r, {
    version: 1,
    mode: 'monthly',
    monthlyPay: 100000,
    productiveMinutes: 3000,
    feesBps: 0,
    defaultMarginBps: 3000,
  });
  recipeWork(r, 'p', {
    recipeId: 'r',
    version: 1,
    activeMinutes: 90,
    passiveMinutes: 40,
    includedLabor: 0,
    costsReviewed: true,
  });
  const s = simpleSimulation(r, { productId: 'p' });
  assert.equal(s.inputs.hourlyTarget, 2000);
  assert.equal(s.laborTarget, 3000);
  assert.equal(s.variableUnitCost, 650);
  assert.equal(r.data.recipe.find((x) => x.id === 'r').work.activeMinutes, 0);
});
test('dados ausentes continuam parciais, sem preço completo nem zero inferido', () => {
  const r = fixture({ 'finance-settings': [] });
  const s = simpleSimulation(r, { productId: 'p' });
  assert.equal(financeSettings(r).hourlyTarget, null);
  assert.equal(s.recommendation, null);
  assert.ok(s.missing.includes('remuneração por hora'));
  assert.ok(s.missing.includes('taxas e tributos'));
});
test('redução é hipotética e conserva trabalho; preço altera margem calculada sem mudar catálogo', () => {
  const r = fixture();
  const before = JSON.stringify(r.data);
  const s = simpleSimulation(r, { productId: 'p', intent: 'cost', costReductionBps: 1000 });
  assert.equal(s.variableUnitCost, 450);
  assert.equal(s.recommendation.price, 643);
  assert.equal(
    simpleSimulation(r, { productId: 'p', intent: 'price', price: 1000 }).selected.marginBps,
    5000,
  );
  assert.equal(JSON.stringify(r.data), before);
  assert.throws(
    () => applySimplePrice(r, { productId: 'p', intent: 'cost', confirm: true }),
    /hipotética/,
  );
});
test('atualização de preço exige confirmação e fontes vigentes; não reescreve receita nem custo', () => {
  const r = fixture();
  const s = simpleSimulation(r, { productId: 'p' }),
    input = {
      productId: 'p',
      intent: 'margin',
      productVersion: 1,
      recipeId: s.recipeId,
      recipeVersion: s.recipeVersion,
      settingsVersion: s.settingsVersion,
    };
  assert.throws(() => applySimplePrice(r, input), /confirme/);
  assert.throws(
    () => applySimplePrice(r, { ...input, confirm: true, settingsVersion: 0 }),
    /fontes mudaram/,
  );
  const recipes = JSON.stringify(r.data.recipe);
  assert.equal(applySimplePrice(r, { ...input, confirm: true }).price, 715);
  assert.equal(JSON.stringify(r.data.recipe), recipes);
  assert.equal(r.list('price-decision').length, 1);
});

test('redução não reduz o trabalho que já estava nos extras; configuração protege limites', () => {
  const r = fixture();
  r.data.recipe[0].work = {
    activeMinutes: 60,
    passiveMinutes: 90,
    includedLabor: 2000,
    costsReviewed: true,
  };
  r.data['finance-settings'][0].hourlyTarget = 2000;
  const s = simpleSimulation(r, { productId: 'p', intent: 'cost', costReductionBps: 1000 });
  assert.equal(s.laborTarget, 2000);
  assert.equal(s.addedLabor, 0);
  assert.equal(s.inputs.batchCost, 9200); // 8000 materials * 90% + 2000 existing work.
  assert.throws(
    () => saveFinanceSettings(r, { version: 1, mode: 'monthly', productiveMinutes: 0 }),
    /maiores que zero/,
  );
  assert.throws(
    () =>
      saveFinanceSettings(r, { version: 1, mode: 'direct', feesBps: 7000, defaultMarginBps: 3000 }),
    /menores que 100/,
  );
  assert.throws(() => simpleSimulation(r, { productId: 'p', simulatedUnits: 0 }), /maior que zero/);
});

test('PREC-INT-001: multiplicador usa a receita original, não arredonda a unidade antes de calcular', () => {
  const r = fixture();
  r.data.recipe[0].extra = 10001;
  const before = JSON.stringify(r.data);
  const s = simpleSimulation(r, { productId: 'p', intent: 'multiple', multiplierBps: 20000 });
  assert.equal(s.selected.price, 1001);
  assert.equal(s.intent, 'multiple');
  assert.equal(s.recommendation, null);
  assert.equal(JSON.stringify(r.data), before);
  const input = { productId: 'p', intent: 'multiple', multiplierBps: 20000,
    confirm: true, expectedPrice: 1001, productVersion: s.productVersion,
    recipeId: s.recipeId, recipeVersion: s.recipeVersion, settingsVersion: s.settingsVersion };
  assert.throws(() => applySimplePrice(r, {...input, expectedPrice: 1000}), /preço calculado mudou/);
  assert.equal(r.data.product[0].price, 650);
  assert.equal(applySimplePrice(r, input).price, 1001);
  assert.equal(r.list('price-decision')[0].intent, 'multiple');
  assert.equal(r.list('price-decision')[0].multiplierBps, 20000);
});
test('PREC-INT-001: multiplicador ausente ou custos ausentes não autorizam preço', () => {
  const r = fixture();
  const blank = simpleSimulation(r, {productId:'p',intent:'multiple'});
  assert.equal(blank.selected, null);
  assert.ok(blank.missing.includes('multiplicador do custo'));
  assert.throws(() => simpleSimulation(r, {productId:'p',intent:'multiple',multiplierBps:0}));
  const incomplete = simpleSimulation(fixture({'finance-settings':[]}), {productId:'p',intent:'multiple',multiplierBps:20000});
  assert.ok(incomplete.missing.length);
  assert.equal(incomplete.recommendation, null);
});
test('PREC-INT-001: preço com perda no mês continua simulável e não entra no catálogo', () => {
  const r = fixture();
  r.data.recipe[0].extra = 100;
  r.data['finance-settings'][0].feesBps = 1;
  for (const method of [{ intent: 'price', price: 5 }, { intent: 'multiple', multiplierBps: 10000 }]) {
    const input = { productId: 'p', simulatedUnits: 10000, ...method };
    const s = simpleSimulation(r, input);
    assert.equal(s.selected.economicProfit, 0);
    assert.equal(s.selected.monthly.economicProfit, -5);
    assert.equal(s.canApplyPrice, false);
    const before = JSON.stringify(r.data);
    assert.throws(() => applySimplePrice(r, {
      ...input, confirm: true, expectedPrice: 5, productVersion: s.productVersion,
      recipeId: s.recipeId, recipeVersion: s.recipeVersion, settingsVersion: s.settingsVersion,
    }), /preço seguro/);
    assert.equal(JSON.stringify(r.data), before);
  }
  const viable = simpleSimulation(r, { productId: 'p', intent: 'price', price: 6, simulatedUnits: 10000 });
  assert.equal(viable.canApplyPrice, true);
});
