import type { Server } from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAppServer, listenOnLocalhost } from '../../src/server/httpServer.js';
import { createLocalProvider } from '../../src/provider/index.js';
import { getPackageInfo, getStaticRoot } from '../../src/packageInfo.js';
import { CLAUDE_BIG, enc, makeTempHome } from '../helpers.js';

let server: Server;
let baseUrl: string;
let tempHome: string;

// A generated session with 60 display rows, to exercise the default page size.
const SIXTY_ROWS = Array.from({ length: 60 }, (_, i) =>
  JSON.stringify({
    type: 'user',
    message: { role: 'user', content: `generated message number ${i + 1}` },
    uuid: `g${String(i).padStart(3, '0')}`,
    timestamp: `2026-12-11T12:00:${String(i % 60).padStart(2, '0')}.000Z`,
    cwd: '/workspace/generated',
  }),
).join('\n');

beforeAll(async () => {
  tempHome = await makeTempHome({
    '.claude/projects/-workspace-generated/aaaaaaaa-ffff-4fff-8fff-ffffffffffff.jsonl': SIXTY_ROWS,
  });
  const provider = createLocalProvider({ home: tempHome });
  server = createAppServer({ provider, version: '0.1.0-test' });
  const { port } = await listenOnLocalhost(server, 0);
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function getJson(pathname: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${pathname}`);
  const text = await res.text();
  return { status: res.status, body: text.length > 0 ? JSON.parse(text) : null };
}

describe('GET /api/health', () => {
  it('reports ok with version and pid', async () => {
    const { status, body } = await getJson('/api/health');
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', version: '0.1.0-test' });
    expect(Number.isInteger(body.pid)).toBe(true);
  });
});

describe('server binding (G6)', () => {
  it('binds to 127.0.0.1 only', () => {
    const address = server.address();
    expect(address).toMatchObject({ address: '127.0.0.1' });
  });
});

describe('GET /api/agents', () => {
  it('lists only detected agents with name and root path (AC-B7)', async () => {
    const { status, body } = await getJson('/api/agents');
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    const ids = body.map((a: any) => a.id);
    expect(ids).toEqual(['claude-code', 'codex', 'pi']); // all three fixtures present
    for (const agent of body) {
      expect(agent.name).toBeTruthy();
      expect(agent.sessionRootPath).toContain(tempHome);
      expect(agent.detected).toBe(true);
      expect(agent.sessionCount).toBeGreaterThan(0);
    }
    expect(body.find((a: any) => a.id === 'claude-code').sessionCount).toBe(8); // 7 fixtures (+XSS) + generated
  });
});

describe('GET /api/sessions', () => {
  it('aggregates sessions sorted by lastModified desc', async () => {
    const { status, body } = await getJson('/api/sessions');
    expect(status).toBe(200);
    expect(body).toHaveLength(15); // 7 claude (+XSS) + 1 generated + 2 codex + 5 pi
    const times = body.map((s: any) => s.lastModified);
    for (let i = 1; i < times.length; i++) {
      expect(times[i - 1] >= times[i]).toBe(true);
    }
    // Newest is the claude rich fixture (deterministic mtime).
    expect(body[0].agentId).toBe('claude-code');
    expect(body[0].messageCount).toBe(8);
  });

  it('returns the full SessionSummary contract fields', async () => {
    const { body } = await getJson('/api/sessions');
    for (const s of body) {
      expect(typeof s.id).toBe('string');
      expect(typeof s.agentId).toBe('string');
      expect(typeof s.agentName).toBe('string');
      expect(typeof s.dirName).toBe('string');
      expect(typeof s.workingDir).toBe('string');
      expect(typeof s.filePath).toBe('string');
      expect(typeof s.fileSize).toBe('number');
      expect(typeof s.startTime).toBe('string');
      expect(typeof s.lastModified).toBe('string');
      expect(typeof s.messageCount).toBe('number');
      expect(typeof s.messageCountEstimated).toBe('boolean');
      expect(typeof s.summary).toBe('string');
    }
  });

  it('surfaces the estimation flag and display name', async () => {
    const { body } = await getJson('/api/sessions');
    const piRich = body.find((s: any) => s.agentId === 'pi' && s.messageCount === 6);
    expect(piRich.displayName).toBe('Demo listing session');
    const noCwd = body.find((s: any) => s.agentId === 'claude-code' && s.filePath.endsWith('55555555-5555-4555-8555-555555555555.jsonl'));
    expect(noCwd.workingDirEstimated).toBe(true);
  });

  it('filters by agentId', async () => {
    const { body } = await getJson('/api/sessions?agentId=pi');
    expect(body).toHaveLength(5);
    expect(body.every((s: any) => s.agentId === 'pi')).toBe(true);
  });

  it('returns 404 for an unknown agentId', async () => {
    const { status, body } = await getJson('/api/sessions?agentId=gemini-cli');
    expect(status).toBe(404);
    expect(body.error).toContain('gemini-cli');
  });

  it('filters by dirName', async () => {
    const { body } = await getJson('/api/sessions?agentId=claude-code&dirName=-workspace-a');
    expect(body).toHaveLength(6); // the generated session lives in its own dir
    const generated = await getJson('/api/sessions?agentId=claude-code&dirName=-workspace-generated');
    expect(generated.body).toHaveLength(1);
    const codex = await getJson('/api/sessions?agentId=codex&dirName=2026%2F12%2F11');
    expect(codex.status).toBe(200);
    expect(codex.body).toHaveLength(1);
    expect(codex.body[0].dirName).toBe('2026/12/11');
  });

  it('filters by q over summary, displayName and workingDir (case-insensitive)', async () => {
    const bySummary = await getJson('/api/sessions?q=UNIT%20TEST');
    expect(bySummary.body.some((s: any) => s.summary.includes('unit test'))).toBe(true);
    const byDisplayName = await getJson('/api/sessions?q=demo%20listing');
    expect(byDisplayName.body).toHaveLength(1);
    expect(byDisplayName.body[0].displayName).toBe('Demo listing session');
    const byWorkingDir = await getJson('/api/sessions?q=%2Fworkspace%2Fgenerated');
    expect(byWorkingDir.body).toHaveLength(1);
  });

  it('paginates with offset/limit', async () => {
    const page1 = await getJson('/api/sessions?limit=5');
    expect(page1.body).toHaveLength(5);
    const page2 = await getJson('/api/sessions?offset=5&limit=5');
    expect(page2.body).toHaveLength(5);
    expect(page2.body[0].id).not.toBe(page1.body[0].id);
    const all = await getJson('/api/sessions');
    expect([...page1.body, ...page2.body].map((s: any) => s.id)).toEqual(all.body.slice(0, 10).map((s: any) => s.id));
  });

  it('rejects invalid offset/limit with 400', async () => {
    expect((await getJson('/api/sessions?offset=-1')).status).toBe(400);
    expect((await getJson('/api/sessions?limit=abc')).status).toBe(400);
    expect((await getJson('/api/sessions?limit=1.5')).status).toBe(400);
    expect((await getJson('/api/sessions?limit=501')).status).toBe(400);
    const err = await getJson('/api/sessions?limit=abc');
    expect(err.body.error).toBeTruthy();
  });

  // Requirement #5 §8.4 (F-3): a zero limit used to produce an empty page with
  // a non-advancing cursor — the exact shape that traps clients in an infinite
  // fetch loop. It is now rejected for both endpoints.
  it('rejects limit=0 with 400 on the list endpoint (F-3)', async () => {
    const res = await getJson('/api/sessions?limit=0');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('limit must be >= 1');
  });
});

describe('GET /api/sessions/:id', () => {
  it('paginates the detail with default limit 50', async () => {
    const list = await getJson('/api/sessions?agentId=claude-code');
    const generated = list.body.find((s: any) => s.agentId === 'claude-code' && s.messageCount === 60);
    expect(generated).toBeDefined();
    const detail = await getJson(`/api/sessions/${generated.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.agentId).toBe('claude-code');
    // Review F-2: the session id must round-trip verbatim.
    expect(detail.body.id).toBe(generated.id);
    expect(detail.body.totalMessages).toBe(60);
    expect(detail.body.messages).toHaveLength(50); // default page size
    expect(detail.body.hasMore).toBe(true);
    expect(detail.body.nextOffset).toBe(50);
    const page2 = await getJson(`/api/sessions/${generated.id}?offset=50&limit=50`);
    expect(page2.body.messages).toHaveLength(10);
    expect(page2.body.hasMore).toBe(false);
    expect(page2.body.nextOffset).toBe(60);
  });

  it('returns message blocks with unified roles', async () => {
    const list = await getJson('/api/sessions?agentId=claude-code');
    const rich = list.body.find((s: any) => s.messageCount === 8)!;
    const detail = await getJson(`/api/sessions/${rich.id}?limit=3`);
    expect(detail.body.totalMessages).toBe(5);
    expect(detail.body.messages[0].role).toBe('user');
    expect(detail.body.messages[1].blocks.map((b: any) => b.type)).toEqual(['thinking', 'text', 'toolCall']);
    expect(detail.body.messages[2].blocks[0]).toMatchObject({ type: 'toolResult', toolName: 'Read' });
  });

  it('returns 400 for a malformed session id and 404 for unknown ids', async () => {
    expect((await getJson('/api/sessions/!!bad!!')).status).toBe(400);
    const missing = enc('claude-code', '-workspace-a', 'does-not-exist.jsonl');
    const res = await getJson(`/api/sessions/${missing}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTruthy();
  });

  it('rejects limit=0 with 400 on the detail endpoint (F-3)', async () => {
    const list = await getJson('/api/sessions?agentId=claude-code');
    const anySession = list.body[0];
    const res = await getJson(`/api/sessions/${anySession.id}?limit=0`);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('limit must be >= 1');
  });

  it('returns 404 for an unknown agent inside a valid id', async () => {
    const id = enc('gemini-cli', 'dir', 'file.jsonl');
    expect((await getJson(`/api/sessions/${id}`)).status).toBe(404);
  });

  it('serves a PI detail through the same endpoint (dirName with dashes)', async () => {
    const list = await getJson('/api/sessions?agentId=pi');
    const rich = list.body.find((s: any) => s.messageCount === 6)!;
    const detail = await getJson(`/api/sessions/${rich.id}?offset=3&limit=2`);
    expect(detail.status).toBe(200);
    expect(detail.body.id).toBe(rich.id); // Review F-2: id round-trips (PI path shape)
    expect(detail.body.messages.map((m: any) => m.blocks[0].type)).toEqual(['bashExecution', 'bashExecution']);
    expect(detail.body.messages[1].blocks[0].isError).toBe(true);
  });
});

describe('static hosting and error semantics', () => {
  // Requirement #5 (AC-F6.1): the placeholder page was replaced by the built
  // React UI, which `npm test` produces before the suite runs.
  it('serves the built Web UI entry page at /', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('AgentViewer');
    expect(html).toContain('/assets/'); // built Vite bundle reference
    expect(html).toContain('id="root"');
  });

  it('404s unknown static paths and traversal attempts', async () => {
    expect((await fetch(`${baseUrl}/no-such-file.js`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/../package.json`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/%2e%2e/package.json`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/..%2f..%2fpackage.json`)).status).toBe(404);
  });

  it('404s unknown endpoints and 405s non-GET methods', async () => {
    expect((await getJson('/api/nope')).status).toBe(404);
    expect((await getJson('/api/sessions/')).status).toBe(404);
    const post = await fetch(`${baseUrl}/api/agents`, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(await post.json()).toEqual({ error: expect.stringContaining('not allowed') });
    const del = await fetch(`${baseUrl}/api/sessions`, { method: 'DELETE' });
    expect(del.status).toBe(405);
  });
});

describe('package layout (AC-B1)', () => {
  it('resolves the static root inside the package', () => {
    expect(getStaticRoot()).toContain(path.join('agent-viewer', 'public'));
    expect(getPackageInfo().name).toBe('agent-viewer');
    expect(getPackageInfo().version).not.toBe('0.0.0');
  });
});

describe('F2 estimation via injected threshold is not exposed through the API', () => {
  it('the default-threshold API never flags normal fixtures as estimated', async () => {
    const { body } = await getJson('/api/sessions?agentId=claude-code');
    const big = body.find((s: any) => s.filePath.endsWith(path.basename(CLAUDE_BIG)));
    expect(big.messageCountEstimated).toBe(false);
    expect(big.messageCount).toBe(40);
  });
});
