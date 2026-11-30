import path from 'node:path';
import { localAvatarOrigin } from './avatar.js';
export function configuration(overrides = {}) {
  const c = {
    env: process.env.NODE_ENV || 'development',
    host: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT || 3210),
    origin: process.env.APP_ORIGIN || 'http://127.0.0.1:3210',
    dataDir: path.resolve(process.env.DATA_DIR || 'data'),
    mailMode: process.env.MAIL_MODE || 'local',
    avatarOrigin: process.env.AVATAR_LOCAL_ORIGIN || '',
    sessionMs: 8 * 3600000,
    idleMs: 30 * 60000,
    tokenMs: 48 * 3600000,
    ...overrides,
  };
  c.avatarOrigin = localAvatarOrigin(c.avatarOrigin);
  const u = new URL(c.origin);
  if (u.origin !== c.origin || u.username || u.password)
    throw new Error('APP_ORIGIN deve ser uma origem sem caminho.');
  if (c.env === 'production')
    throw new Error(
      'Publicação bloqueada nesta versão: conclua os gates em docs/SECURITY.md e revise a configuração de produção.',
    );
  if (!['127.0.0.1', 'localhost', '::1'].includes(c.host))
    throw new Error('Esta versão de desenvolvimento permite somente acesso local.');
  return c;
}
