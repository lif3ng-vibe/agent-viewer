/**
 * Directory filter options, merged from the sessions already loaded for the
 * current agent scope (requirement §8.3 — there is no directory endpoint).
 */
import type { SessionSummary } from './types';

export interface DirectoryOption {
  dirName: string;
  /** Readable path shown as the option label (first-seen wins on conflicts). */
  workingDir: string;
  workingDirEstimated: boolean;
  /** How many of the loaded sessions live in this directory. */
  count: number;
}

/** "全部目录" reset entry always sorts ahead of the merged options. */
export function collectDirectoryOptions(sessions: readonly SessionSummary[]): DirectoryOption[] {
  const byDirName = new Map<string, DirectoryOption>();
  for (const session of sessions) {
    const existing = byDirName.get(session.dirName);
    if (existing) {
      existing.count += 1;
      continue;
    }
    byDirName.set(session.dirName, {
      dirName: session.dirName,
      workingDir: session.workingDir,
      workingDirEstimated: session.workingDirEstimated === true,
      count: 1,
    });
  }
  return [...byDirName.values()].sort(
    (a, b) => b.count - a.count || a.workingDir.localeCompare(b.workingDir) || a.dirName.localeCompare(b.dirName),
  );
}
