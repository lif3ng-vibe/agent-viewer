import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAppServer, listenOnLocalhost } from '../../src/server/httpServer.js';
import { createLocalProvider } from '../../src/provider/index.js';
import { enc, makeTempHome } from '../helpers.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const tempHome = await makeTempHome();
  const provider = createLocalProvider({ home: tempHome });
  server = createAppServer({ provider, version: '0.1.0-test' });
  const { port } = await listenOnLocalhost(server, 0);
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/**
 * AC-B8: crafted session ids containing traversal, absolute paths and
 * separators must all be rejected (404) without crashing the server.
 */
const ATTACKS: Array<[string, string]> = [
  ['parent traversal', enc('claude-code', '../../etc', 'passwd')],
  ['hidden parent traversal', enc('claude-code', '-workspace-a/../../etc', 'passwd')],
  ['absolute target', enc('claude-code', '.', '../../.ssh/id_rsa')],
  ['absolute dirName', enc('claude-code', '/etc', 'passwd')],
  ['parent as fileName', enc('claude-code', '-workspace-a', '..')],
  ['dot as fileName', enc('claude-code', '-workspace-a', '.')],
  ['NUL byte', enc('pi', 'x', 'a\0b.jsonl')],
  ['NUL in dirName', enc('pi', 'x\0y', 'session.jsonl')],
  ['separator in fileName', enc('pi', '--workspace-demo--', 'sub/dir.jsonl')],
  ['backslash traversal', enc('pi', '..\\..\\etc', 'passwd')],
  ['traversal in codex date dir', enc('codex', '2026/12/../../..', 'rollout.jsonl')],
  ['unknown agent', enc('gemini-cli', '-workspace-a', 'whatever.jsonl')],
  ['empty-ish id', enc('', '', '')],
];

describe('path traversal safety (AC-B8)', () => {
  it('rejects every attack id with 404/400 and keeps the server alive', async () => {
    for (const [label, id] of ATTACKS) {
      const res = await fetch(`${baseUrl}/api/sessions/${id}`);
      const body = (await res.json()) as { error?: string };
      expect([400, 404], `attack "${label}"`).toContain(res.status);
      expect(body.error, `attack "${label}"`).toBeTruthy();
    }
    // The server is still healthy afterwards.
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
  });

  it('rejects raw (unencoded) traversal input with 400/404', async () => {
    expect((await fetch(`${baseUrl}/api/sessions/not-valid-base64!`)).status).toBe(400);
    const res = await fetch(`${baseUrl}/api/sessions/${enc('claude-code', 'ok', 'missing.jsonl')}`);
    expect(res.status).toBe(404);
  });

  it('still serves legitimate sessions after the attacks', async () => {
    const sessions = await fetch(`${baseUrl}/api/sessions?agentId=pi`);
    const list = (await sessions.json()) as Array<{ id: string }>;
    expect(list.length).toBeGreaterThan(0);
    const detail = await fetch(`${baseUrl}/api/sessions/${list[0]!.id}`);
    expect(detail.status).toBe(200);
  });
});
