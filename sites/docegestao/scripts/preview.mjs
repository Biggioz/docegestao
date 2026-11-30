import { createHash } from 'node:crypto';
// Loopback-only QA, isolated from the hosted database and identity provider.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createCloudWorker } from '../dist/server/index.js';
const origin = 'http://127.0.0.1:3220';
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../drizzle/0000_cloud_state.sql', import.meta.url), 'utf8'));
const env = {
  ACCESS_CODE_HASH: createHash('sha256').update('preview-access-only').digest('hex'),
  DB: {
    prepare(query) {
      return {
        bind(...values) {
          return {
            async first() {
              return sql.prepare(query).get(...values) || null;
            },
            async run() {
              return { meta: { changes: sql.prepare(query).run(...values).changes } };
            },
          };
        },
      };
    },
  },
};
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const files = new Proxy(
  {},
  {
    get(_, key) {
      if (typeof key !== 'string') return undefined;
      const root = path.resolve('web'),
        target = path.resolve(root, '.' + key);
      if (
        !target.startsWith(root + path.sep) ||
        !fs.existsSync(target) ||
        !fs.statSync(target).isFile()
      )
        return undefined;
      return {
        mime: mime[path.extname(target)] || 'application/octet-stream',
        data: fs.readFileSync(target).toString('base64'),
      };
    },
  },
);
const worker = createCloudWorker({ origin, files });
const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers(req.headers);
    headers.set('oai-authenticated-user-id', 'isolated-preview');
    headers.set('oai-authenticated-user-email', 'preview@example.test');
    const response = await worker.fetch(
      new Request(origin + req.url, {
        method: req.method,
        headers,
        ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
      }),
      env,
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end('Preview indisponível.');
  }
});
server.listen(3220, '127.0.0.1', () => console.log('QA isolado: ' + origin));
process.on('SIGINT', () =>
  server.close(() => {
    sql.close();
    process.exit();
  }),
);
