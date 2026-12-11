import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Locate the package root by walking up from a module file until a
 * `package.json` is found. Works for the bundled `dist/cli.js`, for source
 * runs and for an unpacked npm tarball alike.
 */
export function findPackageRoot(startFile: string): string | null {
  let dir = path.dirname(path.resolve(startFile));
  for (let i = 0; i < 32; i++) {
    if (existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

function thisModuleFile(): string {
  // `import.meta.url` survives tsup bundling (ESM output).
  return fileURLToPath(import.meta.url);
}

export function getPackageRoot(): string | null {
  return findPackageRoot(thisModuleFile());
}

export interface PackageInfo {
  name: string;
  version: string;
}

let cachedInfo: PackageInfo | null = null;

export function getPackageInfo(): PackageInfo {
  if (cachedInfo) return cachedInfo;
  const fallback: PackageInfo = { name: 'agent-viewer', version: '0.0.0' };
  try {
    const root = getPackageRoot();
    if (!root) return fallback;
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as Record<string, unknown>;
    cachedInfo = {
      name: typeof pkg.name === 'string' ? pkg.name : fallback.name,
      version: typeof pkg.version === 'string' ? pkg.version : fallback.version,
    };
    return cachedInfo;
  } catch {
    return fallback;
  }
}

/** Directory that holds the Web UI static assets (`public/`). */
export function getStaticRoot(): string | null {
  const root = getPackageRoot();
  return root ? path.join(root, 'public') : null;
}
