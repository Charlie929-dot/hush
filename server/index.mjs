import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, ContractError } from './store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

export const DEFAULT_DIST_DIR = path.join(ROOT_DIR, 'dist');

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
}

/**
 * Local-only service hardening: reject state-changing requests coming from a
 * foreign browser origin, and require JSON for requests that carry a body.
 * Non-browser agents (curl, fetch from Node, CLI) send no Origin and pass.
 */
function isSafeMethod(method) {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
}

function isSameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function hasBody(req) {
  const length = Number(req.headers['content-length'] || 0);
  return length > 0 || Boolean(req.headers['transfer-encoding']);
}

function mutationGuard(req, res, next) {
  if (isSafeMethod(req.method)) return next();
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: '拒绝来自其他网站的请求。请直接打开 Hush 页面操作。' });
  }
  if (hasBody(req) && !String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    return res.status(415).json({ error: '请求体必须是 application/json。' });
  }
  next();
}

export function createHushApp({ store = createStore(), distDir = DEFAULT_DIST_DIR } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  /* ---------- SSE ---------- */
  const clients = new Set();
  const broadcast = () => {
    for (const res of clients) {
      try {
        res.write('event: state\ndata: {}\n\n');
      } catch {
        clients.delete(res);
      }
    }
  };
  store.onChange(broadcast);

  app.get('/api/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('event: hello\ndata: {}\n\n');
    clients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* closed */
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(heartbeat);
      clients.delete(res);
    });
  });

  app.use('/api', mutationGuard);
  app.use(express.json({ limit: '128kb' }));

  /* ---------- helpers ---------- */
  const handle = (fn) => (req, res) => {
    try {
      const result = fn(req, res);
      if (result !== undefined && !res.headersSent) res.json(result);
    } catch (err) {
      const explicit = Number(err && err.status);
      const status = Number.isInteger(explicit) && explicit >= 400 && explicit <= 599 ? explicit : err instanceof ContractError ? 400 : 400;
      res.status(status).json({ error: err.message || '请求失败' });
    }
  };

  /* ---------- API ---------- */
  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      service: 'hush',
      version: VERSION,
      time: Date.now(),
      dataDir: path.basename(store.dataDir),
    });
  });

  app.get('/api/state', handle(() => store.getState()));

  app.post(
    '/api/contract',
    handle((req) => store.signContract(req.body?.payload ?? req.body))
  );

  app.post(
    '/api/contract/verify',
    handle(() => {
      const result = store.verifyContractOnDisk();
      return { verify: result, state: store.getState() };
    })
  );

  app.post(
    '/api/tasks',
    handle((req) => {
      const task = store.addTask(req.body?.text);
      return { task, state: store.getState() };
    })
  );

  app.patch(
    '/api/tasks/:id',
    handle((req) => {
      const task = store.updateTask(req.params.id, req.body || {});
      return { task, state: store.getState() };
    })
  );

  app.delete(
    '/api/tasks/:id',
    handle((req) => {
      store.removeTask(req.params.id);
      return { ok: true, state: store.getState() };
    })
  );

  app.post(
    '/api/intention',
    handle((req) => {
      const intention = store.setIntention(req.body?.text);
      return { intention, state: store.getState() };
    })
  );

  app.post(
    '/api/sessions/start',
    handle((req) => ({ state: store.startSession(req.body || {}) }))
  );

  app.post(
    '/api/sessions/action',
    handle((req) => ({ state: store.sessionAction(req.body?.action, req.body || {}) }))
  );

  app.post(
    '/api/urges/evaluate',
    handle((req) => {
      const result = store.evaluateUrge(req.body || {});
      return { ...result, state: store.getState() };
    })
  );

  app.post(
    '/api/urges/:id/decision',
    handle((req) => {
      const result = store.decideUrge(req.params.id, Boolean(req.body?.accept));
      return result;
    })
  );

  app.post(
    '/api/passes/:id/end',
    handle((req) => ({ state: store.endPass(req.params.id) }))
  );

  app.post(
    '/api/keeper/chat',
    handle((req) => store.keeperChat(req.body?.text))
  );

  app.post(
    '/api/reset',
    handle((req) => ({ state: store.reset({ demo: Boolean(req.body?.demo) }) }))
  );

  app.use('/api', (req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });

  /* ---------- static frontend ---------- */
  app.use(
    express.static(distDir, {
      index: false,
      etag: true,
      lastModified: true,
      setHeaders(res, filePath) {
        if (/\.(woff2|svg|png|webp)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('*', (req, res) => {
    const indexFile = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexFile)) {
      res
        .status(503)
        .type('html')
        .send(
          '<!doctype html><meta charset="utf-8"><title>Hush</title><body style="font:16px/1.7 system-ui;padding:40px;max-width:640px;margin:auto"><h1>Hush 尚未构建</h1><p>请先在项目根目录运行 <code>npm run build</code>（或直接运行 <code>npm run deploy</code>），然后重新打开本页。</p></body>'
        );
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });

  /* ---------- JSON errors ---------- */
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return;
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: '请求内容过大。' });
      return;
    }
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).json({ error: '请求体不是有效的 JSON。' });
      return;
    }
    const status = Number.isInteger(Number(err?.status)) && Number(err.status) >= 400 ? Number(err.status) : 500;
    res.status(status).json({ error: status === 500 ? '服务内部错误。' : err?.message || '请求失败' });
  });

  app.locals.store = store;
  app.locals.closeStreams = () => {
    for (const res of clients) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    clients.clear();
  };

  return app;
}

export function startServer({
  port = Number(process.env.PORT || 4317),
  host = process.env.HOST || '127.0.0.1',
  dataDir = process.env.HUSH_DATA_DIR || undefined,
  distDir = DEFAULT_DIST_DIR,
  quiet = false,
} = {}) {
  const store = createStore({ dataDir });
  const app = createHushApp({ store, distDir });
  const server = app.listen(port, host, () => {
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    if (!quiet) {
      console.log(`\n  Hush 静契 v${VERSION} · 已启动`);
      console.log(`  → http://localhost:${actualPort}`);
      console.log(`  数据目录：${store.dataDir}`);
      console.log(`  停止服务：Ctrl+C（后台部署用 npm run stop）\n`);
    }
  });
  return { server, store, app };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const { server, app } = startServer();
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    app.locals.closeStreams?.();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`端口 ${process.env.PORT || 4317} 已被占用。请换一个端口：PORT=4320 npm start`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}
