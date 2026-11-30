import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipmentData, equipmentCost, kitchenEnergy } from '../src/kitchen.js';
import { energyProfiles } from '../src/energy-profiles.js';
const configuration = (id, overrides = {}) => {
  const p = energyProfiles.find((p) => p.id === id);
  return equipmentData({
    name: p.label,
    device: p.device,
    kind: p.kind,
    mode: 'profile',
    profileId: id,
    unitPrice: 100,
    bottlePrice: 12000,
    bottleMassMilli: 13000,
    tariffSource: 'Conta fictícia confirmada',
    tariffDate: '2026-11-07',
    ...overrides,
  });
};
test('perfis técnicos versionados calculam nominal com fonte e nunca se tornam medição', () => {
  assert.ok(energyProfiles.length >= 8);
  for (const p of energyProfiles) {
    const e = configuration(p.id, { measured: true });
    const u = equipmentCost(e, { minutes: 60 });
    assert.equal(u.state, 'ESTIMADO');
    assert.ok(u.cost > 0);
    assert.equal(e.profile.id, p.id);
    assert.equal(e.profile.version, '2026-11-07.1');
    assert.ok(e.profile.url.startsWith('https://'));
    assert.equal(u.reliability.precision, 'estimated');
  }
  assert.equal(equipmentCost(configuration('microwave-1100'), { minutes: 60 }).cost, 110);
});
test('não saber potência, tarifa, combustível ou tempo mantém custo ausente e permite continuar', () => {
  for (const overrides of [{ unitPrice: null }, { tariffSource: '' }])
    assert.equal(equipmentCost(configuration('mixer-700', overrides), { minutes: 10 }).cost, null);
  assert.equal(
    equipmentCost(configuration('oven-lpg-63', { bottlePrice: null }), { minutes: 45 }).cost,
    null,
  );
  assert.equal(equipmentCost(configuration('mixer-700'), { minutes: null }).cost, null);
  const e = equipmentData({
    name: 'Forno desconhecido',
    device: 'oven',
    kind: 'unknown',
    mode: 'profile',
    profileId: '',
  });
  assert.equal(equipmentCost(e, { minutes: 45 }).cost, null);
  assert.throws(() => configuration('mixer-700', { device: 'oven' }));
});
test('gás encanado exige tipo, consumo e preço na mesma unidade; estimativa não copia GLP', () => {
  const e = equipmentData({
    name: 'GN medido',
    device: 'stove',
    kind: 'piped_gn',
    mode: 'manual',
    rateMilli: 200,
    unitPrice: 500,
    evidence: 'Medição fictícia GN',
    measured: true,
  });
  assert.equal(equipmentCost(e, { minutes: 30 }).cost, 50);
  assert.equal(equipmentCost(e, { minutes: 30, timeOrigin: 'estimated' }).state, 'ESTIMADO');
  assert.equal(
    equipmentCost({ ...e, kind: 'piped_lpg', unitPrice: null }, { minutes: 30 }).cost,
    null,
  );
});
test('rateio acumulado conserva cada centavo em todas as posições do ciclo', () => {
  const e = {
    kind: 'electric',
    rateMilli: 1000,
    unitPrice: 1,
    evidence: 'Hipótese',
    measured: false,
  };
  for (let parts = 2; parts <= 50; parts++) {
    let sum = 0;
    for (let position = 1; position <= parts; position++)
      sum += equipmentCost(e, { minutes: 60, sharedParts: parts, sharedPosition: position }).cost;
    assert.equal(sum, 1);
  }
  assert.throws(() => equipmentCost(e, { minutes: 60, sharedParts: 2, sharedPosition: 3 }));
});
test('sem equipamento é exclusivo; múltiplos equipamentos mantêm custo conhecido e ausência separados', () => {
  const records = new Map();
  let next = 0;
  const r = {
    create(type, data) {
      const e = { id: String(++next), version: 1, ...data };
      records.set(e.id, e);
      return e;
    },
    get(type, id) {
      return records.get(id);
    },
  };
  assert.equal(kitchenEnergy(r, { noHeating: true, equipmentUses: [] }).cost, 0);
  assert.throws(() => kitchenEnergy(r, { noHeating: true, equipmentUses: [{}] }));
  const out = kitchenEnergy(r, {
    equipmentUses: [
      { configuration: configuration('mixer-700'), minutes: 60 },
      { configuration: configuration('microwave-1100', { unitPrice: null }), minutes: 5 },
    ],
  });
  assert.equal(out.cost, null);
  assert.equal(out.knownCost, 70);
  assert.equal(out.uses.length, 2);
  assert.equal(out.state, 'INCOMPLETO');
});

test('referência histórica usa somente snapshot anterior confiável; atualizar tarifa não reescreve receita', () => {
  const old = {
    id: 'same',
    version: 1,
    name: 'Forno',
    kind: 'electric',
    rateMilli: 1000,
    unitPrice: 100,
    evidence: 'Conta anterior',
  };
  const current = { ...old, version: 2, unitPrice: 200 };
  const r = {
    get() {
      return current;
    },
  };
  const previous = {
    energy: { uses: [{ equipmentId: 'same', equipmentVersion: 1, snapshot: old }] },
  };
  const out = kitchenEnergy(
    r,
    { equipmentUses: [{ equipmentId: 'same', version: 1, useStoredSnapshot: true, minutes: 60 }] },
    previous,
  );
  assert.equal(out.cost, 100);
  assert.equal(current.unitPrice, 200);
  assert.throws(() =>
    kitchenEnergy(
      r,
      {
        equipmentUses: [{ equipmentId: 'same', version: 1, useStoredSnapshot: true, minutes: 60 }],
      },
      null,
    ),
  );
  assert.throws(() =>
    kitchenEnergy(
      r,
      { equipmentUses: [{ equipmentId: 'same', version: 1, minutes: 60 }] },
      previous,
    ),
  );
});
