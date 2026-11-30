import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fail } from './security.js';
import { transaction, audit } from './db.js';

export function localAvatarOrigin(value) {
  if (!value) return '';
  const u = new URL(value);
  if (
    u.protocol !== 'http:' ||
    u.hostname !== '127.0.0.1' ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash
  )
    throw new Error(
      'A IA de ilustração aceita apenas http://127.0.0.1:PORTA, sem caminho ou credenciais.',
    );
  return u.origin;
}
export async function cleanPortrait(base64) {
  if (
    typeof base64 !== 'string' ||
    base64.length > 7000000 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
  )
    fail('Use JPG, PNG ou WebP até 5 MB.');
  const raw = Buffer.from(base64, 'base64');
  if (raw.length < 10 || raw.length > 5 * 1024 * 1024) fail('Use JPG, PNG ou WebP até 5 MB.');
  try {
    const p = sharp(raw, { limitInputPixels: 20000000, failOn: 'warning' }),
      m = await p.metadata();
    if (!['jpeg', 'png', 'webp'].includes(m.format) || (m.pages || 1) !== 1)
      fail('Use uma imagem sem animação. SVG é bloqueado.');
    return await p
      .rotate()
      .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch (e) {
    if (e.status) throw e;
    fail('Não foi possível ler essa imagem.');
  }
}
export async function generatePortrait(input, origin, transport = fetch, timeout = 90000) {
  const base = localAvatarOrigin(origin);
  if (!base)
    fail('A geração local ainda não foi configurada. Você pode usar uma ilustração pronta.', 503);
  const response = await transport(base + '/sdapi/v1/img2img', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      init_images: [input.toString('base64')],
      prompt:
        'Friendly handmade felt puppet portrait of the same person, preserve skin tone, hair texture and facial features, warm welcoming smile, soft textile fibers, rounded expressive eyes, shoulders portrait, neutral cream background, premium bakery assistant illustration, no text',
      negative_prompt: 'text, watermark, logo, photorealistic, scary, distorted face, extra limbs',
      steps: 20,
      width: 512,
      height: 512,
      batch_size: 1,
      n_iter: 1,
      denoising_strength: 0.48,
      cfg_scale: 6,
      send_images: true,
      save_images: false,
      do_not_save_samples: true,
      do_not_save_grid: true,
      include_init_images: false,
    }),
  });
  if (!response.ok) fail('A geração local não concluiu. Sua imagem atual foi mantida.', 502);
  const reader = response.body.getReader();
  let bytes = 0,
    chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8000000) {
        await reader.cancel();
        fail('Resposta da ilustração maior que o limite.', 502);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail('Resposta de ilustração inválida.', 502);
  }
  const result = data.images?.[0];
  if (typeof result !== 'string') fail('A geração não retornou uma imagem.', 502);
  return cleanPortrait(result.replace(/^data:image\/(?:png|jpeg|webp);base64,/, ''));
}
export async function storePortrait(db, ctx, assetsDir, output) {
  const quota = db
    .prepare('SELECT count(*) n,COALESCE(sum(bytes),0) bytes FROM assets WHERE tenant_id=?')
    .get(ctx.tenantId);
  if (quota.n >= 500 || quota.bytes + output.length > 100 * 1024 * 1024)
    fail('Limite local de imagens atingido.', 429);
  const id = randomUUID(),
    dir = path.join(assetsDir, ctx.tenantId),
    file = path.join(dir, id + '.webp');
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await fs.writeFile(file, output, { mode: 0o600 });
  try {
    transaction(db, () => {
      db.prepare('INSERT INTO assets VALUES(?,?,?,?)').run(
        ctx.tenantId,
        id,
        'image/webp',
        output.length,
      );
      db.prepare('INSERT INTO personal_assets VALUES(?,?,?)').run(ctx.tenantId, id, ctx.userId);
      audit(db, ctx, 'portrait.created', id, { bytes: output.length });
    });
  } catch (e) {
    await fs.unlink(file).catch(() => {});
    throw e;
  }
  return { id, mime: 'image/webp' };
}
