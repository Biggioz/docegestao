import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const assets = {};
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else
      assets['/' + p.slice(4).replaceAll('\\', '/')] = {
        mime: mime[path.extname(p)] || 'application/octet-stream',
        data: fs.readFileSync(p).toString('base64'),
      };
  }
}
walk('web');
fs.writeFileSync(
  'worker/generated.js',
  `export const siteOrigin=${JSON.stringify(process.env.SITE_ORIGIN || 'http://localhost:5173')};export const assets=${JSON.stringify(assets)};export const seed=${fs.readFileSync('worker/seed.json', 'utf8')};`,
);
const plugin = {
  name: 'sites-adapters',
  setup(b) {
    b.onResolve({ filter: /^(express|sharp|node:fs\/promises)$/ }, (args) => ({
      path: path.resolve(
        args.path === 'express'
          ? 'worker/express.js'
          : args.path === 'sharp'
            ? 'worker/unavailable.js'
            : 'worker/fs.js',
      ),
    }));
    b.onResolve({ filter: /\.\/db\.js$/ }, (args) =>
      args.importer.includes(path.sep + 'core' + path.sep)
        ? { path: path.resolve('worker/db.js') }
        : undefined,
    );
    b.onResolve({ filter: /\.\/(avatar|ocr|integrations)\.js$/ }, () => ({
      path: path.resolve('worker/unavailable.js'),
    }));
    b.onLoad({ filter: /[\\/]core[\\/]app\.js$/ }, (args) => {
      let s = fs.readFileSync(args.path, 'utf8');
      if (!s.includes('db = database(config.dataDir)')) throw Error('Contrato da aplicação mudou.');
      s = s.replace(
        "const webDir = fileURLToPath(new URL('../web', import.meta.url));",
        "const webDir = '/docegestao/web';",
      );
      s = s.replace(
        'db = database(config.dataDir)',
        'db = overrides.cloudDB || database(config.dataDir)',
      );
      s = s.replace("req.path === '/messages'", "req.path.endsWith('/messages')");
      s = s.replace("mode: 'desenvolvimento local'", "mode: 'teste privado em Sites'");
      s = s.replace("build: '0.15.0'", "build: '0.15.0-sites'");
      return { contents: s, loader: 'js' };
    });
    b.onLoad({ filter: /[\\/]core[\\/]security\.js$/ }, (args) => {
      let s = fs
        .readFileSync(args.path, 'utf8')
        .replace('argon2, ', '')
        .replace('const derive = promisify(argon2);', '');
      const start = s.indexOf('export async function hashPassword'),
        end = s.indexOf('export const permissions');
      if (start < 0 || end < 0) throw Error('Contrato da segurança mudou.');
      s =
        s.slice(0, start) +
        `export async function hashPassword(){return '$sites-authentication-only$';} export async function verifyPassword(){return false;}\n` +
        s.slice(end);
      return { contents: s, loader: 'js' };
    });
  },
};
fs.mkdirSync('dist/server', { recursive: true });
fs.mkdirSync('dist/.openai', { recursive: true });
await build({
  entryPoints: ['worker/index.js'],
  outfile: 'dist/server/index.js',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  target: 'es2022',
  external: ['node:*'],
  define: { 'import.meta.url': JSON.stringify('file:///docegestao/core/app.js') },
  plugins: [plugin],
});
fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json');
console.log('Worker completo compilado; frontend, domínio e persistência em D1.');
