import { describe, expect, it } from 'vitest';

import { listHash, parseHash, sessionHash } from './routes';

describe('parseHash', () => {
  it('parses the bare list route', () => {
    expect(parseHash('#/')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
    expect(parseHash('')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
    expect(parseHash('#')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
  });

  it('parses list filters (AC-2.3)', () => {
    expect(parseHash('#/?agentId=pi&q=demo')).toEqual({ view: 'list', agentId: 'pi', dirName: null, q: 'demo' });
  });

  it('decodes dirNames containing slashes (codex, K5)', () => {
    const route = parseHash(`#/${listHash({ agentId: 'codex', dirName: '2026/12/11', q: '' }).slice(1)}`);
    expect(route.view === 'list' && route.dirName).toBe('2026/12/11');
  });

  it('parses a session route with its carried filters (design D3)', () => {
    const hash = `#${sessionHash('aGVsbG8=', { agentId: 'pi', dirName: '--workspace-demo--', q: '列表' })}`;
    expect(parseHash(hash)).toEqual({
      view: 'session',
      sessionId: 'aGVsbG8=',
      agentId: 'pi',
      dirName: '--workspace-demo--',
      q: '列表',
    });
  });

  it('falls back to the list view on garbage paths', () => {
    expect(parseHash('#/nope/nope')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
    expect(parseHash('#/session/')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
  });

  it('normalizes empty filter values to null', () => {
    expect(parseHash('#/?agentId=&q=')).toEqual({ view: 'list', agentId: null, dirName: null, q: '' });
  });
});

describe('serialization round trips', () => {
  it('listHash omits absent filters and keeps present ones', () => {
    expect(listHash({ agentId: null, dirName: null, q: '' })).toBe('/');
    expect(listHash({ agentId: 'pi', dirName: null, q: '' })).toBe('/?agentId=pi');
    expect(listHash({ agentId: null, dirName: null, q: '关键字' })).toBe(
      `/?${new URLSearchParams({ q: '关键字' }).toString()}`,
    );
  });

  it('sessionHash encodes the id and round-trips', () => {
    const id = 'claude-code:-workspace-a:session.jsonl';
    const hash = sessionHash(id, { agentId: null, dirName: null, q: '' });
    expect(hash.startsWith('/session/')).toBe(true);
    expect(parseHash(`#${hash}`)).toMatchObject({ view: 'session', sessionId: id });
  });

  it('special characters survive the round trip', () => {
    for (const id of ['a=b&c', 'ü 允许中文', 'a%2Fb', 'a+b']) {
      expect(parseHash(`#${sessionHash(id, { agentId: null, dirName: null, q: '' })}`).view === 'session').toBe(true);
      const route = parseHash(`#${sessionHash(id, { agentId: null, dirName: null, q: '' })}`);
      if (route.view === 'session') expect(route.sessionId).toBe(id);
    }
  });
});
