import { argon2, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(argon2);
export const secret = () => randomBytes(32).toString('base64url');
export const digest = (s) => createHash('sha256').update(s).digest('hex');
export function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
export function text(value, name, max = 200, required = true) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max)
    fail(`Confira ${name}.`);
  return value.trim();
}
export function integer(value, name, min = 0, max = 100000000) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`Confira ${name}.`);
  return value;
}
export function email(value) {
  const v = text(value, 'o e-mail', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail('Confira o e-mail.');
  return v;
}
export function phone(value, required = false) {
  if (!value && !required) return '';
  let v = text(value, 'o telefone', 30).replace(/[ ()-]/g, '');
  if (!v.startsWith('+') && /^\d{10,11}$/.test(v)) v = '+55' + v;
  if (!/^\+[1-9]\d{9,14}$/.test(v))
    fail('Informe telefone com DDI e DDD, por exemplo +5511999999999.');
  return v;
}
export function password(value) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128)
    fail('Use uma senha de 12 a 128 caracteres.');
  return value;
}
export async function hashPassword(value) {
  password(value);
  const salt = randomBytes(16);
  const h = await derive('argon2id', {
    message: value,
    nonce: salt,
    parallelism: 1,
    memory: 65536,
    passes: 3,
    tagLength: 32,
  });
  return `$argon2id$v=19$m=65536,t=3,p=1$${salt.toString('base64')}$${h.toString('base64')}`;
}
export async function verifyPassword(value, encoded) {
  if (typeof value !== 'string' || value.length > 128) return false;
  const parts = encoded.split('$');
  const h = await derive('argon2id', {
    message: value,
    nonce: Buffer.from(parts[4], 'base64'),
    parallelism: 1,
    memory: 65536,
    passes: 3,
    tagLength: 32,
  });
  return timingSafeEqual(h, Buffer.from(parts[5], 'base64'));
}
export const permissions = {
  owner: ['read', 'write', 'settings', 'members', 'finance'],
  manager: ['read', 'write', 'settings', 'finance'],
  operator: ['read', 'write'],
  viewer: ['read'],
};
export function allow(ctx, permission) {
  if (!permissions[ctx.role]?.includes(permission)) fail('Seu acesso não permite esta ação.', 403);
}
export function rateLimit(db, key, max = 10, window = 900000) {
  const now = Date.now();
  db.prepare('DELETE FROM limits WHERE until<?').run(now);
  db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(
    digest(key),
    now + window,
  );
  const r = db.prepare('SELECT * FROM limits WHERE key=?').get(digest(key));
  if (r.count > max) fail('Muitas tentativas. Aguarde e tente novamente.', 429);
}
export function validDate(value, name = 'a data') {
  const s = text(value, name, 35);
  const calendar = new Date(s.slice(0, 10) + 'T12:00:00Z');
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    !Number.isFinite(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== s.slice(0, 10) ||
    Number(s.slice(11, 13)) > 23
  )
    fail(`Confira ${name} e o fuso horário.`);
  return new Date(s).toISOString();
}
