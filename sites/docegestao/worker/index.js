import { verifyAdmission } from './admission.js';
import { customerResponse } from './customer.js';
import { createApp } from '../core/app.js';
import { CloudMemoryDB } from './db.js';
import { secret, digest } from '../core/security.js';
import { assets, seed, siteOrigin } from './generated.js';

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};
const json = (value, status = 200) => Response.json(value, { status, headers });
const reject = (message, status) => {
  throw Object.assign(new Error(message), { status });
};
function freshState(identity, initialSeed, workspace = 'demo') {
  const tenantId = crypto.randomUUID(),
    userId = identity.id,
    now = new Date().toISOString();
  return {
    schema: 1,
    sequence: initialSeed.records.length,
    activeTenant: tenantId,
    csrf: secret(),
    users: [{ id: userId, name: 'Teste DoceGestão', email: identity.email, created_at: now }],
    tenants: [
      {
        id: tenantId,
        name:
          workspace === 'empty'
            ? 'Minha confeitaria · testes'
            : 'DEMONSTRAÇÃO — DoceGestão na nuvem',
        version: 1,
        settings: JSON.stringify({
          demo: workspace !== 'empty',
          displayName: 'DoceGestão · testes',
          demoDate: now.slice(0, 10),
        }),
      },
    ],
    memberships: [{ tenant_id: tenantId, user_id: userId, role: 'owner' }],
    records: initialSeed.records.map((r, i) => ({ ...r, tenant_id: tenantId, sequence: i + 1 })),
    audit: [],
    preferences: [],
    drafts: [],
    idempotency: [],
    links: [],
  };
}
export function createCloudWorker({
  origin = siteOrigin,
  initialSeed = seed,
  files = assets,
} = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        if (url.origin !== origin) reject('Origem não permitida.', 403);
        const customer = await customerResponse(request, env, { origin, files, headers });
        if (customer) return customer;
        const id = request.headers.get('oai-authenticated-user-id'),
          email = request.headers.get('oai-authenticated-user-email');
        if (!id || !email) {
          if (url.pathname.startsWith('/api/'))
            return json({ error: 'Entre com sua conta ChatGPT para continuar.' }, 401);
          return Response.redirect(
            origin +
              '/signin-with-chatgpt?return_to=' +
              encodeURIComponent(url.pathname + url.search + url.hash),
            302,
          );
        }
        if (id.length > 200 || email.length > 254) reject('Identidade inválida.', 403);
        const identity = { id, email },
          isApi = url.pathname.startsWith('/api/');
        if (!isApi) {
          if (request.method !== 'GET' && request.method !== 'HEAD')
            return json({ error: 'Método indisponível.' }, 405);
          const file =
            files[['/', '/r', '/reset'].includes(url.pathname) ? '/index.html' : url.pathname];
          if (!file) return json({ error: 'Arquivo não encontrado.' }, 404);
          return new Response(
            request.method === 'HEAD'
              ? null
              : Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)),
            { headers: { ...headers, 'Content-Type': file.mime } },
          );
        }
        if (
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
          request.headers.get('Origin') !== origin
        )
          reject('Origem não permitida.', 403);
        if (url.pathname === '/api/environment')
          return json({ sitesHosted: true, onlineTest: true });
        const forbidden = [
          '/api/auth/register',
          '/api/auth/login',
          '/api/auth/forgot',
          '/api/auth/reset',
          '/api/assets',
          '/api/portraits',
          '/api/invoices/ocr',
        ];
        if (
          forbidden.some((p) => url.pathname === p && request.method !== 'GET') ||
          (url.pathname.startsWith('/api/members') && request.method !== 'GET')
        )
          return json(
            {
              error:
                'Este recurso ainda não está habilitado no teste privado em Sites. Use entrada manual; o acesso é pela conta ChatGPT.',
            },
            503,
          );
        if (url.pathname === '/api/auth/logout')
          return json({ ok: true, signOut: '/signout-with-chatgpt?return_to=%2F' });
        if (!env.DB) reject('Banco na nuvem indisponível.', 503);
        const owner = digest(identity.id),
          bucket = Math.floor(Date.now() / 60000);
        const limited = await env.DB.prepare(
          'INSERT INTO cloud_limits(owner,bucket,count) VALUES(?,?,1) ON CONFLICT(owner,bucket) DO UPDATE SET count=count+1 RETURNING count',
        )
          .bind(owner, bucket)
          .first();
        if (limited.count > 300) reject('Muitas solicitações. Aguarde um minuto.', 429);
        let row = await env.DB.prepare('SELECT revision,payload FROM cloud_state WHERE owner=?')
          .bind(owner)
          .first();
        if (!row) {
          if (url.pathname !== '/api/access/redeem')
            return json(
              {
                error: 'Informe o código para liberar seu novo acesso.',
                code: 'ACCESS_CODE_REQUIRED',
              },
              403,
            );
          const admission = await verifyAdmission(request, env, owner);
          const state = freshState(
            identity,
            admission.workspace === 'empty' ? { records: [] } : initialSeed,
            admission.workspace,
          );
          await env.DB.prepare(
            'INSERT OR IGNORE INTO cloud_state(owner,revision,payload,updated_at) VALUES(?,1,?,?)',
          )
            .bind(owner, JSON.stringify(state), new Date().toISOString())
            .run();
          row = await env.DB.prepare('SELECT revision,payload FROM cloud_state WHERE owner=?')
            .bind(owner)
            .first();
        }
        if (url.pathname === '/api/access/redeem') return json({ ok: true });
        const state = JSON.parse(row.payload),
          token = secret();
        const session = {
          hash: digest(token),
          user_id: id,
          tenant_id: state.activeTenant,
          csrf: state.csrf,
          expires: Date.now() + 3600000,
          last_seen: Date.now(),
        };
        if (!state.memberships.some((m) => m.user_id === id && m.tenant_id === session.tenant_id))
          reject('Empresa indisponível.', 403);
        const db = new CloudMemoryDB(state, session);
        const app = await createApp({
          origin,
          env: 'sites-test',
          host: '127.0.0.1',
          dataDir: '/docegestao/cloud',
          mailMode: 'disabled',
          avatarOrigin: '',
          cloudDB: db,
        });
        const forwarded = new Headers(request.headers);
        forwarded.set('Host', url.host);
        forwarded.set('Cookie', 'dg_session=' + token);
        const response = await app.app.handle(new Request(request, { headers: forwarded }));
        if (response.status < 400 && db.dirty) {
          const payload = JSON.stringify(db.state);
          if (new TextEncoder().encode(payload).length > 1500000)
            reject('O espaço deste teste atingiu seu limite. Nenhuma alteração foi gravada.', 507);
          const saved = await env.DB.prepare(
            'UPDATE cloud_state SET revision=revision+1,payload=?,updated_at=? WHERE owner=? AND revision=?',
          )
            .bind(payload, new Date().toISOString(), owner, row.revision)
            .run();
          if (saved.meta.changes !== 1)
            reject(
              'Outra operação alterou os dados. Atualize e tente novamente com o mesmo identificador.',
              409,
            );
        }
        const output = new Headers(response.headers);
        for (const [k, v] of Object.entries(headers)) output.set(k, v);
        output.delete('Set-Cookie');
        return new Response(response.body, { status: response.status, headers: output });
      } catch (e) {
        return json(
          {
            error: e.status
              ? e.message
              : 'Não foi possível concluir. Seus dados anteriores foram preservados.',
          },
          e.status || 500,
        );
      }
    },
  };
}
export default createCloudWorker();
