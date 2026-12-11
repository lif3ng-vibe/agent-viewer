import type { AgentAdapter } from './adapters/types.js';
import { ClaudeCodeAdapter } from './adapters/claudeCode.js';
import { CodexAdapter } from './adapters/codex.js';
import { PiAdapter } from './adapters/pi.js';

/**
 * Adapter registry (docs/design.md §5.2 r2): adding a new agent means
 * implementing `AgentAdapter` and adding exactly one line here — no other
 * module needs to change.
 */
export const adapters: AgentAdapter[] = [
  new ClaudeCodeAdapter(),
  new CodexAdapter(),
  new PiAdapter(),
  // new GeminiCliAdapter(), // future agents register here
];

export function getAdapter(id: string): AgentAdapter | undefined {
  return adapters.find((adapter) => adapter.id === id);
}
