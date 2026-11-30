// Massa SINTÉTICA local e isolada. Nunca modifica empresas existentes.
// As datas retroativas são fixtures de demonstração, sem rota HTTP de retrodatação.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { configuration } from '../src/config.js';
import { database, repository, transaction, audit } from '../src/db.js';
import { saveCustomer, productData, saveOrder } from '../src/domain.js';
import {
  ingredient,
  purchase,
  receive,
  recipe,
  produce,
  deliver,
  payment,
  today,
} from '../src/operations.js';
import { cleanPortrait, storePortrait } from '../src/avatar.js';
import { savePreferences } from '../src/preferences.js';
const config = configuration(),
  db = database(config.dataDir),
  email = process.argv[2] || 'interface@example.test';
if (!email.endsWith('.test'))
  throw new Error('Use exclusivamente uma conta fictícia com domínio .test.');
const user = db.prepare('SELECT id FROM users WHERE email=?').get(email);
if (!user) throw new Error('Crie primeiro a conta local de demonstração.');
const name = 'DEMONSTRAÇÃO — DoceGestão Completo',
  existing = db
    .prepare(
      'SELECT t.id FROM tenants t JOIN memberships m ON m.tenant_id=t.id WHERE t.name=? AND m.user_id=?',
    )
    .get(name, user.id);
