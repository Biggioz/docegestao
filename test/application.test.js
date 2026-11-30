import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword, digest } from '../src/security.js';
import { ratio } from '../src/domain.js';
import { parseInvoice, today } from '../src/operations.js';
import { publicTip } from '../src/integrations.js';

const parent = path.resolve(os.tmpdir()),
  dir = fs.mkdtempSync(path.join(parent, 'docegestao-test-'));
let system, server, base, a, b, viewer, fixture;
const key = () => randomUUID();
const later = (days = 20) =>
  new Date(Date.parse(today() + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
function client() {
  return {
    cookie: '',
    csrf: '',
    async req(url, body, method = 'POST', idempotencyKey = key(), extra = {}) {
      const opts = {
        method: body === undefined ? 'GET' : method,
        headers: { Origin: base, Cookie: this.cookie, ...extra },
      };
      if (body !== undefined) {
        Object.assign(
          opts.headers,
          {
            'Content-Type': 'application/json',
            'X-CSRF-Token': this.csrf,
            'Idempotency-Key': idempotencyKey,
          },
          extra,
        );
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(base + '/api' + url, opts);
      const cookie = res.headers.get('set-cookie');
      if (cookie) this.cookie = cookie.split(';')[0];
      const content = res.headers.get('content-type') || '';
      const data = content.includes('application/json') ? await res.json() : await res.text();
      if (data.csrf) this.csrf = data.csrf;
      return { status: res.status, data, headers: res.headers };
    },
    async ok(url, body, method = 'POST', k = key()) {
      const r = await this.req(url, body, method, k);
      assert.ok(r.status < 300, JSON.stringify(r));
      return r.data;
    },
  };
}
before(async () => {
  system = await createApp({ dataDir: dir });
  server = system.app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  system.config.origin = base;
  a = client();
  b = client();
  viewer = client();
  await a.ok('/auth/register', {
    name: 'Ana',
    company: 'Doces A',
    email: 'ana@example.test',
    password: 'Correct-Password-123!',
  });
  await b.ok('/auth/register', {
    name: 'Bia',
    company: 'Doces B',
    email: 'bia@example.test',
    password: 'Correct-Password-456!',
  });
  await viewer.ok('/auth/register', {
    name: 'Leitor',
    company: 'Outra empresa',
    email: 'leitor@example.test',
    password: 'Correct-Password-789!',
  });
  const c = await a.ok('/customers', { name: 'Maria', phone: '11999999999' });
  const p = await a.ok('/products', { name: 'Brownie', price: 2000, shelfDays: 3, minMargin: 20 });
  const i = await a.ok('/ingredients', {
    name: 'Chocolate 70% marca X',
    unit: 'g',
    minimum: 100000,
  });
  const purchase = await a.ok('/purchases', {
    documentKey: 'NF-001',
    supplier: 'Loja X',
    date: later(-1),
    lines: [
      {
        description: 'Chocolate 70%',
        category: 'ingredient',
        ingredientId: i.id,
        amount: 1000000,
        total: 3600,
      },
    ],
  });
  fixture = { c, p, i, purchase };
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  system.db.close();
  const resolved = path.resolve(dir);
  if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('docegestao-test-'))
    throw new Error('Unsafe test cleanup target');
  fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
});

test('Argon2id protege senhas com sal e verificação correta', async () => {
  const x = await hashPassword('A-strong-password-123'),
    y = await hashPassword('A-strong-password-123');
  assert.match(x, /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
  assert.notEqual(x, y);
  assert.equal(await verifyPassword('A-strong-password-123', x), true);
  assert.equal(await verifyPassword('wrong', x), false);
});
test('sessão HttpOnly/SameSite, CSP e bloqueio CSRF/origem', async () => {
  const me = await a.req('/me');
  assert.equal(me.status, 200);
  assert.match(me.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(me.headers.get('referrer-policy'), 'no-referrer');
  const c = client(),
    r = await c.req('/auth/login', {
      email: 'ana@example.test',
      password: 'Correct-Password-123!',
    });
  assert.match(r.headers.get('set-cookie'), /HttpOnly/);
  assert.match(r.headers.get('set-cookie'), /SameSite=Strict/);
  assert.equal(
    (await a.req('/customers', { name: 'X' }, 'POST', key(), { 'X-CSRF-Token': 'wrong' })).status,
    403,
  );
  assert.equal(
    (await a.req('/customers', { name: 'X' }, 'POST', key(), { Origin: 'https://evil.test' }))
      .status,
    403,
  );
});
test('isolamento multiempresa impede leitura, relacionamento e alteração cruzados', async () => {
  const { c, p } = fixture;
  assert.equal((await b.req('/records/customer/' + c.id)).status, 404);
  assert.equal(
    (await b.req('/customers/' + c.id, { name: 'Hack', version: 1 }, 'PUT')).status,
    404,
  );
  assert.equal(
    (
      await b.req('/orders', {
        customerId: c.id,
        items: [{ productId: p.id, quantity: 1 }],
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      })
    ).status,
    404,
  );
  const data = await b.ok('/data');
  assert.equal(data.customer.length, 0);
  assert.equal(data.order.length, 0);
});
test('telefone normaliza e duplicidade exige revisão', async () => {
  assert.equal(fixture.c.phone, '+5511999999999');
  assert.equal(
    (await a.req('/customers', { name: 'Duplicado', phone: '+55 (11) 99999-9999' })).status,
    409,
  );
});
test('idempotência e concorrência não duplicam pedido nem sobrescrevem versão', async () => {
  const body = {
      customerId: fixture.c.id,
      items: [{ productId: fixture.p.id, quantity: 2 }],
      discount: 100,
      freight: 300,
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      mode: 'pickup',
    },
    k = key();
  const one = await a.ok('/orders', body, 'POST', k),
    two = await a.ok('/orders', body, 'POST', k);
  assert.equal(one.id, two.id);
  assert.equal(one.total, 4200);
  assert.equal(
    (await a.req('/orders', { ...body, dueAt: '2026-02-31T10:00:00-03:00' })).status,
    400,
  );
  assert.equal((await a.req('/orders', { ...body, discount: 0 }, 'POST', k)).status, 409);
  const changed = await a.ok(
    '/orders/' + one.id,
    { ...body, version: one.version, discount: 0 },
    'PUT',
  );
  assert.equal(changed.version, 2);
  assert.equal((await a.req('/orders/' + one.id, { ...body, version: 1 }, 'PUT')).status, 409);
  fixture.order = changed;
});
test('resumo privado confirma versão uma única vez sem alterar estoque/dinheiro/entrega', async () => {
  const o = fixture.order,
    l = await a.ok(`/orders/${o.id}/link`, { version: o.version }),
    token = new URL(l.url).hash.slice(1);
  const pub = client(),
    view = await pub.ok('/public/view', { token });
  assert.equal(view.total, o.total);
  assert.equal(view.customer, 'Maria');
  const before = await a.ok('/data');
  const first = await pub.ok('/public/confirm', { token, accept: true }),
    again = await pub.ok('/public/confirm', { token, accept: true });
  assert.equal(first.confirmedAt, again.confirmedAt);
  const after = await a.ok('/data');
  assert.deepEqual(before.lot, after.lot);
  assert.deepEqual(before.payment, after.payment);
  const order = after.order.find((x) => x.id === o.id);
  assert.equal(order.status, 'open');
  assert.equal(order.paid, 0);
  assert.equal(order.version, o.version);
  assert.ok(order.summaryConfirmedAt);
  fixture.token = token;
});
test('alterar pedido invalida token antigo, adulterado, expirado ou revogado', async () => {
  let o = await a.ok('/records/order/' + fixture.order.id);
  o = await a.ok(
    '/orders/' + o.id,
    { ...o, items: o.items.map((i) => ({ productId: i.productId, quantity: 3 })) },
    'PUT',
  );
  assert.equal((await client().req('/public/view', { token: fixture.token })).status, 410);
  assert.equal((await client().req('/public/view', { token: 'x'.repeat(43) })).status, 410);
  const l = await a.ok(`/orders/${o.id}/link`, { version: o.version }),
    token = new URL(l.url).hash.slice(1);
  system.db.prepare('UPDATE links SET expires=? WHERE hash=?').run(Date.now() - 1, digest(token));
  assert.equal((await client().req('/public/view', { token })).status, 410);
  const l2 = await a.ok(`/orders/${o.id}/link`, { version: o.version });
  await a.ok(`/orders/${o.id}/revoke`, {});
  assert.equal(
    (await client().req('/public/confirm', { token: new URL(l2.url).hash.slice(1), accept: true }))
      .status,
    410,
  );
  fixture.order = o;
});
test('tokens não são gravados em texto no banco, auditoria ou cache de idempotência', async () => {
  const o = fixture.order,
    l = await a.ok(`/orders/${o.id}/link`, { version: o.version }),
    token = new URL(l.url).hash.slice(1);
  const dump = JSON.stringify({
    links: system.db.prepare('SELECT * FROM links').all(),
    idempotency: system.db.prepare('SELECT * FROM idempotency').all(),
    audit: system.db.prepare('SELECT * FROM audit').all(),
  });
  assert.equal(dump.includes(token), false);
});
test('upload valida conteúdo, remove metadados e isola imagens e escopo do link', async () => {
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } })
    .withMetadata({ orientation: 6 })
    .png()
    .toBuffer();
  const image = await a.ok('/assets', { base64: png.toString('base64') });
  const me = await a.ok('/me');
  const metadata = await sharp(
    fs.readFileSync(path.join(dir, 'assets', me.tenant.id, image.id + '.webp')),
  ).metadata();
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.format, 'webp');
  assert.equal((await b.req('/assets/' + image.id)).status, 404);
  assert.equal(
    (
      await a.req('/assets', {
        base64: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        ).toString('base64'),
      })
    ).status,
    400,
  );
  const o = fixture.order,
    l = await a.ok(`/orders/${o.id}/link`, { version: o.version });
  assert.equal(
    (await client().req('/public/image', { token: new URL(l.url).hash.slice(1), id: image.id }))
      .status,
    404,
  );
  const p = await a.ok('/products/' + fixture.p.id, { ...fixture.p, photoId: image.id }, 'PUT');
  fixture.p = p;
  const updated = await a.ok(
    '/orders/' + o.id,
    { ...o, items: o.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) },
    'PUT',
  );
  fixture.order = updated;
  const fresh = await a.ok(`/orders/${updated.id}/link`, { version: updated.version });
  const allowedImage = await client().req('/public/image', {
    token: new URL(fresh.url).hash.slice(1),
    id: image.id,
  });
  assert.equal(allowedImage.status, 200);
  assert.match(allowedImage.headers.get('content-type'), /image\/webp/);
});
test('XML local extrai itens, rejeita entidades externas e não cria estoque', async () => {
  const xml =
    '<nfeProc><NFe><infNFe Id="NFe123"><emit><xNome>Loja</xNome></emit><ide><dhEmi>2026-11-06T10:00:00-03:00</dhEmi></ide><det nItem="1"><prod><xProd>Chocolate</xProd><uCom>kg</uCom><qCom>1</qCom><vProd>36.00</vProd></prod></det></infNFe></NFe></nfeProc>';
  const parsed = await a.ok('/invoices/parse', { xml });
  assert.equal(parsed.lines[0].total, 3600);
  assert.equal(parsed.lines[0].quantity, 1);
  assert.throws(() => parseInvoice('<!DOCTYPE foo [<!ENTITY x SYSTEM "file:///secret">]><NFe/>'));
  assert.throws(() => parseInvoice('<bad>'));
  assert.equal((await a.ok('/data')).lot.length, 0);
});
test('compra duplicada e recebimento parcial são transacionais e idempotentes', async () => {
  let p = fixture.purchase;
  assert.equal((await a.req('/purchases', { ...p })).status, 409);
  const k = key(),
    body = {
      version: p.version,
      lines: [{ index: 0, amount: 400000, expires: later(), batch: 'L1' }],
    };
  const one = await a.ok(`/purchases/${p.id}/receive`, body, 'POST', k),
    two = await a.ok(`/purchases/${p.id}/receive`, body, 'POST', k);
  assert.equal(one.version, two.version);
  assert.equal(one.status, 'partial');
  assert.equal((await a.ok('/data')).lot[0].amount, 400000);
  assert.equal((await a.req(`/purchases/${p.id}/receive`, body)).status, 409);
  const end = await a.ok(`/purchases/${p.id}/receive`, {
    version: one.version,
    lines: [{ index: 0, amount: 600000, expires: later(), batch: 'L2' }],
  });
  assert.equal(end.status, 'received');
  fixture.purchase = end;
});
test('nota pessoal/despesa não vira estoque; lote vencido não é recebido', async () => {
  const p = await a.ok('/purchases', {
    documentKey: 'NF-002',
    supplier: 'Loja',
    date: later(0),
    lines: [
      { description: 'Pessoal', category: 'personal', amount: 1000, total: 500 },
      {
        description: 'Chocolate',
        category: 'ingredient',
        ingredientId: fixture.i.id,
        amount: 1000,
        total: 50,
      },
    ],
  });
  assert.equal(
    (
      await a.req(`/purchases/${p.id}/receive`, {
        version: 1,
        lines: [{ index: 0, amount: 1000, expires: later() }],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await a.req(`/purchases/${p.id}/receive`, {
        version: 1,
        lines: [{ index: 1, amount: 1000, expires: later(-1) }],
      })
    ).status,
    400,
  );
});
test('receita custa R$9/fornada e R$0,45/unidade para 250g de chocolate 1kg/R$36', async () => {
  const rec = await a.ok('/recipes', {
    productId: fixture.p.id,
    yield: 20,
    lines: [{ ingredientId: fixture.i.id, amount: 250000 }],
    energy: { kind: 'none' },
    extra: 0,
    extraComplete: true,
  });
  const p = await a.ok('/purchases', {
    documentKey: 'NF-003',
    supplier: 'Loja X',
    date: later(0),
    lines: [
      {
        description: 'Chocolate',
        category: 'ingredient',
        ingredientId: fixture.i.id,
        amount: 1000000,
        total: 3600,
      },
    ],
  });
  const ins = await a.ok('/insights'),
    c = ins.costs.find((c) => c.productId === fixture.p.id).cost;
  assert.equal(c.total, 900);
  assert.equal(c.unit, 45);
  assert.equal(c.state, 'MEDIDO');
  fixture.recipe = rec;
});
test('lista de compras e plano não movimentam estoque; execução real e entrega não duplicam baixa', async () => {
  let o = await a.ok('/records/order/' + fixture.order.id);
  o = await a.ok(`/orders/${o.id}/status`, { version: o.version, status: 'accepted' });
  const before = await a.ok('/data'),
    ins = await a.ok('/insights');
  assert.equal(ins.plans[0].batches, 1);
  assert.equal(ins.shopping[0].required, 250000);
  assert.deepEqual((await a.ok('/data')).lot, before.lot);
  const k = key(),
    body = { recipeId: fixture.recipe.id, batches: 1, output: 20, expires: later(2) };
  const run = await a.ok('/production', body, 'POST', k),
    again = await a.ok('/production', body, 'POST', k);
  assert.equal(run.id, again.id);
  let data = await a.ok('/data');
  assert.equal(
    data.lot.reduce((s, l) => s + l.amount, 0),
    750000,
  );
  assert.equal(data.finished[0].amount, 20);
  const delKey = key();
  await a.ok(`/orders/${o.id}/deliver`, { version: o.version }, 'POST', delKey);
  await a.ok(`/orders/${o.id}/deliver`, { version: o.version }, 'POST', delKey);
  data = await a.ok('/data');
  assert.equal(
    data.lot.reduce((s, l) => s + l.amount, 0),
    750000,
  );
  assert.equal(data.finished[0].amount, 17);
  assert.equal(data.payment.length, 0);
  const history = data.production[0].costSnapshot.total;
  const p = await a.ok('/purchases', {
    documentKey: 'NF-004',
    supplier: 'Loja X',
    date: later(0),
    lines: [
      {
        description: 'Chocolate',
        category: 'ingredient',
        ingredientId: fixture.i.id,
        amount: 1000000,
        total: 4000,
      },
    ],
  });
  assert.equal((await a.ok('/data')).production[0].costSnapshot.total, history);
  fixture.order = data.order.find((x) => x.id === o.id);
});
test('produção insuficiente reverte todos os consumos e ignora lotes vencidos', async () => {
  const before = await a.ok('/data');
  assert.equal(
    (await a.req('/production', { recipeId: fixture.recipe.id, batches: 100, expires: later(2) }))
      .status,
    409,
  );
  assert.deepEqual((await a.ok('/data')).lot, before.lot);
  const l = before.lot.find((l) => l.amount > 0);
  const old = system.db.prepare('SELECT data FROM records WHERE id=?').get(l.id).data;
  system.db
    .prepare("UPDATE records SET data=json_set(data,'$.expires',?) WHERE id=?")
    .run(later(-1), l.id);
  const ins = await a.ok('/insights');
  assert.ok(ins.alerts.some((a) => a.kind === 'expired'));
  system.db.prepare('UPDATE records SET data=? WHERE id=?').run(old, l.id);
});
test('pagamento parcial mantém entrega separada, invalida resumo e não duplica recebimento', async () => {
  const o = fixture.order,
    k = key(),
    body = { version: o.version, amount: 1000, method: 'pix' };
  const p = await a.ok(`/orders/${o.id}/payment`, body, 'POST', k);
  await a.ok(`/orders/${o.id}/payment`, body, 'POST', k);
  assert.equal(p.status, 'delivered');
  assert.equal(p.paid, 1000);
  assert.equal((await a.ok('/data')).payment.length, 1);
  assert.equal(
    (await a.req(`/orders/${o.id}/payment`, { version: p.version, amount: p.total, method: 'pix' }))
      .status,
    400,
  );
  fixture.order = p;
});
test('WhatsApp usa destinatário certo, cinco modelos e nunca marca envio', async () => {
  const c = fixture.c,
    o = fixture.order,
    me = await a.ok('/me');
  await a.ok(
    '/company',
    { version: me.tenant.version, name: 'Doces A', phone: '+5521888888888', showPhone: true },
    'PUT',
  );
  const free = await a.ok('/messages', { customerId: c.id, template: 'free' });
  assert.equal(free.url, 'https://wa.me/5511999999999');
  assert.equal(free.state, 'PREPARED');
  const status = await a.ok('/messages', {
    customerId: c.id,
    orderId: o.id,
    orderVersion: o.version,
    template: 'status',
  });
  assert.match(status.message, /entregue/);
  const charge = await a.ok('/messages', {
    customerId: c.id,
    orderId: o.id,
    orderVersion: o.version,
    template: 'payment',
  });
  assert.match(charge.message, /saldo/);
  assert.equal(
    (
      await a.req('/messages', {
        customerId: c.id,
        template: 'offer',
        productId: fixture.p.id,
        discountPercent: 10,
      })
    ).status,
    403,
  );
  const eligible = await a.ok(
    '/customers/' + c.id,
    {
      ...c,
      marketing: true,
      marketingEvidence: 'Autorização expressa em conversa de teste',
      version: c.version,
    },
    'PUT',
  );
  const offer = await a.ok('/messages', {
    customerId: c.id,
    template: 'offer',
    productId: fixture.p.id,
    discountPercent: 10,
  });
  assert.equal(offer.simulation.price, 1800);
  assert.equal((await a.ok('/records/product/' + fixture.p.id)).price, 2000);
  const opened = await a.ok('/messages/opened', { customerId: c.id });
  assert.equal(opened.state, 'OPENED');
  const l = await a.ok(`/orders/${o.id}/link`, { version: o.version });
  const confirm = await a.ok('/messages', {
    customerId: c.id,
    orderId: o.id,
    orderVersion: o.version,
    template: 'confirm',
    link: l.url,
  });
  assert.match(confirm.message, /Confira e confirme/);
});
test('agenda usa UTC correto, indica fuso e não vaza nome/telefone', async () => {
  const r = await a.req(`/orders/${fixture.order.id}/calendar.ics`);
  assert.equal(r.status, 200);
  assert.match(r.data, /X-WR-TIMEZONE:America\/Sao_Paulo/);
  assert.match(r.data, /DTSTART:\d{8}T\d{6}Z/);
  assert.equal(r.data.includes('Maria'), false);
  assert.equal(r.data.includes('99999'), false);
});
test('permissões de leitor impedem mutações e mudança de empresa não autorizada', async () => {
  await a.ok('/members', { email: 'leitor@example.test', role: 'viewer' });
  const target = (await a.ok('/me')).tenant.id;
  await viewer.ok('/tenants/switch', { tenantId: target });
  assert.equal((await viewer.req('/customers', { name: 'Ataque' })).status, 403);
  assert.equal((await viewer.req('/company', { name: 'Troca', version: 1 }, 'PUT')).status, 403);
  assert.equal(
    (await viewer.req('/members', { email: 'bia@example.test', role: 'manager' })).status,
    403,
  );
  assert.equal(
    (await viewer.req('/tenants/switch', { tenantId: (await b.ok('/me')).tenant.id })).status,
    403,
  );
  assert.equal((await viewer.ok('/data')).expense, undefined);
});
test('auditoria só acrescenta e não pode ser alterada pela aplicação', () => {
  assert.throws(
    () => system.db.prepare('UPDATE audit SET event=? WHERE seq=1').run('tampered'),
    /append only/,
  );
  assert.throws(() => system.db.prepare('DELETE FROM audit WHERE seq=1').run(), /append only/);
});
test('recuperação usa token único, revoga sessões e mantém resposta genérica', async () => {
  const known = await b.ok('/auth/forgot', { email: 'bia@example.test' }),
    unknown = await b.ok('/auth/forgot', { email: 'missing@example.test' });
  assert.equal(known.message, unknown.message);
  const file = fs.readdirSync(path.join(dir, 'mail'))[0],
    mail = fs.readFileSync(path.join(dir, 'mail', file), 'utf8'),
    token = mail.match(/\/reset#([A-Za-z0-9_-]+)/)[1];
  assert.equal(
    (await client().req('/auth/reset', { token: 'bad', password: 'New-Password-123!' })).status,
    410,
  );
  await client().ok('/auth/reset', { token, password: 'New-Password-123!' });
  assert.equal((await b.req('/me')).status, 401);
  assert.equal(
    (await client().req('/auth/reset', { token, password: 'Another-Password-123!' })).status,
    410,
  );
  assert.equal(
    (
      await client().req('/auth/login', {
        email: 'bia@example.test',
        password: 'Correct-Password-456!',
      })
    ).status,
    401,
  );
  await b.ok('/auth/login', { email: 'bia@example.test', password: 'New-Password-123!' });
});
test('sessão ociosa expira e tentativas de senha são limitadas', async () => {
  const c = client();
  await c.ok('/auth/login', { email: 'leitor@example.test', password: 'Correct-Password-789!' });
  system.db
    .prepare('UPDATE sessions SET last_seen=? WHERE hash=?')
    .run(Date.now() - system.config.idleMs - 1, digest(c.cookie.split('=')[1]));
  assert.equal((await c.req('/me')).status, 401);
  let response;
  for (let n = 0; n < 11; n++)
    response = await client().req('/auth/login', {
      email: 'invalid@example.test',
      password: 'wrong',
    });
  assert.equal(response.status, 429);
});
test('simulação determinística e ranking têm período e não inventam vendas', async () => {
  const s = await a.ok('/simulate', { productId: fixture.p.id, discountPercent: 10 });
  assert.equal(s.price, 1800);
  const i = await a.ok('/insights?from=2000-01-01&to=2000-01-02');
  assert.equal(i.ranking.length, 0);
  assert.equal(i.summary.buyers, 0);
  assert.equal(i.activeModules.length, 10);
  assert.equal(i.futureModules.length, 6);
  for (let n = 1; n <= 6; n++) assert.equal((await a.req('/future-' + n, {})).status, 404);
  assert.equal(ratio(-1, 1, 1), -1);
  assert.equal(ratio(-1, 1, 2), -1);
});
test('Gemini desativado tem fallback e só aceita conteúdo público fixo', async () => {
  let called = false;
  const r = await publicTip(system.db, 'onboarding', () => {
    called = true;
    throw new Error();
  });
  assert.equal(called, false);
  assert.equal(r.source, 'regra local');
  await assert.rejects(() => publicTip(system.db, 'nome: Maria'));
});
test('inicialização de produção é bloqueada até homologação', async () => {
  await assert.rejects(
    () => createApp({ dataDir: dir, env: 'production' }),
    /Publicação bloqueada/,
  );
});

test('Gemini opcional só envia prompt público, respeita cota global e faz fallback', async () => {
  const names = ['GEMINI_ENABLED', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_DAILY_LIMIT'],
    previous = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  let calls = 0;
  try {
    Object.assign(process.env, {
      GEMINI_ENABLED: 'true',
      GEMINI_API_KEY: 'test-key-not-real',
      GEMINI_MODEL: 'gemini-test',
      GEMINI_DAILY_LIMIT: '5',
    });
    const fetcher = async (url, opts) => {
      calls++;
      const body = JSON.parse(opts.body);
      assert.ok(body.contents[0].parts[0].text.includes('genérica'));
      assert.equal(JSON.stringify(body).includes('Maria'), false);
      assert.equal(JSON.stringify(body).includes('Chocolate'), false);
      assert.equal(opts.headers['x-goog-api-key'], 'test-key-not-real');
      return {
        ok: true,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: 'Confira as quantidades antes de salvar.' }] } },
          ],
        }),
      };
    };
    for (let i = 0; i < 5; i++)
      assert.match((await publicTip(system.db, 'onboarding', fetcher)).source, /Gemini/);
    assert.equal((await publicTip(system.db, 'onboarding', fetcher)).source, 'regra local');
    assert.equal(calls, 5);
    system.db
      .prepare('DELETE FROM limits WHERE key=?')
      .run(digest('gemini:global:' + new Date().toISOString().slice(0, 10)));
    const failed = await publicTip(system.db, 'onboarding', async () => {
      throw new Error('offline');
    });
    assert.equal(failed.source, 'regra local');
  } finally {
    for (const n of names) {
      if (previous[n] === undefined) delete process.env[n];
      else process.env[n] = previous[n];
    }
  }
});

