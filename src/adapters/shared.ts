import { SUMMARY_MAX_CHARS, BIG_FILE_SAMPLE_LINES } from '../config.js';
import { iterateJsonl } from '../jsonl.js';

/**
 * Verdict of the per-row classifier. Returning `undefined` means "whitelist
 * ignore" (metadata row, unknown row type, filtered role, ...).
 */
export interface ClassifiedRow {
  /** Row counts toward `messageCount` (a displayed raw message row). */
  display?: boolean;
  /** Parsed JSON that the adapter cannot make sense of at all (Codex skip rule). */
  uninterpretable?: boolean;
  /** Set when this row is the first user text message (summary source). */
  summaryText?: string;
  /** Working-directory hint carried by the row (header or display row). */
  cwd?: string;
  /** Display timestamp (ISO) of the row. */
  timestamp?: string;
  /** Header/meta timestamp (ISO) that takes priority for `startTime` (Codex). */
  metaTimestamp?: string;
  /** F4: session display name (PI `session_info`). */
  displayName?: string;
}

export type RowClassifier = (json: Record<string, unknown>, line: number) => ClassifiedRow | undefined;

export interface ScanResult {
  messageCount: number;
  messageCountEstimated: boolean;
  summary: string;
  /** First cwd seen in row order (exact working dir), or null. */
  cwd: string | null;
  /** `metaTimestamp ?? firstDisplayTimestamp`; empty string when neither exists. */
  startTime: string;
  displayName?: string;
  /** Rows that could not be interpreted (broken JSON or unrecognized shape). */
  uninterpretableLines: number;
}

/**
 * Single streaming pass over one session file (F2, r2 §8.1 "单次流式扫描"):
 *
 *  - file ≤ threshold: every line is classified; display rows are counted and
 *    the first user text row becomes the summary (truncated to 100 chars,
 *    Q7). After the summary has been captured the loop keeps counting but no
 *    longer extracts content.
 *  - file > threshold: only the first `BIG_FILE_SAMPLE_LINES` lines are read;
 *    `messageCount` is estimated from the sampled average line size and the
 *    sampled display-row ratio, and `messageCountEstimated` is set to true.
 */
export async function scanSessionFile(
  filePath: string,
  fileSize: number,
  threshold: number,
  classify: RowClassifier,
): Promise<ScanResult> {
  const big = fileSize > threshold;

  let messageCount = 0;
  let summary: string | null = null;
  let cwd: string | null = null;
  let firstDisplayTimestamp: string | null = null;
  let metaTimestamp: string | null = null;
  let displayName: string | undefined;
  let uninterpretableLines = 0;

  // Sampling state for the estimation path.
  let sampledLines = 0;
  let sampledBytes = 0;
  let sampledDisplay = 0;
  const sampling = big;

  for await (const row of iterateJsonl(filePath)) {
    if (sampling) {
      if (sampledLines >= BIG_FILE_SAMPLE_LINES) break; // stop reading the big file
      sampledLines += 1;
      sampledBytes += Buffer.byteLength(row.raw, 'utf8');
    }

    const json = row.json;
    if (json === null || typeof json !== 'object') {
      // Broken / half line (F7): never fatal. Counted as uninterpretable so
      // the Codex skip rule can act on it; harmless for the other agents.
      uninterpretableLines += 1;
      if (sampling) break; // a broken tail line ends the sample window
      continue;
    }

    const verdict = classify(json as Record<string, unknown>, row.line);
    if (!verdict) continue;

    if (verdict.uninterpretable) uninterpretableLines += 1;
    if (verdict.cwd && cwd === null) cwd = verdict.cwd;
    if (verdict.metaTimestamp && metaTimestamp === null) metaTimestamp = verdict.metaTimestamp;
    if (verdict.displayName && displayName === undefined) displayName = verdict.displayName;
    if (verdict.timestamp && firstDisplayTimestamp === null) firstDisplayTimestamp = verdict.timestamp;

    if (verdict.display) {
      messageCount += 1;
      if (sampling) sampledDisplay += 1;
      if (summary === null && verdict.summaryText) summary = truncateSummary(verdict.summaryText);
    }
  }

  if (big && sampledLines > 0 && sampledBytes > 0) {
    const avgLineBytes = sampledBytes / sampledLines;
    const displayRatio = sampledDisplay / sampledLines;
    messageCount = Math.max(0, Math.round((fileSize / avgLineBytes) * displayRatio));
  }

  return {
    messageCount,
    messageCountEstimated: big,
    summary: summary ?? '',
    cwd,
    startTime: metaTimestamp ?? firstDisplayTimestamp ?? '',
    displayName,
    uninterpretableLines,
  };
}

/** Truncate the summary to the first 100 characters (code points, Q7). */
export function truncateSummary(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= SUMMARY_MAX_CHARS) return text;
  return chars.slice(0, SUMMARY_MAX_CHARS).join('');
}

/** Concatenate the `text` field of all `{type:'text'}` blocks of an array. */
export function concatTextBlocks(blocks: unknown): string | undefined {
  if (!Array.isArray(blocks)) return undefined;
  const parts: string[] = [];
  for (const block of blocks) {
    if (
      block &&
      typeof block === 'object' &&
      (block as Record<string, unknown>).type === 'text' &&
      typeof (block as Record<string, unknown>).text === 'string'
    ) {
      parts.push((block as Record<string, unknown>).text as string);
    }
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

/**
 * Claude Code directory-name fallback decode (`-` stands for `/` or `.`).
 * The result is inherently ambiguous and marked with workingDirEstimated.
 */
export function decodeClaudeCodeDirName(dirName: string): string {
  const decoded = dirName.replace(/-/g, '/');
  return decoded.startsWith('/') ? decoded : `/${decoded}`;
}

/**
 * PI directory-name fallback decode (r2 §6.3.1): strip the `--` markers,
 * then `-` becomes `/`.
 */
export function decodePiDirName(dirName: string): string {
  const inner = dirName.replace(/^--/, '').replace(/--$/, '');
  const decoded = inner.replace(/-/g, '/');
  return decoded.startsWith('/') ? decoded : `/${decoded}`;
}

export function isoOrNull(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