if (existing) {
  console.log(
    JSON.stringify({
      tenantId: existing.id,
      message: 'Demonstração já existe; todos os registros foram preservados.',
    }),
  );
  db.close();
  process.exit(0);
}
const now = today(),
  after = (n) => new Date(Date.parse(now + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10),
  at = (n, hour = 16) => after(n) + `T${hour}:00:00-03:00`;
const ctx = { userId: user.id, tenantId: randomUUID(), role: 'owner', origin: config.origin };
const stats = transaction(db, () => {
  db.prepare('INSERT INTO tenants(id,name,settings) VALUES(?,?,?)').run(
    ctx.tenantId,
    name,
    JSON.stringify({ displayName: 'Ateliê Doce · demonstração', demo: true, demoDate: now }),
  );
  db.prepare('INSERT INTO memberships VALUES(?,?,?)').run(ctx.tenantId, user.id, 'owner');
  const r = repository(db, ctx);
  const fixtureDate = (type, id, when, changes = {}) => {
    const record = r.get(type, id),
      { id: _id, type: _type, version, createdAt, updatedAt, ...data } = record;
    db.prepare(
      'UPDATE records SET data=?,created_at=?,updated_at=? WHERE tenant_id=? AND id=?',
    ).run(
      JSON.stringify({ ...data, ...changes, demo: true }),
      new Date(when).toISOString(),
      new Date(when).toISOString(),
      ctx.tenantId,
      id,
    );
    return r.get(type, id);
  };
  const customers = Array.from({ length: 28 }, (_, i) =>
    saveCustomer(db, ctx, {
      name: `Cliente teste ${String(i + 1).padStart(2, '0')} · ${['Ana', 'Bia', 'Clara', 'Dani', 'Eva', 'Flora', 'Gabi'][i % 7]}`,
      marketing: false,
    }),
  );
  const defs = [
    ['Chocolate meio amargo', 'g', 60000000, 216000],
    ['Açúcar refinado', 'g', 50000000, 25000],
    ['Manteiga', 'g', 40000000, 240000],
    ['Ovos', 'un', 1000000, 100000],
    ['Farinha de trigo', 'g', 50000000, 25000],
    ['Leite condensado', 'g', 80000000, 160000],
    ['Embalagem individual', 'un', 10000000, 300000],
  ];
  const ingredients = defs.map(([name, unit]) =>
    r.create(
      'ingredient',
      ingredient({ name, unit, minimum: name === 'Chocolate meio amargo' ? 500000 : 0 }),
    ),
  );
  const recipes = [],
    products = [
      [
        'Brownie tradicional',
        800,
        12,
        [
          [0, 360000],
          [1, 240000],
          [2, 120000],
          [3, 3000],
          [4, 100000],
          [6, 12000],
        ],
      ],
      [
        'Brigadeiro belga',
        350,
        24,
        [
          [5, 800000],
          [0, 120000],
          [2, 40000],
          [6, 24000],
        ],
      ],
      [
        'Cookie com chocolate',
        650,
        12,
        [
          [4, 360000],
          [1, 180000],
          [2, 180000],
          [0, 200000],
          [3, 2000],
          [6, 12000],
        ],
      ],
      [
        'Mini bolo de chocolate',
        3500,
        4,
        [
          [4, 400000],
          [1, 250000],
          [2, 150000],
          [3, 4000],
          [5, 200000],
          [0, 120000],
          [6, 4000],
        ],
      ],
    ].map(([name, price, yieldValue, lines], index) => {
      const p = r.create(
        'product',
        productData(db, ctx, { name, price, shelfDays: 3, minMargin: 30 }),
      );
      recipes.push(
        recipe(db, ctx, {
          productId: p.id,
          yield: yieldValue,
          lines: lines.map(([i, amount]) => ({ ingredientId: ingredients[i].id, amount })),
          energy:
            index === 1
              ? { kind: 'unknown' }
              : {
                  kind: 'electric',
                  rateMilli: 1500,
                  minutes: 45,
                  unitPrice: 100,
                  sharePercent: 100,
                  measured: false,
                  evidence:
                    'Consumo fictício para demonstração; não é especificação de forno real.',
                },
          extra: index === 3 ? 150 : 80,
          extraComplete: index !== 1,
        }),
      );
      return p;
    });
  const stock = purchase(db, ctx, {
    documentKey: 'DEMO-ESTOQUE-INICIAL',
    supplier: 'Distribuidora fictícia · estoque inicial',
    date: after(-90),
    lines: defs.map((d, i) => ({
      description: d[0],
      ingredientId: ingredients[i].id,
      category: i === 6 ? 'packaging' : 'ingredient',
      amount: d[2],
      total: d[3],
    })),
  });
  receive(db, ctx, stock.id, {
    version: stock.version,
    lines: defs.map((d, index) => ({
      index,
      amount: d[2],
      expires: after(60),
      batch: 'DEMO-INICIAL-' + index,
    })),
  });
  for (let i = 0; i < 108; i++) {
    const offset = -88 + Math.floor((i * 87) / 107),
      index = i % 4,
      p = products[index],
      rec = recipes[index],
      quantity = rec.yield * (1 + (i % 3)),
      when = at(offset),
      cust = customers[i % 22];
    let o = saveOrder(db, ctx, {
      customerId: cust.id,
      items: [{ productId: p.id, quantity }],
      discount: i % 6 === 0 ? 200 : 0,
      freight: i % 4 === 0 ? 800 : 0,
      dueAt: when,
      mode: i % 4 === 0 ? 'delivery' : 'pickup',
      address: i % 4 === 0 ? 'Endereço fictício · não realizar entrega' : '',
      notes: 'Pedido inteiramente fictício para análise de demonstração.',
    });
    o = r.update('order', o.id, o.version, { ...o, status: 'accepted' });
    const run = produce(db, ctx, {
      recipeId: rec.id,
      batches: quantity / rec.yield,
      expires: after(3),
    });
    o = deliver(db, ctx, o.id, { version: o.version });
    if (i % 7 !== 0) {
      o = payment(db, ctx, o.id, {
        version: o.version,
        amount: i % 5 === 0 ? Math.floor(o.total / 2) : o.total,
        method: ['pix', 'card', 'cash'][i % 3],
      });
      const pay = r.list('payment').find((p) => p.orderId === o.id);
      fixtureDate('payment', pay.id, when, { at: new Date(when).toISOString() });
    }
    fixtureDate('order', o.id, when, { deliveredAt: new Date(when).toISOString() });
    fixtureDate('production', run.id, when, {
      completedAt: new Date(when).toISOString(),
      expires: after(offset + 3),
    });
    const finished = r.list('finished').find((f) => f.productionId === run.id);
    fixtureDate('finished', finished.id, when, { expires: after(offset + 3) });
  }
  for (let month = 0; month < 3; month++) {
    const offset = -60 + month * 28,
      doc = purchase(db, ctx, {
        documentKey: 'DEMO-COMPRA-' + month,
        supplier: ['Fornecedor fictício A', 'Fornecedor fictício B', 'Fornecedor fictício A'][
          month
        ],
        date: after(offset),
        lines: [
          {
            description: 'Chocolate meio amargo',
            category: 'ingredient',
            ingredientId: ingredients[0].id,
            amount: 1000000,
            total: 3600 + month * 250,
          },
        ],
      });
    receive(db, ctx, doc.id, {
      version: doc.version,
      lines: [{ index: 0, amount: 1000000, expires: after(35), batch: 'DEMO-REPOSICAO-' + month }],
    });
    r.create('expense', {
      description: 'Compra de chocolate · cenário fictício',
      amount: 3600 + month * 250,
      category: 'insumos',
      date: after(offset),
      kind: 'expense',
    });
  }
  for (let week = 0; week < 12; week++)
    r.create('expense', {
      description: [
        'Entrega e transporte · teste',
        'Energia do ateliê · teste',
        'Materiais de apoio · teste',
      ][week % 3],
      amount: 4000 + (week % 3) * 1800,
      category: 'operacao',
      date: after(-83 + week * 7),
      kind: 'expense',
    });
  for (let i = 0; i < 14; i++) {
    const index = i % 4,
      p = products[index],
      rec = recipes[index];
    let o = saveOrder(db, ctx, {
      customerId: customers[(i + 10) % 28].id,
      items: [{ productId: p.id, quantity: rec.yield * (1 + (i % 3)) }],
      dueAt: at(i === 0 ? -1 : 1 + Math.floor(i / 2), i % 2 ? 17 : 14),
      mode: 'pickup',
      notes: 'Encomenda futura fictícia para testar o planejamento.',
    });
    if (i < 10) o = r.update('order', o.id, o.version, { ...o, status: 'accepted' });
    if (i % 3 === 0 && i !== 0) {
      o = payment(db, ctx, o.id, {
        version: o.version,
        amount: Math.floor(o.total / 2),
        method: 'pix',
      });
    }
  }
  for (let i = 0; i < 3; i++) {
    let o = saveOrder(db, ctx, {
      customerId: customers[i].id,
      items: [{ productId: products[i].id, quantity: recipes[i].yield }],
      dueAt: at(-i - 2),
      mode: 'pickup',
    });
    r.update('order', o.id, o.version, { ...o, status: 'cancelled' });
  }
  for (const index of [0, 2])
    produce(db, ctx, { recipeId: recipes[index].id, batches: 1, expires: after(2) });
  const near = purchase(db, ctx, {
    documentKey: 'DEMO-VALIDADES',
    supplier: 'Fornecedor fictício C',
    date: after(-7),
    lines: [
      {
        description: 'Manteiga',
        category: 'ingredient',
        ingredientId: ingredients[2].id,
        amount: 100000,
        total: 650,
      },
      {
        description: 'Ovos',
        category: 'ingredient',
        ingredientId: ingredients[3].id,
        amount: 12000,
        total: 1350,
      },
    ],
  });
  receive(db, ctx, near.id, {
    version: near.version,
    lines: [
      { index: 0, amount: 100000, expires: after(1), batch: 'DEMO-VENCIDO' },
      { index: 1, amount: 12000, expires: after(3), batch: 'DEMO-PROXIMA-VALIDADE' },
    ],
  });
  const expired = r.list('lot').find((l) => l.batch === 'DEMO-VENCIDO');
  r.update('lot', expired.id, expired.version, { ...expired, expires: after(-1) });
  purchase(db, ctx, {
    documentKey: 'DEMO-RECEBIMENTO-PENDENTE',
    supplier: 'Fornecedor fictício B',
    date: now,
    lines: [
      {
        description: 'Embalagens',
        category: 'packaging',
        ingredientId: ingredients[6].id,
        amount: 100000,
        total: 3500,
      },
    ],
  });
  audit(db, ctx, 'demo.seeded', ctx.tenantId, {
    fixture: true,
    version: '0.4',
    historicalDays: 90,
    notice: 'Datas e transações inteiramente sintéticas; não são fatos comerciais reais.',
  });
  return {
    tenantId: ctx.tenantId,
    company: name,
    customers: customers.length,
    products: products.length,
    orders: r.list('order').length,
    delivered: r.list('order').filter((o) => o.status === 'delivered').length,
    payments: r.list('payment').length,
    production: r.list('production').length,
  };
});
if (process.env.DEMO_AVATAR_FILE) {
  const raw = await fs.readFile(path.resolve(process.env.DEMO_AVATAR_FILE));
  const image = await storePortrait(
    db,
    ctx,
    path.join(config.dataDir, 'assets'),
    await cleanPortrait(raw.toString('base64')),
  );
  transaction(db, () =>
    savePreferences(db, ctx, {
      version: 0,
      assistantName: 'Minha versão conselheira',
      tone: 'encouraging',
      avatarId: image.id,
      avatarKind: 'illustration',
      assistantEnabled: true,
      popups: true,
    }),
  );
  stats.avatar = 'Ilustração pronta fornecida pelo usuário; não foi gerada por este aplicativo.';
}
console.log(JSON.stringify(stats, null, 2));
db.close();
