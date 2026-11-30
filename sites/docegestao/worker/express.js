import { Buffer } from 'node:buffer';
const matches = (pattern, pathname, prefix = false) => {
  const names = [];
  const escaped = pattern
    .split('/')
    .map((part) =>
      part.startsWith(':')
        ? (names.push(part.slice(1)), '([^/]+)')
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('/');
  const match = new RegExp('^' + escaped + (prefix ? '(?=/|$)' : '/?$')).exec(pathname);
  return match
    ? Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(match[i + 1])]))
    : null;
};
export default function express() {
  const stack = [];
  const app = {
    disable() {},
    set() {},
    use(path, ...handlers) {
      if (typeof path === 'function') {
        handlers.unshift(path);
        path = '';
      }
      for (const handler of handlers) stack.push({ path, handler, prefix: true });
    },
    async handle(request) {
      const url = new URL(request.url),
        headers = Object.fromEntries(request.headers);
      let body;
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
        const raw = await request.text();
        if (Buffer.byteLength(raw) > 8 * 1024 * 1024)
          return Response.json({ error: 'Entrada fora do limite.' }, { status: 413 });
        try {
          body = raw ? JSON.parse(raw) : undefined;
        } catch {
          return Response.json({ error: 'JSON inválido.' }, { status: 400 });
        }
      }
      const req = {
        method: request.method,
        path: url.pathname,
        originalUrl: url.pathname,
        headers,
        body,
        query: Object.fromEntries(url.searchParams),
        params: {},
        socket: { remoteAddress: 'sites-owner' },
        route: null,
      };
      let status = 200,
        sent = false,
        data = '',
        error;
      const outHeaders = new Headers();
      const res = {
        headersSent: false,
        set(name, value) {
          if (typeof name === 'object')
            for (const [k, v] of Object.entries(name)) outHeaders.set(k, String(v));
          else outHeaders.set(name, String(value));
          return this;
        },
        status(n) {
          status = n;
          return this;
        },
        type(type) {
          outHeaders.set(
            'Content-Type',
            type === 'json' ? 'application/json; charset=utf-8' : type,
          );
          return this;
        },
        attachment(name) {
          outHeaders.set('Content-Disposition', `attachment; filename="${name}"`);
          return this;
        },
        cookie() {
          return this;
        },
        clearCookie() {
          return this;
        },
        json(value) {
          data = JSON.stringify(value);
          outHeaders.set('Content-Type', 'application/json; charset=utf-8');
          sent = true;
          this.headersSent = true;
          return this;
        },
        send(value) {
          data = value;
          sent = true;
          this.headersSent = true;
          return this;
        },
        sendFile() {
          status = 404;
          return this.json({ error: 'Arquivo indisponível.' });
        },
      };
      for (const entry of stack) {
        if (sent) break;
        if (entry.method && entry.method !== req.method) continue;
        let params;
        try {
          params = entry.path ? matches(entry.path, url.pathname, entry.prefix) : {};
        } catch (e) {
          error = e;
          continue;
        }
        if (params === null) continue;
        const isError = entry.handler.length === 4;
        if (Boolean(error) !== isError) continue;
        const previous = req.path;
        req.path =
          entry.prefix && entry.path ? url.pathname.slice(entry.path.length) || '/' : url.pathname;
        req.params = params;
        req.route = { path: entry.path };
        let nextCalled = false;
        const next = (e) => {
          nextCalled = true;
          error = e;
        };
        try {
          await (isError ? entry.handler(error, req, res, next) : entry.handler(req, res, next));
        } catch (e) {
          error = e;
          nextCalled = true;
        }
        req.path = previous;
        if (!nextCalled && !sent) break;
      }
      if (!sent) {
        status = error?.status || 500;
        res.json({
          error:
            status >= 500
              ? 'Não foi possível concluir. Tente novamente.'
              : error?.message || 'Operação indisponível.',
        });
      }
      return new Response(data, { status, headers: outHeaders });
    },
  };
  for (const method of ['get', 'post', 'put', 'delete', 'patch'])
    app[method] = (paths, ...handlers) => {
      for (const path of Array.isArray(paths) ? paths : [paths])
        for (const handler of handlers)
          stack.push({ path, method: method.toUpperCase(), handler, prefix: false });
      return app;
    };
  return app;
}
express.json = () => (_req, _res, next) => next();
express.static = () => (_req, _res, next) => next();
