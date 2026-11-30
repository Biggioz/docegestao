import { fail, text } from './security.js';
import { audit } from './db.js';

export const preferenceDefaults = Object.freeze({
  hideMoney: false,
  assistantName: 'Minha parceira',
  tone: 'warm',
  assistantEnabled: true,
  popups: true,
  avatarId: '',
  avatarKind: 'illustration',
});
export function preferences(db, ctx) {
  const row = db
    .prepare('SELECT version,data FROM preferences WHERE tenant_id=? AND user_id=?')
    .get(ctx.tenantId, ctx.userId);
  return {
    ...preferenceDefaults,
    ...(row ? JSON.parse(row.data) : {}),
    version: row?.version || 0,
  };
}
export function savePreferences(db, ctx, b) {
  const current = preferences(db, ctx);
  if (b.version !== current.version)
    fail('Suas preferências mudaram. Atualize e confira novamente.', 409);
  const next = { ...current };
  for (const key of ['hideMoney', 'assistantEnabled', 'popups'])
    if (key in b) {
      if (typeof b[key] !== 'boolean') fail('Preferência inválida.');
      next[key] = b[key];
    }
  if ('assistantName' in b) next.assistantName = text(b.assistantName, 'o nome da personagem', 60);
  if ('tone' in b) {
    if (!['warm', 'direct', 'encouraging'].includes(b.tone)) fail('Tom inválido.');
    next.tone = b.tone;
  }
  if ('avatarKind' in b) {
    if (!['photo', 'illustration'].includes(b.avatarKind)) fail('Tipo de imagem inválido.');
    next.avatarKind = b.avatarKind;
  }
  if ('avatarId' in b) {
    next.avatarId = b.avatarId ? text(b.avatarId, 'a imagem', 40) : '';
    if (
      next.avatarId &&
      !db
        .prepare('SELECT 1 FROM personal_assets WHERE tenant_id=? AND asset_id=? AND user_id=?')
        .get(ctx.tenantId, next.avatarId, ctx.userId)
    )
      fail('Imagem pessoal não encontrada.', 404);
  }
  delete next.version;
  db.prepare(
    'INSERT INTO preferences VALUES(?,?,?,?) ON CONFLICT(tenant_id,user_id) DO UPDATE SET version=excluded.version,data=excluded.data',
  ).run(ctx.tenantId, ctx.userId, current.version + 1, JSON.stringify(next));
  audit(db, ctx, 'preferences.updated', ctx.userId, {
    fields: Object.keys(b).filter((k) => k !== 'version'),
  });
  return preferences(db, ctx);
}
