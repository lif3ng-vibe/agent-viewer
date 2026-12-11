import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, NetworkError, ParseError } from './errors';
import { buildSessionsQuery, getSessionDetail, getHealth, listAgents, listSessions } from './api';

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(jsonResponse(200, []));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listAgents (FR-1)', () => {
  it('parses the AgentInfo contract', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, [
        { id: 'claude-code', name: 'Claude Code', sessionRootPath: '/h/.claude/projects', detected: true, sessionCount: 3 },
        { id: 'pi', name: 'PI', sessionRootPath: '/h/.pi/agent/sessions', detected: true },
      ]),
    );
    const agents = await listAgents();
    expect(agents).toHaveLength(2);
    expect(agents[0]?.sessionCount).toBe(3);
    expect(agents[1]?.sessionCount).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/agents', expect.objectContaining({ headers: { Accept: 'application/json' } }));
  });

  it('throws ParseError for a non-array or malformed body (FR-4 解析失败)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { agents: [] }));
    await expect(listAgents()).rejects.toBeInstanceOf(ParseError);

    fetchMock.mockResolvedValue(jsonResponse(200, [{ name: 'missing id' }]));
    await expect(listAgents()).rejects.toThrow(/缺少字段/);
  });
});

describe('listSessions (FR-2)', () => {
  it('requests the built query and returns validated summaries', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, [
        {
          id: 'aWQ=',
          agentId: 'pi',
          agentName: 'PI',
          dirName: '--workspace-demo--',
          workingDir: '/workspace/demo',
          filePath: '/f.jsonl',
          fileSize: 10,
          startTime: '2026-12-11T10:00:00.000Z',
          lastModified: '2026-12-11T10:00:00.000Z',
          messageCount: 6,
          messageCountEstimated: false,
          displayName: 'Demo',
          summary: 'list the files',
        },
      ]),
    );
    const sessions = await listSessions({ agentId: 'pi', offset: 0, limit: 100 });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.displayName).toBe('Demo');
    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url.startsWith('/api/sessions?')).toBe(true);
    expect(new URLSearchParams(url.slice('/api/sessions?'.length)).get('limit')).toBe('100');
  });

  it('throws ApiError carrying the server message for 4xx/5xx', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { error: 'agent "gemini-cli" was not detected' }));
    const err = await listSessions({ agentId: 'gemini-cli', offset: 0, limit: 10 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).message).toContain('gemini-cli');
  });

  it('falls back to a status-based message when the error body is unusable', async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, 'boom'));
    const err = await listSessions({ offset: 0, limit: 10 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toContain('500');
  });

  it('throws ParseError when the body is not valid JSON at all', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    } as unknown as Response);
    await expect(listSessions({ offset: 0, limit: 10 })).rejects.toBeInstanceOf(ParseError);
  });

  it('classifies network failures as NetworkError (服务不可达)', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(listSessions({ offset: 0, limit: 10 })).rejects.toBeInstanceOf(NetworkError);
  });

  it('never emits limit below 1 (F-3)', async () => {
    await listSessions({ offset: 5, limit: 1 });
    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url).toBe(`/api/sessions?${buildSessionsQuery({ offset: 5, limit: 1 })}`);
  });
});

describe('getSessionDetail (FR-3)', () => {
  const DETAIL = {
    id: 'aWQ',
    agentId: 'claude-code',
    workingDir: '/workspace/a',
    startTime: '',
    totalMessages: 3,
    messages: [{ id: 'm1', role: 'user', timestamp: '', blocks: [{ type: 'text', text: 'hi' }] }],
    hasMore: false,
    nextOffset: 3,
  };

  it('parses the SessionDetail contract', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, DETAIL));
    const detail = await getSessionDetail('aWQ', { offset: 0, limit: 50 });
    expect(detail.totalMessages).toBe(3);
    expect(detail.messages[0]?.blocks[0]?.type).toBe('text');
    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url).toBe('/api/sessions/aWQ?offset=0&limit=50');
  });

  it('tolerates unknown roles and unknown block kinds (AC-3.4)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        id: 'x',
        agentId: 'pi',
        workingDir: '/w',
        startTime: '',
        totalMessages: 1,
        messages: [{ id: 'm1', role: 'moderator', timestamp: '', blocks: [{ type: 'hologram', brightness: 1 }] }],
        hasMore: false,
        nextOffset: 1,
      }),
    );
    const detail = await getSessionDetail('x', { offset: 0, limit: 50 });
    expect(detail.messages[0]?.role).toBe('moderator');
    expect(detail.messages[0]?.blocks[0]?.type).toBe('hologram');
  });

  it('throws ParseError when required detail fields are missing', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 'x', messages: [] }));
    await expect(getSessionDetail('x', { offset: 0, limit: 50 })).rejects.toThrow(/缺少字段/);
  });

  it('encodes the session id into the path', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, DETAIL));
    await getSessionDetail('a/b c', { offset: 0, limit: 50 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/sessions/a%2Fb%20c?offset=0&limit=50');
  });
});

describe('getHealth', () => {
  it('parses the health payload', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { status: 'ok', version: '0.1.0', pid: 7 }));
    const health = await getHealth();
    expect(health.status).toBe('ok');
    expect(health.version).toBe('0.1.0');
  });
});
