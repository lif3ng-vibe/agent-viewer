import { createReadStream, statSync, type ReadStream } from 'node:fs';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export interface StaticResult {
  filePath: string;
  contentType: string;
}

/**
 * Resolve a request path against the static root. Same guard as session
 * paths (F13): decode, reject NUL, `path.resolve` + prefix check. Directory
 * listing is never served; only whitelisted MIME types are exposed.
 */
export function resolveStaticPath(staticRoot: string, urlPath: string): StaticResult | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  if (!decoded.startsWith('/')) return null;
  if (decoded.endsWith('/')) decoded += 'index.html';

  const resolvedRoot = path.resolve(staticRoot);
  const resolved = path.resolve(resolvedRoot, `.${decoded}`);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) return null;

  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) return null; // unknown type -> 404 (no arbitrary file read)

  try {
    if (!statSync(resolved).isFile()) return null;
  } catch {
    return null;
  }
  return { filePath: resolved, contentType };
}

/** Stream a resolved static file. Call only with a result of resolveStaticPath. */
export function streamStaticFile(result: StaticResult): ReadStream {
  return createReadStream(result.filePath);
}
