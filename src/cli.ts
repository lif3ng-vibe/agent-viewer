#!/usr/bin/env node
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';

import { BIND_HOST, DEFAULT_PORT } from './config.js';
import { createAppServer, listenOnLocalhost } from './server/httpServer.js';
import { createLocalProvider } from './provider/index.js';
import { openBrowser } from './openBrowser.js';
import { getPackageInfo } from './packageInfo.js';

export interface CliOptions {
  port: number;
  noBrowser: boolean;
  home: string;
  version: boolean;
  help: boolean;
}

const HELP_TEXT = `agent-viewer — browse local AI coding agent sessions (Claude Code, Codex, PI)

Usage:
  agent-viewer [options]

Options:
  --port <n>       TCP port to listen on (default ${DEFAULT_PORT}; falls back to an
                   ephemeral port when occupied; 0 = always ephemeral)
  --no-browser     do not open a browser window automatically
  --home <dir>     home directory to scan for agent sessions (default: OS home)
  --version        print the version and exit
  --help           show this help

The server binds to ${BIND_HOST} only and is strictly read-only.`;

export function parseCliOptions(argv: string[]): { options: CliOptions } | { error: string } {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        port: { type: 'string', short: 'p' },
        'no-browser': { type: 'boolean', default: false },
        home: { type: 'string' },
        version: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      allowPositionals: false,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }

  const values = parsed.values;
  let port = DEFAULT_PORT;
  if (values.port !== undefined) {
    const value = Number(values.port);
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      return { error: `--port must be an integer between 0 and 65535, got "${values.port}"` };
    }
    port = value;
  }
  return {
    options: {
      port,
      noBrowser: values['no-browser'] === true,
      home: values.home ?? '',
      version: values.version === true,
      help: values.help === true,
    },
  };
}

/** CLI entry point. Returns a process exit code (the running server keeps the loop alive). */
export async function main(
  argv: string[],
  out: NodeJS.WritableStream = process.stdout,
): Promise<number> {
  const parsed = parseCliOptions(argv);
  if ('error' in parsed) {
    process.stderr.write(`agent-viewer: ${parsed.error}\n\n${HELP_TEXT}\n`);
    return 1;
  }
  const { options } = parsed;
  const pkg = getPackageInfo();

  if (options.version) {
    out.write(`${pkg.name} v${pkg.version}\n`);
    return 0;
  }
  if (options.help) {
    out.write(`${HELP_TEXT}\n`);
    return 0;
  }

  const home = options.home || homedir();
  const provider = createLocalProvider({ home });
  const server = createAppServer({ provider, version: pkg.version });

  const { port, fellBack } = await listenOnLocalhost(server, options.port);
  const url = `http://${BIND_HOST}:${port}`;

  out.write(`AgentViewer v${pkg.version}\n`);
  out.write(`  URL: ${url}\n`);
  out.write(`  Home: ${home}\n`);
  out.write(`  Scanning agents...\n`);

  if (fellBack) {
    out.write(`  Note: port ${options.port} was in use, using ${port} instead\n`);
  }

  if (options.noBrowser) {
    out.write(`  Browser: skipped (--no-browser) — open the URL manually\n`);
  } else {
    const opened = await openBrowser(url);
    out.write(
      opened
        ? `  Browser: opened ${url}\n`
        : `  Browser: not available (headless) — open the URL manually\n`,
    );
  }

  // Pre-warm the scan in the background (D10) and print a short summary.
  void provider
    .listAgents()
    .then((agents) => {
      if (agents.length === 0) {
        out.write(`  no agents detected under ${home}\n`);
        return;
      }
      for (const agent of agents) {
        out.write(`  ${agent.id}: ${agent.sessionCount ?? 0} session(s)\n`);
      }
    })
    .catch(() => {
      /* scan warnings were already reported by the scanner */
    });

  return 0;
}

/**
 * The bundled `dist/cli.js` is the bin entry: run immediately. When the
 * source module is imported (tests, library usage) nothing runs.
 */
if (import.meta.url.endsWith('cli.js')) {
  main(process.argv.slice(2)).then(
    (code) => {
      if (code !== 0) process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`agent-viewer: fatal: ${err instanceof Error ? err.stack : String(err)}\n`);
      process.exitCode = 1;
    },
  );
}
