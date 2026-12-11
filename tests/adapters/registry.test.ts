import { describe, expect, it } from 'vitest';

import { adapters, getAdapter } from '../../src/registry.js';
import { ClaudeCodeAdapter } from '../../src/adapters/claudeCode.js';
import { PiAdapter } from '../../src/adapters/pi.js';

describe('adapter registry (AC-B3)', () => {
  it('registers exactly the three v1 agents', () => {
    expect(adapters.map((a) => a.id)).toEqual(['claude-code', 'codex', 'pi']);
    expect(adapters.map((a) => a.name)).toEqual(['Claude Code', 'Codex CLI', 'PI']);
  });

  it('resolves adapters by id', () => {
    expect(getAdapter('claude-code')).toBeInstanceOf(ClaudeCodeAdapter);
    expect(getAdapter('pi')).toBeInstanceOf(PiAdapter);
    expect(getAdapter('codex')?.experimental).toBe(true);
  });

  it('returns undefined for unknown ids', () => {
    expect(getAdapter('gemini-cli')).toBeUndefined();
    expect(getAdapter('')).toBeUndefined();
  });

  it('exposes the AgentAdapter surface needed to add a new agent', () => {
    for (const adapter of adapters) {
      expect(typeof adapter.getSessionRoot).toBe('function');
      expect(typeof adapter.detect).toBe('function');
      expect(typeof adapter.listSessions).toBe('function');
      expect(typeof adapter.getSessionDetail).toBe('function');
    }
  });
});
