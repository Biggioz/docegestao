import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { analytics, analyticsPeriod } from '../src/analytics.js';
import { localAvatarOrigin, cleanPortrait, generatePortrait } from '../src/avatar.js';
import { parseVCard, prepareContacts, normalizeContactPhone } from '../web/contacts.js';
import { unreadAlerts, alertKey, adviceFor } from '../web/assistant.js';
import { analyticsCSV } from '../web/analytics.js';
const o = {
  id: 'o1',
  status: 'delivered',
  customerId: 'c1',
  deliveredAt: '2026-11-07T01:00:00Z',
  dueAt: '2026-11-07T01:00:00Z',
  subtotal: 3001,
  discount: 301,
  freight: 200,
  total: 2900,
  paid: 1000,
  items: [
    { productId: 'a', name: 'A', quantity: 1, price: 1000 },
    { productId: 'b', name: 'B', quantity: 1, price: 2001 },
  ],
  deliveryCosts: [
    { productId: 'a', cost: 400, state: 'ESTIMADO' },
    { productId: 'b', cost: 500, state: 'INCOMPLETO' },
  ],
};
test('análises conciliam dias em Brasília, descontos acumulados, caixa separado e custos históricos', () => {
  const data = {
      order: [o, { ...o, id: 'not-delivered', status: 'accepted' }],
      customer: [{ id: 'c1', name: 'Cliente de teste' }],
      payment: [{ at: o.deliveredAt, amount: 1000 }],
      expense: [{ date: '2026-11-06', amount: 5000 }],
    },
    before = JSON.stringify(data),
    r = analytics(data, analyticsPeriod('2026-11-06', '2026-11-06'));
  assert.equal(r.summary.revenue, 2700);
  assert.equal(r.summary.cost, 900);
  assert.equal(r.summary.contribution, 1800);
  assert.equal(r.summary.incomplete, true);
  assert.equal(r.summary.units, 2);
  assert.equal(
    r.products.reduce((n, p) => n + p.revenue, 0),
    2700,
  );
  assert.equal(
    r.products.reduce((n, p) => n + p.cost, 0),
    900,
  );
  assert.deepEqual(
    r.series.map((x) => [x.revenue, x.received, x.spent]),
    [[2700, 1000, 5000]],
  );
  assert.equal(r.finance.received, 1000);
  assert.equal(r.summary.average, 2700);
  assert.equal(JSON.stringify(data), before);
});
test('comparação usa intervalo anterior do mesmo tamanho e não inventa crescimento sem base', () => {
  const period = analyticsPeriod('2026-11-05', '2026-11-06'),
    data = {
      order: [
        o,
        { ...o, id: 'p', subtotal: 1500, discount: 0, deliveredAt: '2026-11-04T20:00:00Z' },
      ],
    };
  const r = analytics(data, period);
  assert.equal(period.previousFrom, '2026-11-03');
  assert.equal(period.previousTo, '2026-11-04');
  assert.equal(r.previous.revenue, 1500);
  assert.equal(r.change, 80);
  assert.equal(r.series.length, 2);
  assert.equal(r.series[0].revenue, 0);
  assert.equal(analytics({ order: [] }, period).change, null);
  assert.throws(() => analyticsPeriod('2026-02-31', '2026-03-05'));
  assert.throws(() => analyticsPeriod('2024-01-01', '2026-01-01'));
  assert.throws(() => analyticsPeriod('2026-11-07', '2026-11-06'));
});
test('análise sem acesso financeiro não retorna recebimentos, despesas ou recebíveis', () => {
  const r = analytics(
    {
      order: [o],
      payment: [{ at: o.deliveredAt, amount: 222222 }],
      expense: [{ date: '2026-11-06', amount: 333333 }],
    },
    analyticsPeriod('2026-11-06', '2026-11-06'),
    false,
  );
  assert.equal(r.finance, null);
  assert.equal(r.series[0].received, 0);
  assert.equal(r.series[0].spent, 0);
  const csv = analyticsCSV(r);
  assert.ok(!csv.includes('Recebido'));
  assert.ok(!JSON.stringify(r).includes('222222'));
});
test('recorrência considera entregas; status considera prazo e não soma cancelamento à venda', () => {
  const r = analytics(
    {
      order: [
        o,
        { ...o, id: 'o2' },
        { ...o, id: 'c', status: 'cancelled' },
        { ...o, id: 'a', status: 'accepted', dueAt: '2026-11-10T12:00:00Z' },
      ],
    },
    analyticsPeriod('2026-11-06', '2026-11-06'),
  );
  assert.equal(r.buyers, 1);
  assert.equal(r.recurring, 1);
  assert.equal(r.summary.count, 2);
  assert.equal(r.funnel.cancelled, 1);
  assert.equal(r.funnel.accepted, 0);
});
test('vCard lê nomes escapados e linhas dobradas sem importar fotos, URLs ou e-mails', () => {
  const raw =
    'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Cliente\\, Teste\r\nTEL;TYPE=CELL:+55 (11) 99999-0000\r\nEMAIL:private@example.test\r\nPHOTO;VALUE=URI:https://unknown.test/p.jpg\r\nNOTE:ignorar\r\n continuação\r\nEND:VCARD';
  const parsed = parseVCard(raw);
  assert.deepEqual(parsed, [{ name: 'Cliente, Teste', tel: ['+55 (11) 99999-0000'] }]);
  assert.equal(prepareContacts(parsed)[0].phone, '+5511999990000');
  assert.equal(prepareContacts(parsed)[0].selected, false);
  assert.throws(
    () => parseVCard('BEGIN:VCARD\nFN;ENCODING=QUOTED-PRINTABLE:=41\nEND:VCARD'),
    /UTF-8/,
  );
  assert.throws(() => parseVCard('invalid'));
  assert.throws(() => parseVCard('x'.repeat(1000001)));
});
test('prévia marca repetidos e inválidos, inclusive contra clientes já cadastrados', () => {
  const rows = prepareContacts(
    [
      { name: ['A'], tel: ['11999990000'] },
      { name: 'B', phone: '+5511999990000' },
      { name: 'C', phone: '123' },
      { name: 'D', phone: '+5511888880000' },
    ],
    [{ phone: '+5511999990000' }],
  );
  assert.ok(rows[0].reason);
  assert.ok(rows[1].reason);
  assert.ok(rows[2].reason);
  assert.equal(rows[3].reason, '');
  assert.equal(normalizeContactPhone('+000000000000'), '');
  assert.equal(normalizeContactPhone('tel:+5511999990000;ext=22'), '');
  assert.equal(normalizeContactPhone('abc11999990000'), '');
  assert.throws(() => prepareContacts(Array(501).fill({})));
});
test('notificação não reaparece pelo mesmo fato; uma alteração relevante cria novo aviso', () => {
  const a = {
    kind: 'shortage',
    entityId: 'i1',
    priority: 1,
    fact: 'Faltam 100 g',
    why: 'Pedidos aceitos',
    impact: 'Revisar ingrediente',
  };
  assert.equal(unreadAlerts([a], [alertKey(a)]).length, 0);
  assert.equal(unreadAlerts([{ ...a, fact: 'Faltam 200 g' }], [alertKey(a)]).length, 1);
  assert.notEqual(
    adviceFor(a, { tone: 'direct' }).intro,
    adviceFor(a, { tone: 'encouraging' }).intro,
  );
  assert.equal(adviceFor({ ...a, priority: 0 }).urgent, true);
});
test('serviço de ilustrações aceita somente loopback fixo e não segue redirecionamentos', () => {
  for (const url of [
    'https://external.test',
    'http://localhost:7860',
    'http://127.0.0.1:7860/x',
    'http://user:pass@127.0.0.1:7860',
    'http://127.0.0.1:7860?url=external',
  ])
    assert.throws(() => localAvatarOrigin(url));
  assert.equal(localAvatarOrigin('http://127.0.0.1:7860'), 'http://127.0.0.1:7860');
  assert.equal(localAvatarOrigin(''), '');
});
test('foto de personagem é normalizada sem metadados e formato executável é recusado', async () => {
  const raw = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#a36f58' } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Artist: 'Dado pessoal de teste' } } })
      .toBuffer(),
    clean = await cleanPortrait(raw.toString('base64')),
    meta = await sharp(clean).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.exif, undefined);
  await assert.rejects(() =>
    cleanPortrait(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')),
  );
});
test('geração local envia só imagem limpa e instrução fixa; falhas preservam alternativa de upload', async () => {
  const input = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'pink' } })
    .webp()
    .toBuffer();
  let calls = 0;
  const output = await generatePortrait(input, 'http://127.0.0.1:7860', async (url, opts) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:7860/sdapi/v1/img2img');
    assert.equal(opts.redirect, 'error');
    const body = JSON.parse(opts.body);
    assert.equal(body.batch_size, 1);
    assert.equal(body.save_images, false);
    assert.equal(body.init_images.length, 1);
    assert.equal(body.do_not_save_samples, true);
    assert.ok(!opts.body.includes('customer'));
    return new Response(JSON.stringify({ images: [input.toString('base64')] }));
  });
  assert.equal(calls, 1);
  assert.equal((await sharp(output).metadata()).format, 'webp');
  await assert.rejects(
    () =>
      generatePortrait(input, '', () => {
        throw Error('must not call');
      }),
    /configurada/,
  );
  await assert.rejects(
    () => generatePortrait(input, 'http://127.0.0.1:7860', async () => new Response('{}')),
    /imagem/,
  );
});
