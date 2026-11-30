import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decimalString,
  scaledInteger,
  formatNumber,
  numericSpec,
  numericError,
  inputValue,
  numberValue,
  formValues,
} from '../web/number-inputs.js';
import { pricingInput } from '../web/finance.js';

test('digitar 5 significa R$5,00; moeda brasileira conserva centavos e milhares', () => {
  const s = numericSpec('Preço (R$)', 'price', '0.01');
  assert.equal(formatNumber('5', s), 'R$ 5,00');
  assert.equal(formatNumber(1234.56, s), 'R$ 1.234,56');
  assert.equal(scaledInteger('R$ 1.234,56', 100), 123456);
  assert.equal(scaledInteger('R$ 0,29', 100), 29);
  assert.equal(scaledInteger('0.29', 100), 29);
  assert.equal(formatNumber('R$ 0,00', s), 'R$ 0,00');
});
test('unidades são decorativas, sem converter gramas em quilogramas ou espera em trabalho', () => {
  for (const [label, name, step, hint, source, expected, scaled] of [
    ['Tempo ativo (min)', 'activeMinutes', '1', '', 90, '90 min', 90],
    ['Forno (min)', 'passiveMinutes', '1', '', 40, '40 min', 40],
    ['Peso (kg)', 'bottleMass', '0.001', '', 1.25, '1,25 kg', 1250],
    ['Quantidade', 'amount', '0.001', 'g', 250, '250 g', 250000],
    ['Quantidade', 'amount', '0.001', 'ml', 880.5, '880,5 ml', 880500],
    ['Rendimento', 'yield', '1', '', 1000, '1.000 un.', 1000],
    ['Horas produtivas', 'productiveHours', '0.01', '', 50.5, '50,5 h', 50500],
    ['Taxas (%)', 'feesPercent', '0.01', '', 2.99, '2,99 %', 2990],
  ]) {
    const spec = numericSpec(label, name, step, hint);
    assert.equal(formatNumber(source, spec), expected);
    assert.equal(scaledInteger(expected, step === '1' ? 1 : 1000), scaled);
  }
});
test('em branco não é zero; rascunho salva decimal canônico ou texto incompleto sem inventar valor', () => {
  assert.equal(decimalString(''), null);
  assert.equal(scaledInteger('  ', 100), null);
  assert.equal(inputValue({ value: '', dataset: { numberUnit: 'BRL' } }), '');
  assert.equal(inputValue({ value: 'R$ 0,00', dataset: { numberUnit: 'BRL' } }), '0.00');
  assert.equal(inputValue({ value: 'R$ 1.234,56', dataset: { numberUnit: 'BRL' } }), '1234.56');
  assert.equal(inputValue({ value: '-', dataset: { numberUnit: 'BRL' } }), '-');
  assert.ok(Number.isNaN(numberValue('')));
});
test('separadores ambíguos ou texto inválido não viram preço zero nem mudam magnitude', () => {
  for (const value of ['5abc', 'R$ 5.00', '1.23,45', '1,2,3', '1e3', 'Infinity', '5 unx', '<5>'])
    assert.throws(() => scaledInteger(value, 100));
  assert.throws(() => scaledInteger('9007199254740992', 100), /limite/);
  assert.equal(decimalString('1.234'), '1.234'); // Canonical legacy draft, no decoration.
  assert.equal(decimalString('1.234 g'), '1234'); // Formatted Brazilian thousands.
  assert.throws(() => formatNumber('1 kg', numericSpec('(g)', 'amount', '0.001')), /unidade/);
  assert.throws(() => formatNumber('5 g', numericSpec('(R$)', 'price', '0.01')), /unidade/);
});
test('formatar nunca descarta precisão silenciosamente; mínimos, máximos e passo continuam valendo', () => {
  const money = numericSpec('Preço (R$)', 'price', '0.01');
  assert.equal(formatNumber('1.235', money), 'R$ 1,235');
  assert.match(numericError('R$ 1,235', money, { min: '0.01', step: '0.01' }), /casas decimais/);
  assert.match(numericError('R$ -1,00', money, { min: '0.01', step: '0.01' }), /mínimo/);
  assert.match(numericError('R$ 10,01', money, { max: '10', step: '0.01' }), /máximo/);
  assert.equal(numericError('R$ 0,29', money, { min: '0.01', step: '0.01' }), '');
  assert.match(
    numericError('1,5 min', numericSpec('(min)', 'minutes', '1'), { step: '1' }),
    /inteiro/,
  );
  const weight = numericSpec('(g)', 'amount', '0.001');
  assert.equal(formatNumber('250, g', weight, true), '250, g');
  assert.equal(formatNumber('250,0 g', weight, true), '250,0 g');
  assert.equal(formatNumber('250,005 g', weight, true), '250,005 g');
});
test('cálculo financeiro recebe exatamente os mesmos valores a partir da apresentação brasileira', () => {
  const b = {
    price: 'R$ 7,15',
    batchCost: 'R$ 100,00',
    yield: '20 un.',
    marginPercent: '30 %',
    workMinutes: '90 min',
    hourlyTarget: 'R$ 20,00',
    monthlyPay: '',
    productiveHours: '50 h',
    monthlyFixed: 'R$ 0,00',
    monthlyUnits: '100 un.',
    feesPercent: '0 %',
    includedLabor: 'R$ 0,00',
    costsReviewed: 'on',
  };
  const before = JSON.stringify(b),
    out = pricingInput(b);
  assert.equal(out.price, 715);
  assert.equal(out.batchCost, 10000);
  assert.equal(out.yield, 20);
  assert.equal(out.marginBps, 3000);
  assert.equal(out.workMinutes, 90);
  assert.equal(out.productiveMinutes, 3000);
  assert.equal(out.hourlyTarget, 2000);
  assert.equal(out.monthlyPay, null);
  assert.equal(JSON.stringify(b), before);
});
test('dez mil valores monetários preservam centavos após formatar e ler novamente', () => {
  const spec = numericSpec('(R$)', 'price', '0.01');
  for (let cents = 0; cents < 10000; cents++)
    assert.equal(scaledInteger(formatNumber(cents / 100, spec), 100), cents);
});
test('formulário com gramas e mililitros usa a unidade de cada linha e normaliza o envio', () => {
  const Original = globalThis.FormData;
  const input = (name, value, label, unit, step) => ({
    name,
    value,
    dataset: { numberUnit: unit },
    matches: () => false,
    closest: (q) => (q === 'label' ? { textContent: label } : null),
    getAttribute: (k) => ({ step, min: '0', max: '100000' })[k] ?? null,
  });
  const form = {
    elements: [
      input('amount', '250 g', 'Peso (g)', 'g', '0.001'),
      input('amount', '120,5 ml', 'Volume (ml)', 'ml', '0.001'),
      input('total', 'R$ 36,00', 'Total (R$)', 'BRL', '0.01'),
    ],
  };
  globalThis.FormData = class {
    constructor(f) {
      this.f = f;
    }
    *[Symbol.iterator]() {
      for (const el of this.f.elements) yield [el.name, el.value];
    }
  };
  try {
    const data = formValues(form);
    assert.equal(data.amount, '120.5');
    assert.equal(data.total, '36.00');
    assert.equal(form.elements[0].value, '250 g');
    form.elements[0].value = '1 kg';
    assert.throws(() => formValues(form), /válido/);
  } finally {
    globalThis.FormData = Original;
  }
});
