import { BadRequestError } from './errors.js';

export interface SessionIdParts {
  agentId: string;
  dirName: string;
  fileName: string;
}

/**
 * D5: session ids are base64url of `agentId:dirName:fileName`.
 * base64url output is URL-safe, so it can be used as a path segment directly.
 */
export function encodeSessionId(agentId: string, dirName: string, fileName: string): string {
  return Buffer.from(`${agentId}:${dirName}:${fileName}`, 'utf8').toString('base64url');
}

/**
 * Decode a session id. `fileName` may itself contain `:` (hence we split on
 * the first two colons only). Returns null for anything that does not decode
 * back to the exact same triple (strict validation).
 */
export function decodeSessionId(id: string): SessionIdParts | null {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(id, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const first = decoded.indexOf(':');
  const second = decoded.indexOf(':', first + 1);
  if (first <= 0 || second < 0) return null;
  const agentId = decoded.slice(0, first);
  const dirName = decoded.slice(first + 1, second);
  const fileName = decoded.slice(second + 1);
  // Round-trip check rejects malformed padding / mixed encodings.
  if (encodeSessionId(agentId, dirName, fileName) !== id) return null;
  if (!agentId || !fileName) return null;
  return { agentId, dirName, fileName };
}

/** Decode and raise 400 on failure (API-facing convenience). */
export function decodeSessionIdOrThrow(id: string): SessionIdParts {
  const parts = decodeSessionId(id);
  if (!parts) {
    throw new BadRequestError('session id is not a valid encoded session reference');
  }
  return parts;
}
