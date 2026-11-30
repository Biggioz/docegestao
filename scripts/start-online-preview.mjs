import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { onlineTestOrigin } from '../src/online-preview.js';

const origin = onlineTestOrigin(process.argv[2]);
const dataDir = path.resolve('artifacts/online-tests', randomUUID());
fs.mkdirSync(dataDir, { recursive: true });
const output = fs.openSync(path.join(dataDir, 'server.log'), 'a');
const child = fork('scripts/online-test-server.mjs', [origin, dataDir], {
  detached: true,
  windowsHide: true,
  stdio: ['ignore', output, output, 'ipc'],
  execArgv: [],
});
const password = 'Dg!' + randomBytes(18).toString('base64url');
const timeout = setTimeout(() => {
  child.kill();
  process.exitCode = 1;
}, 45000);
child.once('message', (message) => {
  clearTimeout(timeout);
  if (!message.ready) {
    console.error('Falha ao iniciar o teste; confira o log isolado.');
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(
    'artifacts/online-test-state.json',
    JSON.stringify(
      { origin, pid: child.pid, dataDir, createdAt: new Date().toISOString() },
      null,
      2,
    ),
  );
  // Single handoff output. Password is never persisted in logs, source, or state.
  console.log(JSON.stringify({ ...message, password, pid: child.pid }));
  child.unref();
});
child.send({ password });
