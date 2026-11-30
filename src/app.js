import { referenceTable } from './kitchen.js';
import { saveComposition, quoteComposition } from './recipe-links.js';
import { energyProfiles, minimumWageReference } from './energy-profiles.js';
import { saveWorkReference } from './preparation.js';
import { ratio as financialRatio } from './domain.js';
import {
  pricingSimulation,
  marketEvidence,
  paidExpense,
  financialOverview,
  financialAudit,
  financialDashboard,
} from './finance.js';
import { saveCost, transitionCost, saveGoals } from './finance-plan.js';
import { priceObservations } from './references.js';
import {
  financeSettings,
  saveFinanceSettings,
  recipeWork,
  saveProductPricing,
  simpleSimulation,
  applySimplePrice,
} from './simple-finance.js';
import express from 'express';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { configuration } from './config.js';
import { database, repository, transaction, audit } from './db.js';
import {
  fail,
  text,
  integer,
  phone,
  email,
  password,
  hashPassword,
  verifyPassword,
  secret,
  digest,
  allow,
  rateLimit,
} from './security.js';
import {
  saveCustomer,
  productData,
  transitionProduct,
  saveOrder,
  snapshot,
  ics,
  prepareMessage,
  assetExists,
} from './domain.js';
import {
  ingredient,
  parseInvoice,
  purchase,
  receive,
  recipe,
  produce,
  deliver,
  payment,
  day,
  today,
} from './operations.js';
import { insights, simulate } from './intelligence.js';
import { sendReset, publicTip } from './integrations.js';
import { recognizeLocal } from './ocr.js';
import { preferences, savePreferences } from './preferences.js';
import { cleanPortrait, generatePortrait, storePortrait } from './avatar.js';
import { analytics, analyticsPeriod } from './analytics.js';
import { listDrafts, saveDraft, getDraft, transitionDraft } from './drafts.js';
import { guidedRecipe, priceReference } from './guided.js';
import { previewSheetImport, commitSheetImport, confirmSheetPrice } from './sheet-import.js';

