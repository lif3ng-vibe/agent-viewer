import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { iterateJsonl } from '../../src/jsonl.js';

async function tempFile(content: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'agent-viewer-jsonl-'));
  const file = path.join(dir, 'sample.jsonl');
  await writeFile(file, content);
  return file;
}

describe('iterateJsonl', () => {
  it('yields each row with its 1-based line number and parsed JSON', async () => {
    const file = await tempFile('{"a":1}\n{"a":2}\n');
    const rows = [];
    for await (const row of iterateJsonl(file)) rows.push(row);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ line: 1, json: { a: 1 } });
    expect(rows[1]).toMatchObject({ line: 2, json: { a: 2 } });
  });

  it('skips empty lines but keeps physical line numbers', async () => {
    const file = await tempFile('{"a":1}\n\n   \n{"a":3}\n');
    const rows = [];
    for await (const row of iterateJsonl(file)) rows.push(row);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.line).toBe(1);
    expect(rows[1]).toMatchObject({ line: 4, json: { a: 3 } });
  });

  it('yields a truncated tail line (agent still writing) with json null and finishes', async () => {
    const file = await tempFile('{"a":1}\n{"a":2}\n{"b":');
    const rows = [];
    for await (const row of iterateJsonl(file)) rows.push(row);
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({ line: 3, json: null });
    expect(rows[2]?.raw).toBe('{"b":');
  });

  it('handles CRLF line endings and files without a trailing newline', async () => {
    const file = await tempFile('{"a":1}\r\n{"a":2}');
    const rows = [];
    for await (const row of iterateJsonl(file)) rows.push(row);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.json).toEqual({ a: 2 });
  });

  it('yields nothing for an empty file', async () => {
    const file = await tempFile('');
    const rows = [];
    for await (const row of iterateJsonl(file)) rows.push(row);
    expect(rows).toHaveLength(0);
  });
});

describe('early termination (sampling pattern)', () => {
  it('can stop consuming the iterator early', async () => {
    const file = await tempFile('{"a":1}\n{"a":2}\n{"a":3}\n');
    const rows = [];
    for await (const row of iterateJsonl(file)) {
      rows.push(row);
      if (rows.length >= 2) break;
    }
    expect(rows).toHaveLength(2);
    expect(rows[1]?.json).toEqual({ a: 2 });
  });
});
