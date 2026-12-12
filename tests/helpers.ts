import { cp, mkdtemp, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Root of the checked-in fixtures (mirrors a real $HOME layout). */
export const FIXTURES_HOME = path.resolve(
  path.dirname(fileURLToPath(new URL(import.meta.url))),
  'fixtures',
  'home',
);

/** Well-known fixture file names (relative to the fixture home). */
export const CLAUDE_RICH = '.claude/projects/-workspace-a/11111111-1111-4111-8111-111111111111.jsonl';
export const CLAUDE_HEADER_ONLY = '.claude/projects/-workspace-a/22222222-2222-4222-8222-222222222222.jsonl';
export const CLAUDE_EMPTY = '.claude/projects/-workspace-a/33333333-3333-4333-8333-333333333333.jsonl';
export const CLAUDE_HALF_LINE = '.claude/projects/-workspace-a/44444444-4444-4444-8444-444444444444.jsonl';
export const CLAUDE_NO_CWD = '.claude/projects/-workspace-a/55555555-5555-4555-8555-555555555555.jsonl';
export const CLAUDE_BIG = '.claude/projects/-workspace-a/66666666-6666-4666-8666-666666666666.jsonl';
/** Requirement #5 (AC-F5.1): session carrying XSS injection samples. */
export const CLAUDE_XSS = '.claude/projects/-workspace-xss/99999999-9999-4999-8999-999999999999.jsonl';
export const PI_RICH =
  '.pi/agent/sessions/--workspace-demo--/2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl';
export const PI_EMPTY =
  '.pi/agent/sessions/--workspace-demo--/2026-12-11T10-10-00-000Z_bbbbe45f-2222-4222-8222-222222222222.jsonl';
export const PI_HEADER_ONLY =
  '.pi/agent/sessions/--workspace-demo--/2026-12-11T10-20-00-000Z_cccce45f-3333-4333-8333-333333333333.jsonl';
export const PI_HALF_LINE =
  '.pi/agent/sessions/--workspace-demo--/2026-12-11T10-30-00-000Z_dddde45f-4444-4444-8444-444444444444.jsonl';
export const PI_NO_CWD =
  '.pi/agent/sessions/--workspace--/2026-12-11T11-00-00-000Z_eeeae45f-5555-4555-8555-555555555555.jsonl';
export const CODEX_RICH = '.codex/sessions/2026/12/11/rollout-2026-12-11T10-00-00-aaaa.jsonl';
export const CODEX_CORRUPT = '.codex/sessions/2026/12/11/rollout-corrupt.jsonl';
export const CODEX_EMPTY = '.codex/sessions/2026/12/12/rollout-empty.jsonl';

/**
 * Copy the fixtures into a fresh temp directory with explicit, deterministic
 * mtimes so that `lastModified` ordering in list APIs is stable across runs.
 */
export async function makeTempHome(extraFiles: Record<string, string> = {}): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-viewer-test-'));
  await cp(FIXTURES_HOME, dir, { recursive: true });
  for (const [rel, content] of Object.entries(extraFiles)) {
    const target = path.join(dir, rel);
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  // Deterministic global order (lastModified desc):
  //  claude 1111 > 6666 > 5555 > 4444 > 3333 > 2222 >
  //  codex 12/11 > codex 12/12 >
  //  pi rich > half-line > header-only > empty > --workspace-- > xss (oldest)
  const order: Array<[string, string]> = [
    [CLAUDE_RICH, '2026-12-11T11:00:00.000Z'],
    [CLAUDE_BIG, '2026-12-11T10:50:00.000Z'],
    [CLAUDE_NO_CWD, '2026-12-11T10:40:00.000Z'],
    [CLAUDE_HALF_LINE, '2026-12-11T10:30:00.000Z'],
    [CLAUDE_EMPTY, '2026-12-11T10:20:00.000Z'],
    [CLAUDE_HEADER_ONLY, '2026-12-11T10:10:00.000Z'],
    [CODEX_RICH, '2026-12-11T09:50:00.000Z'],
    [CODEX_EMPTY, '2026-12-11T09:40:00.000Z'],
    [PI_RICH, '2026-12-11T09:30:00.000Z'],
    [PI_HALF_LINE, '2026-12-11T09:20:00.000Z'],
    [PI_HEADER_ONLY, '2026-12-11T09:10:00.000Z'],
    [PI_EMPTY, '2026-12-11T09:05:00.000Z'],
    [PI_NO_CWD, '2026-12-11T09:00:00.000Z'],
    [CLAUDE_XSS, '2026-12-11T08:50:00.000Z'],
  ];
  for (const [rel, iso] of order) {
    const when = new Date(iso);
    await utimes(path.join(dir, rel), when, when);
  }
  // Extra files are pinned *below* every fixture. Without this they would
  // carry the real "now" and outrank the fixtures in `lastModified` order as
  // soon as wall-clock time passes the pinned dates above.
  const extraWhen = new Date('2026-12-10T00:00:00.000Z');
  for (const rel of Object.keys(extraFiles)) {
    await utimes(path.join(dir, rel), extraWhen, extraWhen);
  }
  return dir;
}

export function enc(...parts: Array<string | number>): string {
  return Buffer.from(parts.join(':'), 'utf8').toString('base64url');
}
