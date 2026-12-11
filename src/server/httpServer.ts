import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { handleApiRequest, type ApiDeps } from './api.js';
import { resolveStaticPath, streamStaticFile } from './static.js';
import { getStaticRoot } from '../packageInfo.js';

export interface ServerDeps extends ApiDeps {
  /** Directory holding static assets; defaults to `<packageRoot>/public`. */
  staticRoot?: string;
}

export interface ListenResult {
  port: number;
  fellBack: boolean;
}

/**
 * Create the read-only local HTTP server. Security boundaries:
 *  - callers bind to 127.0.0.1 only (see listenOnLocalhost);
 *  - GET/HEAD only — everything else is 405;
 *  - all API errors are `{ "error": string }` with 400/404/405/500 semantics;
 *  - static files are served from the whitelisted `public/` tree only.
 */
export function createAppServer(deps: ServerDeps): Server {
  const staticRoot = deps.staticRoot ?? getStaticRoot();
  return http.createServer((req, res) => {
    void handle(req, res, deps, staticRoot);
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ServerDeps,
  staticRoot: string | null,
): Promise<void> {
  try {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: `method ${method} is not allowed` }, { Allow: 'GET, HEAD' });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/api/health' || url.pathname.startsWith('/api/')) {
      const result = await handleApiRequest(url, req, deps);
      sendJson(res, result.status, result.body, {}, method === 'HEAD');
      return;
    }

    await serveStatic(req, res, url.pathname, staticRoot);
  } catch (err) {
    // Last-resort guard: never leak a stack trace, always answer JSON.
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
}

async function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  staticRoot: string | null,
): Promise<void> {
  if (!staticRoot) {
    sendJson(res, 404, { error: 'static assets are not available' });
    return;
  }
  const resolved = resolveStaticPath(staticRoot, pathname);
  if (!resolved) {
    sendJson(res, 404, { error: `not found: ${pathname}` });
    return;
  }
  const stream = streamStaticFile(resolved);
  stream.on('error', () => {
    if (!res.headersSent) sendJson(res, 404, { error: `not found: ${pathname}` });
    else res.destroy();
  });
  res.writeHead(200, {
    'Content-Type': resolved.contentType,
    'Cache-Control': 'no-store',
  });
  if ((req.method ?? 'GET').toUpperCase() === 'HEAD') {
    stream.destroy();
    res.end();
    return;
  }
  stream.pipe(res);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
  headOnly = false,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(headOnly ? undefined : payload);
}

/**
 * Bind to 127.0.0.1. When the preferred port is busy (EADDRINUSE), fall back
 * to an ephemeral port (D11) instead of failing.
 */
export function listenOnLocalhost(server: Server, preferredPort: number): Promise<ListenResult> {
  return listenOnce(server, preferredPort, preferredPort);
}

function listenOnce(server: Server, requestedPort: number, originalPort: number): Promise<ListenResult> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.removeListener('error', onError);
      if (err.code === 'EADDRINUSE' && requestedPort !== 0) {
        resolve(listenOnce(server, 0, originalPort));
        return;
      }
      reject(err);
    };
    server.once('error', onError);
    server.listen(requestedPort, '127.0.0.1', () => {
      server.removeListener('error', onError);
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : requestedPort;
      resolve({ port, fellBack: originalPort !== 0 && port !== originalPort });
    });
  });
}