test('alocação acumulada preserva centavos em recebimentos e entregas fracionados', async () => {
  const i = await a.ok('/ingredients', { name: 'Ingrediente de precisão', unit: 'g' }),
    p = await a.ok('/products', { name: 'Produto de precisão', price: 100 });
  let pur = await a.ok('/purchases', {
    documentKey: 'PRECISION-001',
    supplier: 'Teste',
    date: later(0),
    lines: [
      { description: 'Teste', category: 'ingredient', ingredientId: i.id, amount: 3000, total: 1 },
    ],
  });
  for (let n = 0; n < 3; n++)
    pur = await a.ok(`/purchases/${pur.id}/receive`, {
      version: pur.version,
      lines: [{ index: 0, amount: 1000, expires: later() }],
    });
  let data = await a.ok('/data');
  assert.equal(
    data.lot.filter((l) => l.ingredientId === i.id).reduce((s, l) => s + l.cost, 0),
    1,
  );
  const rec = await a.ok('/recipes', {
    productId: p.id,
    yield: 3,
    lines: [{ ingredientId: i.id, amount: 3000 }],
    energy: { kind: 'none' },
    extraComplete: true,
  });
  const run = await a.ok('/production', { recipeId: rec.id, batches: 1, expires: later() });
  assert.equal(run.costSnapshot.total, 1);
  let deliveredCost = 0;
  for (let n = 0; n < 3; n++) {
    let order = await a.ok('/orders', {
      customerId: fixture.c.id,
      items: [{ productId: p.id, quantity: 1 }],
      dueAt: new Date().toISOString(),
    });
    order = await a.ok(`/orders/${order.id}/status`, {
      version: order.version,
      status: 'accepted',
    });
    order = await a.ok(`/orders/${order.id}/deliver`, { version: order.version });
    deliveredCost += order.deliveryCosts[0].cost;
  }
  assert.equal(deliveredCost, 1);
});

