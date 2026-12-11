import path from 'node:path';

/**
 * Path validation for session references (docs/design.md §9, review fix F13,
 * refined by implement design D6 to admit Codex date directories like
 * `2026/12/11`).
 *
 * Rules:
 *  - `fileName` must be a pure basename: no path separators, no `.`/`..`, no NUL.
 *  - `dirName` may contain internal separators (Codex date dirs) but must not
 *    be absolute, contain NUL, or contain any `..` segment.
 *  - The authoritative check is `path.resolve` + prefix match against the
 *    resolved root (F13 step 2/3) — never a raw string prefix check.
 *
 * Returns the resolved absolute path, or null when the request must be
 * rejected.
 */
export function resolveSessionPath(
  root: string,
  dirName: string,
  fileName: string,
): string | null {
  if (typeof dirName !== 'string' || typeof fileName !== 'string') return null;
  if (!fileName || fileName.includes('\0')) return null;
  // A session file is always a pure basename; reject any separator explicitly
  // so the check is identical on POSIX and Windows (`\` is a separator there).
  if (fileName.includes('/') || fileName.includes('\\')) return null;
  if (path.basename(fileName) !== fileName || fileName === '.' || fileName === '..') return null;
  if (dirName.includes('\0') || path.isAbsolute(dirName)) return null;
  // dirName may contain internal `/` separators (Codex date dirs) but never
  // `\`: no adapter produces one, and on Windows it is a path separator, so
  // rejecting it keeps POSIX and Windows behaviour identical.
  if (dirName.includes('\\')) return null;
  if (dirName.split('/').includes('..')) return null;

  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, dirName, fileName);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) return null;
  return resolved;
}
