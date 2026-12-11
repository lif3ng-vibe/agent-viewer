import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

export interface JsonlRow {
  /** 1-based physical line number in the file. */
  line: number;
  /** The raw line (without the trailing newline). */
  raw: string;
  /** Parsed JSON, or null when the line is broken / truncated (F7). */
  json: unknown | null;
}

/**
 * Stream a JSONL file line by line without loading the whole file.
 *
 * Robustness (F7): an agent that is currently writing may leave the last line
 * incomplete; `JSON.parse` fails for it, so it is yielded with `json: null`
 * and the caller simply skips it. Empty lines are skipped as well.
 */
export async function* iterateJsonl(filePath: string): AsyncGenerator<JsonlRow, void, unknown> {
  const stream = createReadStream(filePath, { encoding: 'utf8' });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    let n = 0;
    for await (const raw of rl) {
      const line = ++n;
      if (raw.trim() === '') continue;
      let json: unknown = null;
      try {
        json = JSON.parse(raw);
      } catch {
        json = null; // half line / damaged row: caller decides what to do
      }
      yield { line, raw, json };
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}
