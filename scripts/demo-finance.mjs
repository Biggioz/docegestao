import { createApp } from '../src/app.js';
import path from 'node:path';
const origin = 'http://127.0.0.1:3216';
const system = await createApp({
  dataDir: path.resolve('artifacts/finance-demo'),
  origin,
  port: 3216,
});
const server = system.app.listen(3216, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
await fetch(origin + '/api/auth/register', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'Demonstração financeira',
    company: 'FICTÍCIA — Auditoria financeira',
    email: 'finance-demo@example.test',
    password: 'Ficticio-Finance-2026!',
  }),
});
console.log('Demonstração fictícia em ' + origin + '; banco separado em artifacts/finance-demo.');
