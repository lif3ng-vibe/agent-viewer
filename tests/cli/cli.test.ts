import { spawn, type ChildProcess } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { FIXTURES_HOME } from '../helpers.js';

const CLI_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'dist',
  'cli.js',
);

function spawnCli(args: string[]) {
  // Strip env relocations so the child scans the given --home only.
  const env = { ...process.env };
  delete env.PI_CODING_AGENT_SESSION_DIR;
  delete env.CODEX_HOME;
  return spawn(process.execPath, [CLI_PATH, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
}

interface CliRun {
  state: { stdout: string; stderr: string };
  done: Promise<number | null>;
}

function collect(child: ChildProcess): CliRun {
  const state = { stdout: '', stderr: '' };
  child.stdout?.on('data', (chunk) => (state.stdout += String(chunk)));
  child.stderr?.on('data', (chunk) => (state.stderr += String(chunk)));
  const done = new Promise<number | null>((resolve) => {
    child.on('close', (code) => resolve(code));
    child.on('error', () => resolve(-1));
  });
  return { state, done };
}

async function waitForUrlAsync(state: { stdout: string }, timeoutMs = 15000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const match = /URL: (http:\/\/127\.0\.0\.1:\d+)/.exec(state.stdout);
    if (match) return match[1]!;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no URL printed within ${timeoutMs}ms; stdout was: ${JSON.stringify(state.stdout)}`);
}

/**
 * Review F-1: the scan summary is written by a background pre-warm (D10) and
 * is NOT synchronized with /api/health, so asserting it right after the URL
 * appears races the scan under load. Wait (bounded) for the last expected
 * summary line instead — agent summaries are written in one synchronous
 * callback in alphabetical order, so `pi:` implies the others were written.
 */
async function waitForStdout(
  state: { stdout: string },
  pattern: RegExp,
  timeoutMs = 15000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pattern.test(state.stdout)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    `stdout did not match ${pattern} within ${timeoutMs}ms; stdout was: ${JSON.stringify(state.stdout)}`,
  );
}

async function kill(child: ChildProcess): Promise<void> {
  child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 150));
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
}

describe('CLI arguments (AC-B11)', () => {
  it('prints the version and exits 0', async () => {
    const child = spawnCli(['--version']);
    const { state, done } = collect(child);
    expect(await done).toBe(0);
    expect(state.stdout).toMatch(/^agent-viewer v\d+\.\d+\.\d+\n$/);
  });

  it('prints help and exits 0', async () => {
    const child = spawnCli(['--help']);
    const { state, done } = collect(child);
    expect(await done).toBe(0);
    for (const flag of ['--port', '--no-browser', '--home', '--version']) {
      expect(state.stdout).toContain(flag);
    }
  });

  it('rejects unknown arguments with exit code 1', async () => {
    const child = spawnCli(['--bogus']);
    const { state, done } = collect(child);
    expect(await done).toBe(1);
    expect(state.stderr).toContain('bogus');
  });

  it('rejects a non-numeric --port with exit code 1', async () => {
    const child = spawnCli(['--port', 'abc']);
    const { state, done } = collect(child);
    expect(await done).toBe(1);
    expect(state.stderr).toContain('--port');
  });
});

describe('CLI server startup (AC-B11 / headless fallback F6)', () => {
  it('starts on an ephemeral port, serves the API and prints the URL', async () => {
    // No --no-browser here: this exercises the headless degradation path (F6),
    // where the browser cannot be opened and the URL is printed instead.
    const child = spawnCli(['--port', '0', '--home', FIXTURES_HOME]);
    const { state, done } = collect(child);
    try {
      const url = await waitForUrlAsync(state);
      const health = await fetch(`${url}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ status: 'ok' });

      expect(state.stdout).toContain('Browser: not available (headless) — open the URL manually');
      // Background scan summary (see waitForStdout — bounded wait, no race).
      await waitForStdout(state, /pi: \d+ session\(s\)/);
      expect(state.stdout).toContain('claude-code: 7 session(s)'); // 6 fixtures + XSS sample
      expect(state.stdout).toContain('codex: 2 session(s)');
      expect(state.stdout).toContain('pi: 5 session(s)');
      const agents = (await (await fetch(`${url}/api/agents`)).json()) as Array<{ id: string }>;
      expect(agents.map((a) => a.id)).toEqual(['claude-code', 'codex', 'pi']);
    } finally {
      await kill(child);
      await done;
    }
  }, 25000);

  it('falls back to an ephemeral port when the preferred port is busy (D11)', async () => {
    const blocker = createNetServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const busyPort = (blocker.address() as { port: number }).port;

    const child = spawnCli(['--no-browser', '--port', String(busyPort), '--home', FIXTURES_HOME]);
    const { state, done } = collect(child);
    try {
      const url = await waitForUrlAsync(state);
      const port = Number(new URL(url).port);
      expect(port).not.toBe(busyPort);
      expect(port).toBeGreaterThan(0);
      expect(state.stdout).toContain(`port ${busyPort} was in use`);
      const health = await fetch(`${url}/api/health`);
      expect(health.status).toBe(200);
    } finally {
      await kill(child);
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
      await done;
    }
  }, 30000);
});
