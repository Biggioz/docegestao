import { createApp } from '../core/app.js';
import { CloudMemoryDB } from './db.js';
import { digest } from '../core/security.js';
const fail = (status) => {
  throw Object.assign(
    new Error(
      status === 429
        ? 'Muitas tentativas. Aguarde um minuto.'
        : 'Link inválido, atualizado ou expirado. Peça um novo resumo.',
    ),
    { status },
  );
};
export async function customerResponse(request, env, { origin, files, headers }) {
  const path = new URL(request.url).pathname;
  const publicFiles = {
    '/r': '/customer-summary.html',
    '/customer-summary.js': '/customer-summary.js',
    '/customer-summary.css': '/customer-summary.css',
  };
  if (Object.hasOwn(publicFiles, path)) {
    if (!['GET', 'HEAD'].includes(request.method))
      return Response.json({ error: 'Método indisponível.' }, { status: 405, headers });
    const file = files[publicFiles[path]];
    if (!file) return Response.json({ error: 'Página indisponível.' }, { status: 503, headers });
    return new Response(
      request.method === 'HEAD' ? null : Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)),
      { headers: { ...headers, 'Content-Type': file.mime } },
    );
  }
  if (!['/api/public/view', '/api/public/confirm'].includes(path)) return null;
  if (request.method !== 'POST')
    return Response.json({ error: 'Método indisponível.' }, { status: 405, headers });
  if (request.headers.get('Origin') !== origin)
    return Response.json({ error: 'Origem não permitida.' }, { status: 403, headers });
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    return Response.json({ error: 'Formato inválido.' }, { status: 415, headers });
  if (!env.DB) fail(503);
  const bucket = Math.floor(Date.now() / 60000);
  for (const [key, maximum] of [
    ['customer:global', 600],
    ['customer:' + digest(request.headers.get('cf-connecting-ip') || 'unidentified'), 60],
  ]) {
    const limit = await env.DB.prepare(
      'INSERT INTO cloud_limits(owner,bucket,count) VALUES(?,?,1) ON CONFLICT(owner,bucket) DO UPDATE SET count=count+1 RETURNING count',
    )
      .bind(key, bucket)
      .first();
    if (limit.count > maximum) fail(429);
  }
  let data;
  try {
    const reader = request.body?.getReader();
    if (!reader) fail(400);
    let length = 0,
      body = '';
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 1024) {
        await reader.cancel();
        fail(400);
      }
      body += decoder.decode(value, { stream: true });
    }
    data = JSON.parse(body + decoder.decode());
  } catch {
    fail(400);
  }
  if (typeof data?.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.token)) fail(410);
  // Only a valid capability chooses an owner's aggregate. No caller-supplied tenant or owner.
  const row = await env.DB.prepare(
    "SELECT owner,revision,payload FROM cloud_state WHERE EXISTS (SELECT 1 FROM json_each(cloud_state.payload,'$.links') AS link WHERE json_extract(link.value,'$.hash')=? AND json_extract(link.value,'$.revoked')=0 AND json_extract(link.value,'$.expires')>?) LIMIT 1",
  )
    .bind(digest(data.token), Date.now())
    .first();
  if (!row) fail(410);
  const db = new CloudMemoryDB(JSON.parse(row.payload), null);
  const app = await createApp({
    origin,
    env: 'sites-test',
    host: '127.0.0.1',
    dataDir: '/docegestao/cloud',
    mailMode: 'disabled',
    avatarOrigin: '',
    cloudDB: db,
  });
  const response = await app.app.handle(
    new Request(origin + path, {
      method: 'POST',
      headers: { Origin: origin, Host: new URL(origin).host, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: data.token, accept: data.accept === true }),
    }),
  );
  if (response.ok && db.dirty) {
    const saved = await env.DB.prepare(
      'UPDATE cloud_state SET revision=revision+1,payload=?,updated_at=? WHERE owner=? AND revision=?',
    )
      .bind(JSON.stringify(db.state), new Date().toISOString(), row.owner, row.revision)
      .run();
    if (saved.meta.changes !== 1)
      return Response.json(
        { error: 'O resumo mudou enquanto você conferia. Abra novamente antes de confirmar.' },
        { status: 409, headers },
      );
  }
  const resultHeaders = new Headers(response.headers);
  for (const [k, v] of Object.entries(headers)) resultHeaders.set(k, v);
  resultHeaders.delete('Set-Cookie');
  return new Response(response.body, { status: response.status, headers: resultHeaders });
}