const webDir = fileURLToPath(new URL('../web', import.meta.url));
const cookieName = 'dg_session';
export async function createApp(overrides = {}) {
  const config = configuration(overrides),
    db = database(config.dataDir),
    app = express();
  const assetsDir = path.join(config.dataDir, 'assets');
  await fs.mkdir(assetsDir, { recursive: true, mode: 0o700 });
  const dummy = await hashPassword('Dummy-password-random-never-used!');
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    });
    if (config.origin.startsWith('https:'))
      res.set('Strict-Transport-Security', 'max-age=31536000');
    if (req.headers.host !== new URL(config.origin).host)
      return next(Object.assign(new Error('Origem não permitida.'), { status: 403 }));
    if (
      req.path.startsWith('/api/') &&
      ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) &&
      req.headers.origin !== config.origin
    )
      return next(Object.assign(new Error('Origem não permitida.'), { status: 403 }));
    next();
  });
  app.use(express.json({ limit: '8mb', type: 'application/json' }));
  app.use('/api', (req, _res, next) => {
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    )
      fail('Envie os campos da operação em um objeto JSON.');
    next();
  });
  const setSession = (res, userId, tenantId) => {
    const token = secret(),
      csrf = secret();
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(
      digest(token),
      userId,
      tenantId,
      csrf,
      Date.now() + config.sessionMs,
      Date.now(),
    );
    res.cookie(cookieName, token, {
      httpOnly: true,
      secure: config.origin.startsWith('https:'),
      sameSite: 'strict',
      maxAge: config.sessionMs,
      path: '/',
    });
    return csrf;
  };
  const limitAuth = (req) => {
    rateLimit(db, 'auth-ip:' + req.socket.remoteAddress, 40);
    if (req.body?.email) rateLimit(db, 'auth-email:' + String(req.body.email).toLowerCase(), 10);
  };
  app.get('/api/environment', (_req, res) => res.json({ onlineTest: false }));
  app.post('/api/auth/register', async (req, res) => {
    limitAuth(req);
    const b = req.body,
      e = email(b.email),
      name = text(b.name, 'seu nome', 120),
      company = text(b.company, 'o nome da empresa', 120);
    const encoded = await hashPassword(password(b.password));
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(e))
      fail('Não foi possível criar esta conta. Tente recuperar seu acesso.', 409);
    const u = randomUUID(),
      t = randomUUID();
    transaction(db, () => {
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(
        u,
        e,
        name,
        encoded,
        new Date().toISOString(),
      );
      db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run(t, company);
      db.prepare('INSERT INTO memberships VALUES(?,?,?)').run(t, u, 'owner');
      audit(db, { tenantId: t, userId: u }, 'account.registered', u);
    });
    const csrf = setSession(res, u, t);
    res.status(201).json({ csrf });
  });
  app.post('/api/auth/login', async (req, res) => {
    limitAuth(req);
    const e = email(req.body.email),
      u = db.prepare('SELECT * FROM users WHERE email=?').get(e);
    const ok = await verifyPassword(req.body.password, u?.password || dummy);
    if (!u || !ok) fail('E-mail ou senha não conferem.', 401);
    const m = db.prepare('SELECT * FROM memberships WHERE user_id=? LIMIT 1').get(u.id);
    if (!m) fail('Conta sem empresa habilitada.', 403);
    const csrf = setSession(res, u.id, m.tenant_id);
    audit(db, { tenantId: m.tenant_id, userId: u.id }, 'auth.login', u.id);
    res.json({ csrf });
  });
  app.post('/api/auth/forgot', async (req, res) => {
    limitAuth(req);
    const e = email(req.body.email),
      u = db.prepare('SELECT * FROM users WHERE email=?').get(e);
    if (u) {
      const token = secret();
      transaction(db, () => {
        db.prepare('UPDATE resets SET used=1 WHERE user_id=?').run(u.id);
        db.prepare('INSERT INTO resets VALUES(?,?,?,0)').run(
          digest(token),
          u.id,
          Date.now() + 1200000,
        );
      });
      try {
        await sendReset(config, e, token);
      } catch {
        db.prepare('UPDATE resets SET used=1 WHERE hash=?').run(digest(token));
      }
    }
    res.json({
      message:
        'Se houver conta para este e-mail, a recuperação estará disponível. No desenvolvimento local, confira a pasta data/mail.',
    });
  });
  app.post('/api/auth/reset', async (req, res) => {
    rateLimit(db, 'reset:' + req.socket.remoteAddress, 20);
    const token = text(req.body.token, 'o token', 100),
      hash = digest(token),
      reset = db
        .prepare('SELECT * FROM resets WHERE hash=? AND used=0 AND expires>?')
        .get(hash, Date.now());
    if (!reset) fail('Link inválido ou expirado.', 410);
    const encoded = await hashPassword(password(req.body.password));
    transaction(db, () => {
      const used = db
        .prepare('UPDATE resets SET used=1 WHERE hash=? AND used=0 AND expires>?')
        .run(hash, Date.now());
      if (used.changes !== 1) fail('Link já usado ou expirado.', 410);
      db.prepare('UPDATE users SET password=? WHERE id=?').run(encoded, reset.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(reset.user_id);
      for (const m of db
        .prepare('SELECT tenant_id FROM memberships WHERE user_id=?')
        .all(reset.user_id))
        audit(
          db,
          { tenantId: m.tenant_id, userId: reset.user_id },
          'auth.password_reset',
          reset.user_id,
        );
    });
    res.json({ message: 'Senha atualizada. Entre novamente.' });
  });
  const checkLink = (token) => {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
      fail('Link inválido ou expirado.', 410);
    const l = db
      .prepare('SELECT * FROM links WHERE hash=? AND revoked=0 AND expires>?')
      .get(digest(token), Date.now());
    if (!l) fail('Link inválido ou expirado.', 410);
    const o = repository(db, { tenantId: l.tenant_id }).get('order', l.order_id);
    if (o.version !== l.version || o.status === 'cancelled')
      fail('Resumo atualizado. Peça um novo link.', 410);
    return l;
  };
  app.post('/api/public/view', (req, res) => {
    rateLimit(db, 'public:' + req.socket.remoteAddress, 100);
    const l = checkLink(req.body.token);
    audit(db, { tenantId: l.tenant_id }, 'summary.opened', l.order_id, { version: l.version });
    res.json({ ...JSON.parse(l.snapshot), confirmedAt: l.confirmed_at });
  });
  app.post('/api/public/confirm', (req, res) => {
    rateLimit(db, 'confirm:' + req.socket.remoteAddress, 30);
    if (req.body.accept !== true) fail('Confirme que revisou o resumo.');
    const result = transaction(db, () => {
      const l = checkLink(req.body.token);
      if (l.confirmed_at) return { confirmedAt: l.confirmed_at };
      const now = new Date().toISOString();
      db.prepare('UPDATE links SET confirmed_at=? WHERE hash=?').run(now, l.hash);
      const ctx = { tenantId: l.tenant_id },
        r = repository(db, ctx),
        o = r.get('order', l.order_id); // Confirmação é metadado: mantém a versão comercial e o token idempotente.
      db.prepare(
        "UPDATE records SET data=json_set(data,'$.summaryConfirmedAt',?) WHERE tenant_id=? AND id=?",
      ).run(now, l.tenant_id, l.order_id);
      audit(db, ctx, 'summary.confirmed', o.id, { version: o.version });
      return { confirmedAt: now };
    });
    res.json(result);
  });
  app.post('/api/public/image', async (req, res) => {
    rateLimit(db, 'public-image:' + req.socket.remoteAddress, 100);
    const l = checkLink(req.body.token),
      s = JSON.parse(l.snapshot),
      id = text(req.body.id, 'a imagem', 40);
    if (id !== s.logoId && !s.items.some((i) => i.photoId === id))
      fail('Imagem não encontrada.', 404);
    const a = db.prepare('SELECT * FROM assets WHERE tenant_id=? AND id=?').get(l.tenant_id, id);
    if (!a) fail('Imagem não encontrada.', 404);
    res.type(a.mime).send(await fs.readFile(path.join(assetsDir, l.tenant_id, id + '.webp')));
  });
  app.use('/api', (req, res, next) => {
    const match = (req.headers.cookie || '')
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName + '='));
    const token = match?.slice(cookieName.length + 1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail('Entre para continuar.', 401);
    const hash = digest(token),
      s = db.prepare('SELECT * FROM sessions WHERE hash=?').get(hash);
    if (!s || s.expires < Date.now() || s.last_seen < Date.now() - config.idleMs) {
      if (s) db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
      fail('Sua sessão expirou. Entre novamente.', 401);
    }
    const m = db
      .prepare('SELECT role FROM memberships WHERE tenant_id=? AND user_id=?')
      .get(s.tenant_id, s.user_id);
    if (!m) fail('Acesso removido.', 403);
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      req.headers['x-csrf-token'] !== s.csrf
    )
      fail('Atualize a página e tente novamente.', 403);
    req.ctx = { tenantId: s.tenant_id, userId: s.user_id, role: m.role, origin: config.origin };
    req.session = s;
    req.repo = repository(db, req.ctx);
    // A consulta automática de avisos não prolonga a sessão ociosa.
    if (req.path !== '/notifications')
      db.prepare('UPDATE sessions SET last_seen=? WHERE hash=?').run(Date.now(), hash);
    rateLimit(db, 'session:' + hash, 300, 60000);
    next();
  });
  // Mutações síncronas: validação, evento material, auditoria e resposta idempotente na mesma transação.
  const mutate = (permission, fn) => (req, res) => {
    allow(req.ctx, permission);
    if (
      (req.body.expectedTenantId && req.body.expectedTenantId !== req.ctx.tenantId) ||
      (req.body.expectedUserId && req.body.expectedUserId !== req.ctx.userId)
    )
      fail('A sessão mudou. Reabra o formulário na empresa correta.', 409);
    const key = text(req.headers['idempotency-key'], 'o identificador da operação', 100);
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail('Identificador da operação inválido.');
    const fingerprint = digest(req.ctx.userId + req.method + req.path + JSON.stringify(req.body));
    const sensitive = req.path.endsWith('/link') || req.path === '/messages';
    const out = transaction(db, () => {
      const prior = db
        .prepare('SELECT * FROM idempotency WHERE tenant_id=? AND key=?')
        .get(req.ctx.tenantId, key);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          fail('Identificador reutilizado para outra operação.', 409);
        if (sensitive) fail('Prévia já gerada. Gere uma nova prévia para receber outro link.', 409);
        return JSON.parse(prior.result);
      }
      const result = fn(req);
      if (req.body.draft)
        transitionDraft(db, req.ctx, req.body.draft.key, req.body.draft, 'completed');
      db.prepare('INSERT INTO idempotency VALUES(?,?,?,?)').run(
        req.ctx.tenantId,
        key,
        fingerprint,
        JSON.stringify(sensitive ? { generated: true } : result),
      );
      return result;
    });
    res.json(out);
  };
  app.get('/api/drafts', (req, res) => res.json(listDrafts(db, req.ctx)));
  app.get('/api/imports/spreadsheet', (req, res) => {
    allow(req.ctx, 'settings');
    res.json(req.repo.list('sheet-import'));
  });
  app.post('/api/imports/spreadsheet/preview', (req, res) => {
    allow(req.ctx, 'settings');
    res.json(previewSheetImport(db, req.ctx, req.body));
  });
  app.post(
    '/api/imports/spreadsheet',
    mutate('settings', (req) => commitSheetImport(db, req.ctx, req.body)),
  );
  app.post(
    '/api/imports/spreadsheet/:id/price',
    mutate('finance', (req) => confirmSheetPrice(db, req.ctx, req.params.id, req.body)),
  );
  app.get('/api/drafts/:key', (req, res) => res.json(getDraft(db, req.ctx, req.params.key)));
  app.put(
    '/api/drafts/:key',
    mutate('write', (req) => saveDraft(db, req.ctx, req.params.key, req.body)),
  );
  app.post(
    '/api/drafts/:key/discard',
    mutate('write', (req) => transitionDraft(db, req.ctx, req.params.key, req.body, 'discarded')),
  );
  app.post(
    '/api/drafts/:key/restore',
    mutate('write', (req) => transitionDraft(db, req.ctx, req.params.key, req.body, 'active')),
  );
  app.get('/api/kitchen/references', (req, res) => {
    allow(req.ctx, 'write');
    res.json(referenceTable());
  });
  app.post(
    '/api/kitchen/hour',
    mutate('finance', (req) => saveWorkReference(req.repo, req.body)),
  );
  app.post('/api/recipes/guided/preview', (req, res) => {
    allow(req.ctx, 'write');
    let result;
    const rollback = {};
    try {
      transaction(db, () => {
        result = guidedRecipe(db, req.ctx, req.body);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    }
    res.json(result);
  });
  app.post(
    '/api/recipes/guided',
    mutate('write', (req) => guidedRecipe(db, req.ctx, req.body)),
  );
  app.post(
    '/api/price-references',
    mutate('write', (req) => priceReference(db, req.ctx, req.body)),
  );
  app.get('/api/me', (req, res) => {
    const u = db.prepare('SELECT id,name,email FROM users WHERE id=?').get(req.ctx.userId),
      t = db.prepare('SELECT * FROM tenants WHERE id=?').get(req.ctx.tenantId),
      memberships = db
        .prepare(
          'SELECT t.id,t.name,m.role FROM memberships m JOIN tenants t ON t.id=m.tenant_id WHERE m.user_id=?',
        )
        .all(u.id);
    res.json({
      user: u,
      tenant: { id: t.id, name: t.name, version: t.version, ...JSON.parse(t.settings) },
      role: req.ctx.role,
      csrf: req.session.csrf,
      memberships,
      mode: 'desenvolvimento local',
      energyProfiles,
      minimumWageReference,
      runtime: { api: 1, finance: 1, planning: 1, financeVisual: 1, build: '0.15.0' },
      preferences: preferences(db, req.ctx),
      financialSettings: ['owner', 'manager'].includes(req.ctx.role)
        ? financeSettings(req.repo)
        : undefined,
      capabilities: { avatarGeneration: Boolean(config.avatarOrigin), avatarMode: 'local-only' },
    });
  });
  app.post('/api/auth/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(req.session.hash);
    res.clearCookie(cookieName, { path: '/' }).json({ ok: true });
  });
  app.put(
    '/api/profile',
    mutate('read', (req) => {
      const name = text(req.body.name, 'seu nome', 120);
      db.prepare('UPDATE users SET name=? WHERE id=?').run(name, req.ctx.userId);
      audit(db, req.ctx, 'profile.updated', req.ctx.userId);
      return { name };
    }),
  );
  app.put(
    '/api/preferences',
    mutate('read', (req) => savePreferences(db, req.ctx, req.body)),
  );
  app.post(
    '/api/tenants',
    mutate('read', (req) => {
      const id = randomUUID(),
        name = text(req.body.name, 'a empresa', 120);
      db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run(id, name);
      db.prepare('INSERT INTO memberships VALUES(?,?,?)').run(id, req.ctx.userId, 'owner');
      audit(db, { tenantId: id, userId: req.ctx.userId }, 'company.created', id);
      return { id, name };
    }),
  );
  app.post('/api/tenants/switch', (req, res) => {
    const id = text(req.body.tenantId, 'a empresa', 40);
    if (
      !db
        .prepare('SELECT 1 FROM memberships WHERE tenant_id=? AND user_id=?')
        .get(id, req.ctx.userId)
    )
      fail('Empresa indisponível.', 403);
    db.prepare('DELETE FROM sessions WHERE hash=?').run(req.session.hash);
    const csrf = setSession(res, req.ctx.userId, id);
    res.json({ csrf });
  });
  app.put(
    '/api/company',
    mutate('settings', (req) => {
      const t = db.prepare('SELECT * FROM tenants WHERE id=?').get(req.ctx.tenantId);
      if (t.version !== req.body.version) fail('Configuração atualizada por outra pessoa.', 409);
      const b = req.body,
        settings = {
          ...JSON.parse(t.settings),
          phone: phone(b.phone),
          displayName: text(b.displayName ?? '', 'o nome de atendimento', 120, false),
          showPhone: b.showPhone === true,
          logoId: assetExists(db, req.ctx, b.logoId),
          changedBy: req.ctx.userId,
          changedAt: new Date().toISOString(),
        };
      db.prepare('UPDATE tenants SET name=?,settings=?,version=version+1 WHERE id=?').run(
        text(b.name, 'a empresa', 120),
        JSON.stringify(settings),
        t.id,
      );
      db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=?').run(t.id);
      audit(db, req.ctx, 'company.settings_updated', t.id);
      return { ok: true };
    }),
  );
  app.get('/api/members', (req, res) => {
    allow(req.ctx, 'members');
    res.json(
      db
        .prepare(
          'SELECT u.id,u.name,u.email,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=?',
        )
        .all(req.ctx.tenantId),
    );
  });
  app.post(
    '/api/members',
    mutate('members', (req) => {
      const role = text(req.body.role, 'a permissão', 20);
      if (!['manager', 'operator', 'viewer'].includes(role)) fail('Permissão inválida.');
      const u = db.prepare('SELECT id FROM users WHERE email=?').get(email(req.body.email));
      if (!u) fail('A pessoa precisa criar uma conta primeiro.');
      if (u.id === req.ctx.userId) fail('Você não pode reduzir seu próprio acesso.');
      db.prepare(
        'INSERT INTO memberships VALUES(?,?,?) ON CONFLICT(tenant_id,user_id) DO UPDATE SET role=excluded.role',
      ).run(req.ctx.tenantId, u.id, role);
      audit(db, req.ctx, 'membership.updated', u.id, { role });
      return { ok: true };
    }),
  );
  app.delete(
    '/api/members/:id',
    mutate('members', (req) => {
      const m = db
        .prepare('SELECT * FROM memberships WHERE tenant_id=? AND user_id=?')
        .get(req.ctx.tenantId, req.params.id);
      if (!m) fail('Acesso não encontrado.', 404);
      if (m.role === 'owner') fail('O proprietário não pode ser removido.');
      db.prepare('DELETE FROM memberships WHERE tenant_id=? AND user_id=?').run(
        req.ctx.tenantId,
        req.params.id,
      );
      db.prepare('DELETE FROM sessions WHERE tenant_id=? AND user_id=?').run(
        req.ctx.tenantId,
        req.params.id,
      );
      audit(db, req.ctx, 'membership.revoked', req.params.id);
      return { ok: true };
    }),
  );
  const types = [
    'customer',
    'product',
    'order',
    'ingredient',
    'purchase',
    'lot',
    'recipe',
    'production',
    'finished',
    'expense',
    'payment',
    'reminder',
    'price-reference',
    'loss',
    'financial-cost',
    'financial-goal',
    'equipment',
  ];
  app.get('/api/data', (req, res) => {
    const result = {};
    for (const type of types) {
      if (
        ['payment', 'expense', 'financial-cost', 'financial-goal'].includes(type) &&
        !['owner', 'manager'].includes(req.ctx.role)
      )
        continue;
      result[type] = req.repo.list(type);
    }
    res.json(result);
  });
  app.get('/api/records/:type/:id', (req, res) => {
    if (!types.includes(req.params.type)) fail('Não encontrado.', 404);
    if (['payment', 'expense', 'financial-cost', 'financial-goal'].includes(req.params.type))
      allow(req.ctx, 'finance');
    res.json(req.repo.get(req.params.type, req.params.id));
  });
  app.post(
    '/api/customers',
    mutate('write', (req) => saveCustomer(db, req.ctx, req.body)),
  );
  app.post(
    '/api/customers/import',
    mutate('write', (req) => {
      if (
        req.body.reviewed !== true ||
        !Array.isArray(req.body.contacts) ||
        !req.body.contacts.length ||
        req.body.contacts.length > 100
      )
        fail('Revise e selecione de 1 a 100 contatos.');
      let imported = 0,
        skipped = 0;
      for (const contact of req.body.contacts) {
        const p = phone(contact.phone);
        if (!p) fail('Cada contato selecionado precisa de telefone.');
        const name = text(contact.name, 'o nome do contato', 120);
        if (req.repo.list('customer').some((c) => c.phone === p)) {
          skipped++;
          continue;
        }
        saveCustomer(db, req.ctx, { name, phone: p, marketing: false, opposed: false });
        imported++;
      }
      audit(db, req.ctx, 'contacts.imported', null, { imported, skipped });
      return { imported, skipped };
    }),
  );
  app.put(
    '/api/customers/:id',
    mutate('write', (req) => saveCustomer(db, req.ctx, req.body, req.params.id)),
  );
  app.post(
    '/api/products',
    mutate('write', (req) => req.repo.create('product', productData(db, req.ctx, req.body))),
  );
  app.post(
    '/api/products/:id/lifecycle',
    mutate('settings', (req) => transitionProduct(db, req.ctx, req.params.id, req.body)),
  );
  app.put(
    '/api/products/:id',
    mutate('write', (req) =>
      req.repo.update('product', req.params.id, req.body.version, {
        ...req.repo.get('product', req.params.id),
        ...productData(db, req.ctx, req.body),
      }),
    ),
  );
  app.post(
    '/api/orders',
    mutate('write', (req) => saveOrder(db, req.ctx, req.body)),
  );
  app.put(
    '/api/orders/:id',
    mutate('write', (req) => saveOrder(db, req.ctx, req.body, req.params.id)),
  );
  app.post(
    '/api/orders/:id/status',
    mutate('write', (req) => {
      const o = req.repo.get('order', req.params.id);
      if (o.version !== req.body.version) fail('Pedido mudou. Revise.', 409);
      const status = req.body.status;
      if (status === 'accepted' && o.status !== 'open') fail('Transição inválida.');
      if (status === 'cancelled' && (!['open', 'accepted'].includes(o.status) || o.paid))
        fail('Pedido pago ou encerrado não pode ser cancelado nesta versão.');
      if (!['accepted', 'cancelled'].includes(status)) fail('Transição inválida.');
      db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(
        req.ctx.tenantId,
        o.id,
      );
      return req.repo.update('order', o.id, o.version, { ...o, status, summaryConfirmedAt: null });
    }),
  );
  app.post(
    '/api/orders/:id/link',
    mutate('write', (req) => {
      const o = req.repo.get('order', req.params.id);
      if (req.body.version !== o.version || o.status === 'cancelled')
        fail('Revise a versão atual do pedido.', 409);
      const token = secret();
      db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(
        req.ctx.tenantId,
        o.id,
      );
      db.prepare(
        'INSERT INTO links(hash,tenant_id,order_id,version,expires,snapshot) VALUES(?,?,?,?,?,?)',
      ).run(
        digest(token),
        req.ctx.tenantId,
        o.id,
        o.version,
        Date.now() + config.tokenMs,
        JSON.stringify(snapshot(db, req.ctx, o)),
      );
      audit(db, req.ctx, 'summary.link_created', o.id, { version: o.version });
      return {
        url: `${config.origin}/r#${token}`,
        version: o.version,
        expiresAt: new Date(Date.now() + config.tokenMs).toISOString(),
      };
    }),
  );
  app.post(
    '/api/orders/:id/revoke',
    mutate('write', (req) => {
      req.repo.get('order', req.params.id);
      db.prepare('UPDATE links SET revoked=1 WHERE tenant_id=? AND order_id=?').run(
        req.ctx.tenantId,
        req.params.id,
      );
      audit(db, req.ctx, 'summary.revoked', req.params.id);
      return { ok: true };
    }),
  );
  app.get('/api/orders/:id/calendar.ics', (req, res) => {
    const o = req.repo.get('order', req.params.id);
    res.type('text/calendar; charset=utf-8').attachment('encomenda.ics').send(ics(o));
  });
  app.get('/api/orders/:id/summary', (req, res) =>
    res.json(snapshot(db, req.ctx, req.repo.get('order', req.params.id))),
  );
  app.post(
    '/api/messages',
    mutate('write', (req) => {
      const result = prepareMessage(db, req.ctx, req.body);
      if (req.body.template === 'confirm') {
        const l = checkLink(new URL(req.body.link).hash.slice(1));
        if (l.tenant_id !== req.ctx.tenantId || l.order_id !== req.body.orderId)
          fail('Link não corresponde ao pedido.');
      }
      if (req.body.template === 'offer') {
        result.simulation = simulate(req.repo, {
          productId: req.body.productId,
          discountPercent: req.body.discountPercent,
        });
        if (!result.simulation.cost || result.simulation.cost.state === 'INCOMPLETO')
          fail('Complete e confira os custos antes da oferta.');
        const p = req.repo.get('product', req.body.productId);
        if (result.simulation.price <= 0 || result.simulation.batchContribution < 0)
          fail('Oferta não pode ter preço zero ou ficar abaixo do custo conhecido.');
        if (
          p.minMargin != null &&
          BigInt(result.simulation.batchContribution) * 100n <
            BigInt(result.simulation.price) * BigInt(result.simulation.yield) * BigInt(p.minMargin)
        )
          fail('Oferta abaixo da margem mínima configurada.');
        if (
          !req.repo
            .list('finished')
            .some((l) => l.productId === p.id && l.amount > 0 && l.expires >= today())
        )
          fail('Sem produto acabado apto para esta oferta.');
      }
      return result;
    }),
  );
  app.post(
    '/api/messages/opened',
    mutate('write', (req) => {
      const c = req.repo.get('customer', req.body.customerId);
      audit(db, req.ctx, 'whatsapp.opened', c.id);
      return { state: 'OPENED', notice: 'Envio não confirmado.' };
    }),
  );
  app.post(
    '/api/ingredients',
    mutate('write', (req) => req.repo.create('ingredient', ingredient(req.body))),
  );
  app.put(
    '/api/ingredients/:id',
    mutate('write', (req) => {
      const old = req.repo.get('ingredient', req.params.id),
        data = ingredient(req.body);
      if (old.unit !== data.unit)
        fail('Unidade-base não pode ser alterada; cadastre variante separada.');
      return req.repo.update('ingredient', old.id, req.body.version, data);
    }),
  );
  app.post('/api/invoices/parse', (req, res) => {
    allow(req.ctx, 'write');
    rateLimit(db, 'xml:' + req.ctx.tenantId, 10, 60000);
    res.json(parseInvoice(req.body.xml));
  });
  app.post(
    '/api/purchases',
    mutate('write', (req) => {
      if (day(req.body.date) > today()) fail('A data da compra não pode estar no futuro.');
      return purchase(db, req.ctx, req.body);
    }),
  );
  app.post(
    '/api/purchases/:id/receive',
    mutate('write', (req) => receive(db, req.ctx, req.params.id, req.body)),
  );
  app.post(
    '/api/lots/:id/loss',
    mutate('write', (req) => {
      const l = req.repo.get('lot', req.params.id);
      if (l.version !== req.body.version) fail('Lote mudou. Revise.', 409);
      const amount = integer(req.body.amount, 'a perda', 1, l.amount),
        reason = text(req.body.reason, 'o motivo', 300);
      const cost =
        financialRatio(l.cost, l.initialAmount - l.amount + amount, l.initialAmount) -
        financialRatio(l.cost, l.initialAmount - l.amount, l.initialAmount);
      const event = req.repo.create('loss', {
        lotId: l.id,
        amount,
        cost,
        reason,
        at: new Date().toISOString(),
      });
      req.repo.update('lot', l.id, l.version, { ...l, amount: l.amount - amount });
      return event;
    }),
  );
  app.post(
    '/api/recipes',
    mutate('write', (req) => recipe(db, req.ctx, req.body)),
  );
  app.post('/api/products/:id/composition',
    mutate('write', req => saveComposition(db, req.ctx, req.params.id, req.body)));
  app.get('/api/products/:id/composition', (req, res) => {
    allow(req.ctx, 'finance');
    res.json(quoteComposition(req.repo, req.params.id));
  });
  app.post(
    '/api/production',
    mutate('write', (req) => produce(db, req.ctx, req.body)),
  );
  app.post(
    '/api/orders/:id/deliver',
    mutate('write', (req) => deliver(db, req.ctx, req.params.id, req.body)),
  );
  app.post(
    '/api/orders/:id/payment',
    mutate('finance', (req) => payment(db, req.ctx, req.params.id, req.body)),
  );
  app.post(
    '/api/expenses',
    mutate('finance', (req) => paidExpense(req.repo, req.body)),
  );
  app.post(
    '/api/reminders',
    mutate('write', (req) =>
      req.repo.create('reminder', {
        entityId: text(req.body.entityId, 'o registro de origem', 40),
        reason: text(req.body.reason, 'o motivo', 250),
        date: day(req.body.date),
        state: 'deferred',
        notice: 'Lembrete interno. Riscos críticos continuam visíveis; sem notificação externa.',
      }),
    ),
  );
  app.get('/api/insights', (req, res) => {
    const from = req.query.from ? day(req.query.from) : '0000-01-01',
      to = req.query.to ? day(req.query.to) : '9999-12-31';
    const out = insights(db, req.ctx, from, to);
    if (!['owner', 'manager'].includes(req.ctx.role)) delete out.finance;
    res.json(out);
  });
  app.get('/api/analytics', (req, res) => {
    const canFinance = ['owner', 'manager'].includes(req.ctx.role),
      data = {};
    for (const type of [
      'order',
      'customer',
      'product',
      ...(canFinance ? ['payment', 'expense'] : []),
    ])
      data[type] = req.repo.list(type);
    res.json(analytics(data, analyticsPeriod(req.query.from, req.query.to), canFinance));
  });
  app.get('/api/notifications', (req, res) => {
    const out = insights(db, req.ctx);
    res.json({ alerts: out.alerts, asOf: out.asOf });
  });
  app.get('/api/finance/overview', (req, res) => {
    allow(req.ctx, 'finance');
    res.json(
      financialOverview(
        req.repo,
        req.query.from || req.query.to ? analyticsPeriod(req.query.from, req.query.to) : undefined,
      ),
    );
  });
  app.get('/api/finance/dashboard', (req, res) => {
    allow(req.ctx, 'finance');
    res.json(financialDashboard(req.repo, req.query.month));
  });
  app.put(
    '/api/finance/goals',
    mutate('finance', (req) => saveGoals(req.repo, req.body)),
  );
  app.post(
    '/api/finance/costs',
    mutate('finance', (req) => saveCost(req.repo, req.body)),
  );
  app.put(
    '/api/finance/costs/:id',
    mutate('finance', (req) => saveCost(req.repo, req.body, req.params.id)),
  );
  app.post(
    '/api/finance/costs/:id/status',
    mutate('finance', (req) => transitionCost(req.repo, req.params.id, req.body)),
  );
  app.get('/api/finance/costs/:id/history', (req, res) => {
    allow(req.ctx, 'finance');
    const cost = req.repo.get('financial-cost', req.params.id);
    res.json(req.repo.list('financial-cost-revision').filter((v) => v.costId === cost.id));
  });
  app.get('/api/finance/audit', (req, res) => {
    allow(req.ctx, 'finance');
    res.json(financialAudit(req.repo));
  });
  app.get('/api/finance/market', (req, res) => {
    allow(req.ctx, 'finance');
    res.json(marketEvidence);
  });
  app.get('/api/finance/ingredients/:id/references', (req, res) => {
    allow(req.ctx, 'finance');
    res.json({
      ingredient: req.repo.get('ingredient', req.params.id),
      references: priceObservations(req.repo, req.params.id),
    });
  });
  app.get('/api/finance/products/:id/price-history', (req, res) => {
    allow(req.ctx, 'finance');
    req.repo.get('product', req.params.id);
    res.json(req.repo.list('price-decision').filter((x) => x.productId === req.params.id));
  });
  app.put(
    '/api/finance/settings',
    mutate('finance', (req) => saveFinanceSettings(req.repo, req.body)),
  );
  app.post(
    '/api/recipes/:id/work',
    mutate('write', (req) => recipeWork(req.repo, req.params.id, req.body)),
  );
  app.put(
    '/api/products/:id/pricing',
    mutate('finance', (req) => saveProductPricing(req.repo, req.params.id, req.body)),
  );
  app.post('/api/finance/simple-simulate', (req, res) => {
    allow(req.ctx, 'finance');
    if (
      (req.body.expectedTenantId && req.body.expectedTenantId !== req.ctx.tenantId) ||
      (req.body.expectedUserId && req.body.expectedUserId !== req.ctx.userId)
    )
      fail('A sessão mudou. Reabra a empresa correta.', 409);
    res.json(simpleSimulation(req.repo, req.body));
  });
  app.post(
    '/api/finance/apply-price',
    mutate('finance', (req) => applySimplePrice(req.repo, req.body)),
  );
  app.post('/api/finance/simulate', (req, res) => {
    allow(req.ctx, 'finance');
    if (
      (req.body.expectedTenantId && req.body.expectedTenantId !== req.ctx.tenantId) ||
      (req.body.expectedUserId && req.body.expectedUserId !== req.ctx.userId)
    )
      fail('A sessão mudou. Reabra o simulador na empresa correta.', 409);
    res.json(pricingSimulation(req.repo, req.body));
  });
  app.post('/api/simulate', (req, res) => res.json(simulate(req.repo, req.body)));
  app.get('/api/audit', (req, res) => {
    allow(req.ctx, 'settings');
    res.json(
      db
        .prepare(
          'SELECT seq,event,entity_id,details,created_at FROM audit WHERE tenant_id=? ORDER BY seq DESC LIMIT 250',
        )
        .all(req.ctx.tenantId),
    );
  });
  app.get('/api/public-tip', async (req, res) => res.json(await publicTip(db, 'onboarding')));
  app.use('/api/assets', (req, _res, next) => {
    if (req.method === 'POST') {
      const q = db
        .prepare('SELECT count(*) n,COALESCE(sum(bytes),0) bytes FROM assets WHERE tenant_id=?')
        .get(req.ctx.tenantId);
      if (q.n >= 500 || q.bytes >= 100 * 1024 * 1024)
        fail('Limite local de imagens atingido (500 arquivos ou 100 MB por empresa).', 429);
    }
    next();
  });
  let imageJobs = 0;
  let portraitBusy = false;
  app.post('/api/portraits', async (req, res) => {
    if (req.body.authorized !== true) fail('Confirme que tem autorização para usar esta imagem.');
    const generate = req.body.generate === true;
    if (generate && !config.avatarOrigin)
      fail('Geração local ainda não configurada. Use uma ilustração pronta.', 503);
    rateLimit(db, 'portrait-upload:' + req.ctx.tenantId + ':' + req.ctx.userId, 10, 3600000);
    if (portraitBusy) fail('Há uma imagem pessoal em processamento. Aguarde.', 429);
    if (generate) rateLimit(db, 'portrait-generate:' + req.ctx.userId, 3, 86400000);
    portraitBusy = true;
    try {
      let output = await cleanPortrait(req.body.base64);
      if (generate)
        output = await generatePortrait(
          output,
          config.avatarOrigin,
          config.avatarTransport || fetch,
          config.avatarTimeout || 90000,
        );
      if (
        !db
          .prepare(
            'SELECT 1 FROM sessions s JOIN memberships m ON m.tenant_id=s.tenant_id AND m.user_id=s.user_id WHERE s.hash=? AND s.expires>?',
          )
          .get(req.session.hash, Date.now())
      )
        fail('A sessão mudou. Entre novamente antes de salvar.', 401);
      const stored = await storePortrait(db, req.ctx, assetsDir, output);
      res.json({ ...stored, generated: generate });
    } catch (e) {
      if (e.status) throw e;
      fail('A ilustração local não concluiu. Sua personagem anterior foi mantida.', 502);
    } finally {
      portraitBusy = false;
    }
  });
  app.post('/api/assets', async (req, res) => {
    allow(req.ctx, 'write');
    rateLimit(db, 'upload:' + req.ctx.tenantId, 20, 60000);
    if (imageJobs >= 2) fail('Há imagens em processamento. Tente novamente.', 429);
    const { base64 } = req.body;
    if (
      typeof base64 !== 'string' ||
      base64.length > 7000000 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
    )
      fail('Imagem inválida ou maior que 5 MB.');
    const raw = Buffer.from(base64, 'base64');
    if (raw.length > 5 * 1024 * 1024 || raw.length < 10) fail('Imagem inválida ou maior que 5 MB.');
    imageJobs++;
    try {
      const processor = sharp(raw, { limitInputPixels: 20000000, failOn: 'warning' });
      const meta = await processor.metadata();
      if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages || 1) !== 1)
        fail('Use foto JPG, PNG ou WebP sem animação. SVG e outros formatos são bloqueados.');
      const output = await processor
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      const id = randomUUID(),
        dir = path.join(assetsDir, req.ctx.tenantId);
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs.writeFile(path.join(dir, id + '.webp'), output, { mode: 0o600 });
      transaction(db, () => {
        db.prepare('INSERT INTO assets VALUES(?,?,?,?)').run(
          req.ctx.tenantId,
          id,
          'image/webp',
          output.length,
        );
        audit(db, req.ctx, 'image.uploaded', id, { bytes: output.length });
      });
      res.json({ id, mime: 'image/webp' });
    } catch (e) {
      if (e.status) throw e;
      fail('Não foi possível ler esta imagem. Use uma foto JPG/PNG/WebP válida.');
    } finally {
      imageJobs--;
    }
  });
  app.get('/api/assets/:id', async (req, res) => {
    const id = text(req.params.id, 'a imagem', 40),
      a = db.prepare('SELECT * FROM assets WHERE tenant_id=? AND id=?').get(req.ctx.tenantId, id);
    const personal = db
      .prepare('SELECT user_id FROM personal_assets WHERE tenant_id=? AND asset_id=?')
      .get(req.ctx.tenantId, id);
    if (!a || (personal && personal.user_id !== req.ctx.userId))
      fail('Imagem não encontrada.', 404);
    res.type(a.mime).send(await fs.readFile(path.join(assetsDir, req.ctx.tenantId, id + '.webp')));
  });
  let ocrBusy = false;
  app.post('/api/invoices/ocr', async (req, res) => {
    allow(req.ctx, 'write');
    rateLimit(db, 'ocr:' + req.ctx.tenantId, 5, 60000);
    if (ocrBusy) fail('Uma leitura está em andamento. Aguarde.', 429);
    const id = assetExists(db, req.ctx, req.body.assetId);
    ocrBusy = true;
    try {
      res.json(
        await recognizeLocal(
          path.join(assetsDir, req.ctx.tenantId, id + '.webp'),
          path.join(config.dataDir, 'ocr-cache'),
        ),
      );
    } finally {
      ocrBusy = false;
    }
  });
  app.use('/api', (_req, _res) => fail('Operação não encontrada.', 404));
  app.use(express.static(webDir, { etag: false, maxAge: 0, index: false }));
  app.get(['/', '/r', '/reset'], (_req, res) => res.sendFile(path.join(webDir, 'index.html')));
  app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (req.ctx && [403, 404].includes(status)) {
      audit(db, req.ctx, 'security.denied', null, {
        status,
        method: req.method,
        route: req.route?.path || 'protected',
      });
    }
    if (status >= 500)
      console.error('Falha interna', { requestId: randomUUID(), method: req.method, status });
    if (res.headersSent) return;
    res
      .status(status)
      .json({ error: status >= 500 ? 'Não foi possível concluir. Tente novamente.' : err.message });
  });
  return { app, db, config };
}
