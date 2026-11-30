import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntimePayload } from '../web/runtime.js';

const data = Object.fromEntries(
  ['product', 'order', 'customer', 'recipe', 'purchase', 'ingredient'].map((t) => [t, []]),
);
const me = { role: 'owner', runtime: { api: 1, finance: 1, planning: 1, financeVisual: 1 } };
const insights = {
  alerts: [],
  finance: { missing: [], payables: [], dashboard: { period: { month: '2026-11' } } },
};
test('servidor antigo é identificado antes de renderizar finanças após o login', () => {
  assert.throws(
    () => validateRuntimePayload({ role: 'owner' }, data, { alerts: [], finance: { cash: 0 } }),
    /Reinicie o DoceGestão/,
  );
  assert.throws(
    () => validateRuntimePayload(me, data, { alerts: [], finance: { cash: 0 } }),
    /Reinicie o DoceGestão/,
  );
});
test('resposta atual permite acesso e perfis sem finanças não precisam desses dados', () => {
  assert.doesNotThrow(() => validateRuntimePayload(me, data, insights));
  assert.doesNotThrow(() =>
    validateRuntimePayload({ ...me, role: 'operator' }, data, { alerts: [] }),
  );
});
test('resposta incompleta não vira coleção vazia nem causa erro de map', () => {
  assert.throws(
    () => validateRuntimePayload(me, { ...data, product: undefined }, insights),
    /carregar os registros/,
  );
});

test('tela financeira nova exige contrato que inclui os dados da composição visual', () => {
  assert.throws(
    () =>
      validateRuntimePayload(
        { ...me, runtime: { ...me.runtime, financeVisual: undefined } },
        data,
        insights,
      ),
    /Reinicie o DoceGestão/,
  );
});