test('revogar membership impede continuar usando a sessão daquela empresa', async () => {
  const me = await viewer.ok('/me');
  await a.ok('/members/' + me.user.id, {}, 'DELETE');
  assert.equal((await viewer.req('/me')).status, 401);
});

test('preferências são pessoais por empresa, versionadas e não revelam resposta de outro usuário', async () => {
  const me = await a.ok('/me'),
    other = await b.ok('/me');
  assert.equal(me.preferences.version, 0);
  const k = key(),
    body = {
      version: 0,
      hideMoney: true,
      assistantName: 'Minha versão de teste',
      tone: 'encouraging',
    };
  const prefs = await a.ok('/preferences', body, 'PUT', k);
  assert.equal(prefs.hideMoney, true);
  assert.equal(prefs.version, 1);
  assert.deepEqual(await a.ok('/preferences', body, 'PUT', k), prefs);
  assert.equal((await a.req('/preferences', { ...body, hideMoney: false }, 'PUT')).status, 409);
  await a.ok('/members', { email: other.user.email, role: 'manager' });
  await b.ok('/tenants/switch', { tenantId: me.tenant.id });
  assert.equal((await b.ok('/me')).preferences.hideMoney, false);
  assert.equal((await b.req('/preferences', body, 'PUT', k)).status, 409);
  assert.equal((await a.ok('/me')).preferences.assistantName, 'Minha versão de teste');
  await b.ok('/tenants/switch', { tenantId: other.tenant.id });
  assert.equal((await b.ok('/me')).preferences.version, 0);
});
test('importação revisada é atômica, idempotente e nunca concede autorização promocional', async () => {
  const contacts = [
      { name: 'Contato teste A', phone: '11888880000', marketing: true },
      { name: 'Repetido no arquivo', phone: '+5511888880000' },
      { name: 'Contato teste B', phone: '11777770000' },
    ],
    k = key(),
    body = { reviewed: true, contacts };
  assert.equal((await a.req('/customers/import', { contacts })).status, 400);
  const result = await a.ok('/customers/import', body, 'POST', k);
  assert.deepEqual(result, { imported: 2, skipped: 1 });
  assert.deepEqual(await a.ok('/customers/import', body, 'POST', k), result);
  const imported = (await a.ok('/data')).customer.filter((c) => c.phone === '+5511888880000');
  assert.equal(imported.length, 1);
  assert.equal(imported[0].marketing, false);
  assert.equal(imported[0].marketingEvidence, '');
  const opposed = await a.ok('/customers', {
    name: 'Contato com oposição',
    phone: '+5511555550000',
    opposed: true,
  });
  await a.ok('/customers/import', {
    reviewed: true,
    contacts: [{ name: 'Não substituir oposição', phone: opposed.phone, marketing: true }],
  });
  assert.equal((await a.ok('/data')).customer.find((c) => c.id === opposed.id).opposed, true);
  const count = (await a.ok('/data')).customer.length;
  assert.equal(
    (
      await a.req('/customers/import', {
        reviewed: true,
        contacts: [
          { name: 'Não deve gravar', phone: '11666660000' },
          { name: 'Inválido', phone: '0' },
        ],
      })
    ).status,
    400,
  );
  assert.equal((await a.ok('/data')).customer.length, count);
  assert.equal(
    (await a.req('/customers/import', { reviewed: true, contacts: Array(101).fill(contacts[0]) }))
      .status,
    400,
  );
});
test('ilustração pessoal não vaza entre pessoas, empresas, catálogo ou resumo público', async () => {
  const me = await a.ok('/me'),
    other = await b.ok('/me'),
    raw = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#bb9870' } })
      .jpeg()
      .toBuffer();
  assert.equal((await a.req('/portraits', { base64: raw.toString('base64') })).status, 400);
  const image = await a.ok('/portraits', { base64: raw.toString('base64'), authorized: true });
  assert.equal((await a.req('/assets/' + image.id)).status, 200);
  assert.equal((await b.req('/assets/' + image.id)).status, 404);
  await b.ok('/tenants/switch', { tenantId: me.tenant.id });
  assert.equal((await b.req('/assets/' + image.id)).status, 404);
  const own = (await a.ok('/me')).preferences;
  await a.ok(
    '/preferences',
    { version: own.version, avatarId: image.id, avatarKind: 'illustration' },
    'PUT',
  );
  assert.equal(
    (await b.req('/preferences', { version: 0, avatarId: image.id }, 'PUT')).status,
    404,
  );
  assert.equal(
    (await a.req('/products', { name: 'Bloquear foto pessoal', price: 100, photoId: image.id }))
      .status,
    403,
  );
  const auditLog = await a.ok('/audit');
  assert.ok(!JSON.stringify(auditLog).includes(raw.toString('base64')));
  await b.ok('/tenants/switch', { tenantId: other.tenant.id });
});
test('ilustração automática fica desligada sem serviço local e respeita cota com transporte simulado', async () => {
  const raw = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'pink' } })
      .webp()
      .toBuffer(),
    body = { base64: raw.toString('base64'), authorized: true, generate: true };
  assert.equal((await a.req('/portraits', body)).status, 503);
  let calls = 0;
  system.config.avatarOrigin = 'http://127.0.0.1:7860';
  system.config.avatarTransport = async () => {
    calls++;
    return new Response(JSON.stringify({ images: [raw.toString('base64')] }));
  };
  try {
    for (let i = 0; i < 3; i++) assert.equal((await a.ok('/portraits', body)).generated, true);
    assert.equal((await a.req('/portraits', body)).status, 429);
    assert.equal(calls, 3);
  } finally {
    system.config.avatarOrigin = '';
    delete system.config.avatarTransport;
  }
});
test('análises isolam empresa, limitam período e a política permite apenas câmera própria', async () => {
  const me = await a.req('/me');
  assert.match(me.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.match(me.headers.get('permissions-policy'), /microphone=\(\)/);
  const report = await a.ok('/analytics');
  assert.ok(report.series.length === 30);
  assert.ok(report.summary.count > 0);
  assert.equal((await b.ok('/analytics')).summary.count, 0);
  assert.equal((await a.req('/analytics?from=2020-01-01&to=2026-11-06')).status, 400);
  const reader = client();
  await reader.ok('/auth/register', {
    name: 'Leitor analítico',
    company: 'Teste separado',
    email: 'analytics-reader@example.test',
    password: 'Reader-password-2026!',
  });
  await a.ok('/members', { email: 'analytics-reader@example.test', role: 'viewer' });
  await reader.ok('/tenants/switch', { tenantId: me.data.tenant.id });
  assert.equal((await reader.ok('/analytics')).finance, null);
  assert.equal(
    (
      await reader.req('/customers/import', {
        reviewed: true,
        contacts: [{ name: 'Teste', phone: '11911110000' }],
      })
    ).status,
    403,
  );
});
test('financeiro exige papel, origem e CSRF; simular e auditar não gravam fatos', async () => {
  await a.ok('/auth/login', { email: 'ana@example.test', password: 'Correct-Password-123!' });
  const input = {
    batchCost: 900,
    yield: 20,
    price: 500,
    workMinutes: 60,
    hourlyTarget: 2000,
    monthlyFixed: 10000,
    monthlyUnits: 200,
    feesBps: 500,
    marginBps: 2000,
    includedLabor: 0,
    costsReviewed: true,
  };
  const before = await a.ok('/data');
  const counts = () =>
    system.db
      .prepare(
        'SELECT (SELECT count(*) FROM records) AS records,(SELECT count(*) FROM audit) AS audit,(SELECT count(*) FROM idempotency) AS idempotency',
      )
      .get();
  const initial = counts();
  assert.equal((await a.ok('/finance/simulate', input)).targetPrice, 260);
  assert.ok((await a.ok('/finance/audit')).checks.includes('lotes'));
  assert.equal((await a.ok('/finance/overview')).state, 'INCOMPLETO');
  assert.deepEqual(counts(), initial);
  assert.deepEqual(await a.ok('/data'), before);
  assert.equal(
    (await a.req('/finance/simulate', input, 'POST', key(), { 'X-CSRF-Token': 'invalid' })).status,
    403,
  );
  assert.equal(
    (await a.req('/finance/simulate', input, 'POST', key(), { Origin: 'https://foreign.test' }))
      .status,
    403,
  );
  assert.equal(
    (await b.req('/finance/simulate', { ...input, productId: fixture.p.id })).status,
    404,
  );
  await a.ok('/members', { email: 'leitor@example.test', role: 'viewer' });
  await viewer.ok('/auth/login', {
    email: 'leitor@example.test',
    password: 'Correct-Password-789!',
  });
  await viewer.ok('/tenants/switch', { tenantId: (await a.ok('/me')).tenant.id });
  for (const route of ['/finance/audit', '/finance/overview', '/finance/market'])
    assert.equal((await viewer.req(route)).status, 403);
  assert.equal((await viewer.req('/finance/simulate', input)).status, 403);
  await a.ok('/members', { email: 'leitor@example.test', role: 'operator' });
  assert.equal((await viewer.req('/finance/simulate', input)).status, 403);
});

test('produto sem meta continua protegido contra oferta gratuita ou abaixo do custo', async () => {
  const original = await a.ok('/records/product/' + fixture.p.id);
  const p = await a.ok('/products/' + original.id, { ...original, minMargin: null }, 'PUT');
  for (const discountPercent of [100, 99]) {
    const result = await a.req('/messages', {
      customerId: fixture.c.id,
      template: 'offer',
      productId: p.id,
      discountPercent,
    });
    assert.equal(result.status, 400);
    assert.match(result.data.error, /preço zero|abaixo do custo/);
  }
  await a.ok('/products/' + p.id, { ...original, version: p.version }, 'PUT');
});

test('despesas vinculadas e perdas preservam centavos sem repetir movimento', async () => {
  const i = await a.ok('/ingredients', { name: 'Insumo centavos financeiro', unit: 'un' });
  const p = await a.ok('/purchases', {
    documentKey: 'FIN-CENTAVOS',
    supplier: 'Fictício',
    date: today(),
    lines: [
      { category: 'ingredient', ingredientId: i.id, description: 'Teste', amount: 3000, total: 5 },
    ],
  });
  await a.ok(`/purchases/${p.id}/receive`, {
    version: p.version,
    lines: [{ index: 0, amount: 3000, expires: later(10) }],
  });
  let lot = (await a.ok('/data')).lot.find((l) => l.purchaseId === p.id);
  const k = key(),
    loss = await a.ok(
      `/lots/${lot.id}/loss`,
      { version: lot.version, amount: 1000, reason: 'Teste financeiro' },
      'POST',
      k,
    );
  assert.equal(loss.cost, 2);
  assert.equal(
    (
      await a.ok(
        `/lots/${lot.id}/loss`,
        { version: lot.version, amount: 1000, reason: 'Teste financeiro' },
        'POST',
        k,
      )
    ).id,
    loss.id,
  );
  lot = (await a.ok('/data')).lot.find((l) => l.id === lot.id);
  assert.equal(lot.amount, 2000);
  const pay = {
    description: 'Compra fictícia',
    category: 'purchase',
    purchaseId: p.id,
    date: today(),
    amount: 3,
  };
  const payKey = key(),
    e = await a.ok('/expenses', pay, 'POST', payKey);
  assert.equal((await a.ok('/expenses', pay, 'POST', payKey)).id, e.id);
  assert.equal((await a.req('/expenses', { ...pay, amount: 3 })).status, 400);
  assert.equal((await a.req('/expenses', { ...pay, date: later(1), amount: 1 })).status, 400);
  assert.equal((await b.req('/expenses', pay)).status, 404);
  const overview = await a.ok('/finance/overview');
  assert.equal(overview.payables.find((x) => x.purchaseId === p.id).balance, 2);
  const audit = await a.ok('/finance/audit');
  assert.equal(
    audit.issues.some((x) => x.entityId === lot.id && x.severity === 'error'),
    false,
  );
});

test('consulta automática de avisos não prolonga sessão ociosa nem contorna expiração', async () => {
  const hash = digest(a.cookie.split('=')[1]),
    lastSeen = Date.now() - 10000;
  system.db.prepare('UPDATE sessions SET last_seen=? WHERE hash=?').run(lastSeen, hash);
  assert.equal((await a.req('/notifications')).status, 200);
  assert.equal(
    system.db.prepare('SELECT last_seen FROM sessions WHERE hash=?').get(hash).last_seen,
    lastSeen,
  );
  system.db
    .prepare('UPDATE sessions SET last_seen=? WHERE hash=?')
    .run(Date.now() - system.config.idleMs - 1000, hash);
  assert.equal((await a.req('/notifications')).status, 401);
});
