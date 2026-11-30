import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositionCost, sharedDemand } from '../src/recipe-composition.js';
const base = { id: 'base', version: 1, outputUnit: 'g', outputAmount: 1200000, ownCost: 3600, state: 'MEDIDO' };
const use = (amount) => ({ recipeId: 'base', amount, unit: 'g' });
test('REC-MULTI: 36 reais por 1200g atribui 1,80 e 2,40 sem mutação', () => {
  const before = structuredClone(base);
  assert.equal(compositionCost([use(60000)], () => base).total, 180);
  assert.equal(compositionCost([use(80000)], () => base).total, 240);
  assert.deepEqual(base, before);
});
test('REC-MULTI: consumo compartilhado deixa 200g e não soma capacidades exclusivas', () => {
  const [result] = sharedDemand([{ ...use(60000), quantity: 10 }, { ...use(80000), quantity: 5 }], () => ({ amount: 1200000, unit: 'g' }));
  assert.equal(result.required, 1000000);
  assert.equal(result.remaining, 200000);
  assert.equal(result.shortage, 0);
});
test('REC-MULTI: frações são somadas antes do arredondamento', () => {
  const rec = { ...base, ownCost: 1, outputAmount: 3000 };
  assert.equal(compositionCost([use(1000), use(1000), use(1000)], () => rec).total, 1);
});
test('REC-MULTI: ausência de custo ou rendimento fica parcial; unidade incompatível bloqueada', () => {
  assert.equal(compositionCost([use(60000)], () => ({ ...base, ownCost: null })).total, null);
  assert.equal(compositionCost([use(60000)], () => ({ ...base, outputAmount: null })).state, 'INCOMPLETO');
  assert.throws(() => compositionCost([{ ...use(1), unit: 'ml' }], () => base), /incompatíveis/);
});
test('REC-MULTI: componentes recursivos preservam custos próprios e rejeitam ciclos', () => {
  const child = { ...base, id: 'child', ownCost: 1200 };
  const parent = { ...base, components: [{ recipeId: 'child', amount: 600000, unit: 'g' }] };
  assert.equal(compositionCost([use(1200000)], id => id === 'base' ? parent : child).total, 4200);
  assert.throws(() => compositionCost([use(60000)], () => ({ ...base, components: [use(1)] })), /ciclo/);
  assert.throws(() => compositionCost([use(1)], () => null), /não encontrada/);
});
