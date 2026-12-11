/**
 * Global test setup: keep the suite independent from this sandbox's real
 * agent environment. Individual tests may opt into env relocation by setting
 * the variables themselves (and restoring them afterwards).
 */
import { afterAll, beforeAll } from 'vitest';

const SENSITIVE_ENV = ['PI_CODING_AGENT_SESSION_DIR', 'CODEX_HOME'] as const;

const saved: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const key of SENSITIVE_ENV) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterAll(() => {
  for (const key of SENSITIVE_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});
