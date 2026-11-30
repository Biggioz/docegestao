import { createApp } from './app.js';
import { loadLocalGeminiKey } from './local-secrets.js';
await loadLocalGeminiKey();
const { app, db, config } = await createApp();
const server = app.listen(config.port, config.host, () =>
  console.log(`DoceGestão local: ${config.origin}\nDesenvolvimento — não liberado para produção.`),
);
server.requestTimeout = 30000;
server.headersTimeout = 15000;
for (const event of ['SIGINT', 'SIGTERM'])
  process.on(event, () =>
    server.close(() => {
      db.close();
      process.exit(0);
    }),
  );
