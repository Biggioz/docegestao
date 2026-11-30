import express from 'express';
import { createApp } from './app.js';
import { rateLimit } from './security.js';

export function onlineTestOrigin(value) {
  const u = new URL(value);
  if (
    u.origin !== value ||
    u.protocol !== 'https:' ||
    !/^[a-z0-9-]+\.trycloudflare\.com$/.test(u.hostname) ||
    u.port ||
    u.username ||
    u.password
  )
    throw new Error('O teste remoto exige uma origem HTTPS temporária válida.');
  return value;
}

// Separate synthetic database only. The production configuration gate remains intact.
export async function onlineTestApp({ origin, dataDir, port = 3218 }) {
  onlineTestOrigin(origin);
  const system = await createApp({
    origin,
    dataDir,
    port,
    host: '127.0.0.1',
    env: 'online-test',
    mailMode: 'disabled',
    avatarOrigin: '',
    sessionMs: 3600000,
    idleMs: 1800000,
  });
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    if (req.headers.host !== new URL(origin).host)
      return res.status(403).json({ error: 'Origem não permitida.' });
    if (req.path === '/api/environment' && req.method === 'GET')
      return res.json({ onlineTest: true });
    const blocked = [
      '/api/auth/register',
      '/api/auth/forgot',
      '/api/auth/reset',
      '/api/members',
      '/api/tenants',
      '/api/invoices/ocr',
      '/api/portraits',
    ];
    if (
      blocked.some((p) => req.path === p || req.path.startsWith(p + '/')) ||
      req.path.startsWith('/api/ai/')
    )
      return res.status(403).json({
        error: 'Indisponível neste teste fechado. Use a conta fornecida e apenas dados fictícios.',
      });
    next();
  });
  let logins = 0;
  app.use('/api/auth/login', (req, res, next) => {
    if (logins >= 2) return res.status(429).json({ error: 'Aguarde para entrar novamente.' });
    logins++;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        logins--;
      }
    };
    res.once('finish', release);
    res.once('close', release);
    try {
      rateLimit(system.db, 'online-test-login', 30, 900000);
      next();
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });
  app.use(system.app);
  return { ...system, app };
}
