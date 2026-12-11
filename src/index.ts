/**
 * Library entry (D14): exports the unified data model, the provider and the
 * adapter contracts. The CLI (`bin`) is `dist/cli.js`; this module is for
 * programmatic consumption.
 */
export type {
  AgentInfo,
  MessageBlock,
  SessionDetail,
  SessionMessage,
  SessionProvider,
  SessionSummary,
} from './models.js';

export { createLocalProvider, LocalProvider } from './provider/index.js';
export type { ScannerOptions } from './provider/index.js';

export type { AgentAdapter, ScanContext, ScanWarning, SessionDetailRequest } from './adapters/types.js';
export { adapters, getAdapter } from './registry.js';
export { ClaudeCodeAdapter } from './adapters/claudeCode.js';
export { CodexAdapter } from './adapters/codex.js';
export { PiAdapter } from './adapters/pi.js';
export { Scanner } from './scanner.js';
export { encodeSessionId, decodeSessionId } from './sessionId.js';
export { resolveSessionPath } from './pathGuard.js';
