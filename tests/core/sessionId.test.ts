import { describe, expect, it } from 'vitest';

import { decodeSessionId, encodeSessionId } from '../../src/sessionId.js';

describe('sessionId encoding', () => {
  it('round-trips a simple triple', () => {
    const id = encodeSessionId('claude-code', '-workspace-a', 'abc.jsonl');
    expect(id).not.toContain('=');
    expect(decodeSessionId(id)).toEqual({
      agentId: 'claude-code',
      dirName: '-workspace-a',
      fileName: 'abc.jsonl',
    });
  });

  it('round-trips a Codex date dirName containing slashes', () => {
    const id = encodeSessionId('codex', '2026/12/11', 'rollout-x.jsonl');
    expect(decodeSessionId(id)).toEqual({
      agentId: 'codex',
      dirName: '2026/12/11',
      fileName: 'rollout-x.jsonl',
    });
  });

  it('round-trips a fileName that itself contains colons (D5)', () => {
    const id = encodeSessionId('pi', '--workspace--', '2026-12-11T10:00:00Z_uuid.jsonl');
    expect(decodeSessionId(id)).toEqual({
      agentId: 'pi',
      dirName: '--workspace--',
      fileName: '2026-12-11T10:00:00Z_uuid.jsonl',
    });
  });

  it('produces URL-safe output only', () => {
    const id = encodeSessionId('claude-code', '../-workspace-a/../x', 'a:b:c.jsonl');
    expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('rejects strings that are not base64url', () => {
    expect(decodeSessionId('!!not-base64!!')).toBeNull();
    expect(decodeSessionId('')).toBeNull();
    expect(decodeSessionId('abc$def')).toBeNull();
  });

  it('rejects payloads without the two separators', () => {
    const id = Buffer.from('only-agent', 'utf8').toString('base64url');
    expect(decodeSessionId(id)).toBeNull();
    const id2 = Buffer.from('agent:dirOnly', 'utf8').toString('base64url');
    expect(decodeSessionId(id2)).toBeNull();
  });

  it('rejects payloads with an empty agent or fileName', () => {
    const noAgent = Buffer.from(':dir:file.jsonl', 'utf8').toString('base64url');
    expect(decodeSessionId(noAgent)).toBeNull();
    const noFile = Buffer.from('agent:dir:', 'utf8').toString('base64url');
    expect(decodeSessionId(noFile)).toBeNull();
  });

  it('a tampered id never decodes back to the original triple', () => {
    const id = encodeSessionId('claude-code', '-workspace-a', 'abc.jsonl');
    for (const suffix of ['A', 'AA', 'x', '_']) {
      const tampered = id.slice(0, -1) + (id.endsWith(suffix) ? 'B' : suffix);
      if (tampered === id) continue;
      const decoded = decodeSessionId(tampered);
      if (decoded === null) continue; // rejected outright is fine
      const joined = `${decoded.agentId}:${decoded.dirName}:${decoded.fileName}`;
      expect(joined).not.toBe('claude-code:-workspace-a:abc.jsonl');
    }
  });
});
