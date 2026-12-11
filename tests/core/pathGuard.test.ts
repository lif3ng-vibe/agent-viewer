import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { resolveSessionPath } from '../../src/pathGuard.js';

const ROOT = path.resolve('/tmp/agent-viewer-guard/home');

describe('resolveSessionPath (F13 + D6)', () => {
  it('accepts a plain session file', () => {
    expect(resolveSessionPath(ROOT, '-workspace-a', 'session.jsonl')).toBe(
      path.resolve(ROOT, '-workspace-a', 'session.jsonl'),
    );
  });

  it('accepts a Codex date dirName with internal separators (D6)', () => {
    expect(resolveSessionPath(ROOT, '2026/12/11', 'rollout-x.jsonl')).toBe(
      path.resolve(ROOT, '2026/12/11', 'rollout-x.jsonl'),
    );
  });

  it('accepts an empty dirName', () => {
    expect(resolveSessionPath(ROOT, '', 'session.jsonl')).toBe(path.resolve(ROOT, 'session.jsonl'));
  });

  it('rejects ../ in fileName', () => {
    expect(resolveSessionPath(ROOT, '-workspace-a', '../secret.txt')).toBeNull();
  });

  it('rejects .. as fileName', () => {
    expect(resolveSessionPath(ROOT, '-workspace-a', '..')).toBeNull();
    expect(resolveSessionPath(ROOT, '-workspace-a', '.')).toBeNull();
  });

  it('rejects path separators in fileName', () => {
    expect(resolveSessionPath(ROOT, '-workspace-a', 'sub/dir.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, '-workspace-a', 'sub\\dir.jsonl')).toBeNull();
  });

  it('rejects .. inside dirName (hidden or not)', () => {
    expect(resolveSessionPath(ROOT, '..', 'session.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, 'a/../..', 'session.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, 'a\\..\\..\\b', 'session.jsonl')).toBeNull();
  });

  it('rejects absolute dirName', () => {
    expect(resolveSessionPath(ROOT, '/etc', 'passwd')).toBeNull();
    expect(resolveSessionPath(ROOT, 'C:\\Windows', 'system.ini')).toBeNull();
  });

  it('rejects escape attempts that resolve outside the root', () => {
    expect(resolveSessionPath(ROOT, '-workspace-a/../../..', 'session.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, 'a/../../..', 'session.jsonl')).toBeNull();
  });

  it('keeps look-alike segments that do not escape inside the root', () => {
    // `....` is a legitimate directory name, not a parent reference.
    expect(resolveSessionPath(ROOT, '....//....//etc', 'passwd')).toBe(
      path.resolve(ROOT, '....', '....', 'etc', 'passwd'),
    );
  });

  it('rejects NUL bytes and empty fileName', () => {
    expect(resolveSessionPath(ROOT, 'dir', 'a\0b.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, 'dir\0', 'a.jsonl')).toBeNull();
    expect(resolveSessionPath(ROOT, 'dir', '')).toBeNull();
  });

  it('rejects non-string input', () => {
    expect(resolveSessionPath(ROOT, undefined as unknown as string, 'a.jsonl')).toBeNull();
  });
});
