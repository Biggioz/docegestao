import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { onlineTestApp, onlineTestOrigin } from '../src/online-preview.js';
import { hashPassword } from '../src/security.js';
import { configuration } from '../src/config.js';

test('endereço de teste exige HTTPS exato e não remove o bloqueio de produção', () => {
  assert.equal(
    onlineTestOrigin('https://doce-teste.trycloudflare.com'),
    'https://doce-teste.trycloudflare.com',
  );
  for (const origin of [
    'http://doce-teste.trycloudflare.com',
    'https://doce-teste.trycloudflare.com/extra',
    'https://trycloudflare.com.evil.test',
    'https://user:pass@doce-teste.trycloudflare.com',
    'https://example.com',
  ])
    assert.throws(() => onlineTestOrigin(origin));
  assert.throws(() => configuration({ env: 'production' }), /Publicação bloqueada/);
});

test('teste fechado preserva autenticação, sessão Secure, Host, origem e CSRF; bloqueia ingresso e integrações', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docegestao-online-test-'));
  const origin = 'https://doce-teste.trycloudflare.com';
  const system = await onlineTestApp({ origin, dataDir: dir });
  const encoded = await hashPassword('Senha-Ficticia-Online-2026!');
  system.db
    .prepare('INSERT INTO users VALUES(?,?,?,?,?)')
    .run('u', 'teste@example.test', 'Teste', encoded, new Date().toISOString());
  system.db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').run('t', 'DEMONSTRAÇÃO FICTÍCIA');
  system.db.prepare('INSERT INTO memberships VALUES(?,?,?)').run('t', 'u', 'owner');
  const server = system.app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const req = (url, body, extra = {}) =>
    new Promise((resolve, reject) => {
      const request = http.request(
        base + url,
        {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            Host: new URL(origin).host,
            Origin: origin,
            'Content-Type': 'application/json',
            ...extra,
          },
        },
        (response) => {
          let text = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => (text += chunk));
          response.on('end', () =>
            resolve({
              status: response.statusCode,
              headers: new Headers(
                Object.entries(response.headers).map(([k, v]) => [
                  k,
                  Array.isArray(v) ? v.join(', ') : v,
                ]),
              ),
              json: async () => JSON.parse(text),
            }),
          );
        },
      );
      request.on('error', reject);
      request.end(body === undefined ? undefined : JSON.stringify(body));
    });
  try {
    assert.equal((await req('/api/data')).status, 401);
    assert.deepEqual(await (await req('/api/environment')).json(), { onlineTest: true });
    assert.equal((await req('/api/data', undefined, { Host: 'evil.example' })).status, 403);
    for (const route of [
      '/api/auth/register',
      '/api/auth/forgot',
      '/api/auth/reset',
      '/api/members',
      '/api/tenants/switch',
      '/api/invoices/ocr',
      '/api/portraits',
    ])
      assert.equal((await req(route, {})).status, 403, route);
    const credentials = { email: 'teste@example.test', password: 'Senha-Ficticia-Online-2026!' };
    assert.equal(
      (await req('/api/auth/login', credentials, { Origin: 'https://evil.example' })).status,
      403,
    );
    const login = await req('/api/auth/login', credentials);
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /Secure/);
    assert.match(login.headers.get('set-cookie'), /HttpOnly/);
    assert.match(login.headers.get('set-cookie'), /SameSite=Strict/);
    assert.match(login.headers.get('strict-transport-security'), /max-age=/);
    assert.match(login.headers.get('x-robots-tag'), /noindex/);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await req('/api/data', undefined, { Cookie: cookie })).status, 200);
    assert.equal(
      (await req('/api/products', { name: 'Sem CSRF' }, { Cookie: cookie })).status,
      403,
    );
    assert.equal((await req('/data/docegestao.sqlite')).status, 404);
    assert.equal((await req('/.env')).status, 404);
    assert.equal(system.config.env, 'online-test');
    assert.equal(system.config.mailMode, 'disabled');
    assert.equal(system.config.avatarOrigin, '');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    system.db.close();
    const resolved = path.resolve(dir);
    assert.ok(
      resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) &&
        path.basename(resolved).startsWith('docegestao-online-test-'),
    );
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});
