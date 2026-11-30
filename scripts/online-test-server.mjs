import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { onlineTestApp, onlineTestOrigin } from '../src/online-preview.js';
import { hashPassword } from '../src/security.js';
import { database, transaction, repository } from '../src/db.js';
import { saveCost, saveGoals } from '../src/finance-plan.js';
import { today } from '../src/operations.js';

// No .env, local secrets, existing database, SMTP, or local AI service is loaded.
for (const key of Object.keys(process.env))
  if (/^(GEMINI_|SMTP_|MAIL_|AVATAR_|DEMO_AVATAR_FILE)/.test(key)) delete process.env[key];
process.env.NODE_ENV = 'online-test';
const origin = onlineTestOrigin(process.argv[2]);
const dataDir = path.resolve(process.argv[3]);
const root = path.resolve('artifacts/online-tests');
if (!dataDir.startsWith(root + path.sep))
  throw new Error('Diretório do teste fora do isolamento permitido.');
await fs.mkdir(dataDir, { recursive: true });
const email = 'teste@docegestao.example.test';
let started = false;
process.once('message', async (message) => {
  if (started || typeof message?.password !== 'string') return;
  started = true;
  try {
    const db = database(dataDir);
    if (db.prepare('SELECT count(*) n FROM users').get().n)
      throw new Error('O banco de teste deve ser novo.');
    const userId = randomUUID(),
      encoded = await hashPassword(message.password);
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(
      userId,
      email,
      'Teste online',
      encoded,
      new Date().toISOString(),
    );
    db.close();
    const seeded = spawnSync(process.execPath, ['scripts/demo-completo.mjs', email], {
      env: {
        ...process.env,
        DATA_DIR: dataDir,
        APP_ORIGIN: 'http://127.0.0.1:3218',
        HOST: '127.0.0.1',
      },
      encoding: 'utf8',
      windowsHide: true,
    });
    if (seeded.status !== 0) throw new Error('A criação da massa fictícia falhou.');
    const system = await onlineTestApp({ origin, dataDir });
    const tenant = system.db
      .prepare('SELECT tenant_id FROM memberships WHERE user_id=?')
      .get(userId);
    const r = repository(system.db, { userId, tenantId: tenant.tenant_id, role: 'owner', origin });
    transaction(system.db, () => {
      saveGoals(r, { month: today().slice(0, 7), version: 0, revenue: 800000, profit: 200000 });
      const productId = r.list('product')[0]?.id;
      saveCost(r, {
        name: 'Aluguel · exemplo fictício',
        kind: 'rent',
        frequency: 'monthly',
        behavior: 'no',
        scope: 'business',
        includedInRecipe: 'no',
        amount: 120000,
        productId,
        evidence: 'Premissa fictícia para testar a interface',
      });
      saveCost(r, {
        name: 'Embalagens adicionais · exemplo fictício',
        kind: 'other',
        frequency: 'monthly',
        behavior: 'yes',
        scope: 'business',
        includedInRecipe: 'no',
        amount: 80000,
        productId,
        evidence: 'Somente exemplo; confira para não repetir na receita',
      });
    });
    const server = system.app.listen(3218, '127.0.0.1', () => {
      server.requestTimeout = 30000;
      server.headersTimeout = 15000;
      process.send?.({ ready: true, origin, email });
      process.disconnect?.();
    });
    for (const signal of ['SIGINT', 'SIGTERM'])
      process.on(signal, () =>
        server.close(() => {
          system.db.close();
          process.exit(0);
        }),
      );
  } catch {
    process.send?.({ ready: false });
    process.exitCode = 1;
    process.disconnect?.();
  }
});
