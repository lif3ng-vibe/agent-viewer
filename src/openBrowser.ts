import { spawn } from 'node:child_process';

/**
 * Best-effort browser opener (review fix F6 + decision D1): never throws,
 * never exits — when no browser can be opened (headless SSH/Docker/CI, or the
 * command is missing) the caller just prints the URL instead.
 *
 * Linux requires a graphical session (DISPLAY or WAYLAND_DISPLAY) AND
 * `xdg-open`; macOS uses `open`; Windows uses `cmd /c start`.
 */
export async function openBrowser(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  let command: string;
  let args: string[];
  if (platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (platform === 'win32') {
    command = 'cmd';
    args = ['/c', 'start', '', url];
  } else {
    const hasGraphics = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
    if (!hasGraphics) return false;
    command = 'xdg-open';
    args = [url];
  }

  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: 'ignore', detached: true });
      child.once('error', () => resolve(false));
      child.once('spawn', () => {
        child.unref();
        resolve(true);
      });
    } catch {
      resolve(false);
    }
  });
}
