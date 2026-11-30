import { timingSafeEqual } from 'node:crypto';
import { digest } from '../core/security.js';

const fail = (message, status) => {
  throw Object.assign(new Error(message), { status });
};
export async function verifyAdmission(request, env, owner) {
  const expected = env.ACCESS_CODE_HASH;
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))
    fail('Novos acessos estão temporariamente indisponíveis. Tente mais tarde.', 503);
  if (request.method !== 'POST') fail('Método indisponível.', 405);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    fail('Formato de solicitação inválido.', 415);
  const bucket = Math.floor(Date.now() / 900000);
  const row = await env.DB.prepare(
    'INSERT INTO cloud_limits(owner,bucket,count) VALUES(?,?,1) ON CONFLICT(owner,bucket) DO UPDATE SET count=count+1 RETURNING count',
  )
    .bind('admission:' + owner, bucket)
    .first();
  if (row.count > 5) fail('Muitas tentativas. Aguarde até 15 minutos e tente novamente.', 429);
  let data;
  try {
    const reader = request.body?.getReader();
    if (!reader) fail('', 400);
    let size = 0,
      raw = '';
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 512) {
        await reader.cancel();
        fail('', 400);
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    data = JSON.parse(raw);
  } catch {
    fail('Confira o código de acesso.', 400);
  }
  if (typeof data?.code !== 'string' || data.code.length > 128 || !data.code.length)
    fail('Confira o código de acesso.', 400);
  const actual = digest(data.code);
  if (!timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex')))
    fail('Código de acesso inválido.', 403);
  if (data.workspace != null && !['demo', 'empty'].includes(data.workspace))
    fail('Escolha como começar.', 400);
  return { workspace: data.workspace || 'demo' };
}
