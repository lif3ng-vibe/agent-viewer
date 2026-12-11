#!/usr/bin/env node
/**
 * Smoke verification of the packed artifact (AC-B12 / AC-B14).
 *
 * Two passes:
 *  1. packaged artifact against the checked-in fixtures home (deterministic);
 *  2. packaged artifact against the real $HOME (real-data verification).
 *
 * Launch path A is `npx <tarball>`; when npx is unusable in the sandbox the
 * script falls back to path B (`node <unpacked>/dist/cli.js`) and reports
 * which path was used. Any assertion failure exits non-zero.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesHome = path.join(pkgDir, 'tests', 'fixtures', 'home');

const failures = [];
function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  ok    ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function findTarball() {
  const candidates = readdirSync(pkgDir).filter((f) => /^agent-viewer-\d+\.\d+\.\d+\.tgz$/.test(f));
  if (candidates.length === 0) {
    console.log('no tarball found, running npm pack…');
    runSync('npm', ['pack', '--silent'], { cwd: pkgDir });
    return findTarball();
  }
  return path.join(pkgDir, candidates.sort().at(-1));
}

function runSync(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (res.status !== 0) throw new Error(`${cmd} exited with ${res.status}`);
}

function extract(tarball, dest) {
  mkdirSync(dest, { recursive: true });
  runSync('tar', ['-xzf', tarball, '-C', dest]);
  return path.join(dest, 'package');
}

function startServer(launch, args) {
  // Own process group so stop() can kill the whole tree (npx -> sh -> node).
  const child = spawn(launch.command, launch.args(args), {
    cwd: launch.cwd,
    env: { ...process.env, PI_CODING_AGENT_SESSION_DIR: '', CODEX_HOME: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (c) => (stdout += String(c)));
  child.stderr.on('data', (c) => (stderr += String(c)));
  return {
    async ready(timeoutMs = 90000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const match = /URL: (http:\/\/127\.0\.0\.1:\d+)/.exec(stdout);
        if (match) {
          // Confirm the API answers before handing the URL back.
          try {
            const res = await fetch(`${match[1]}/api/health`, { signal: AbortSignal.timeout(2000) });
            if (res.ok) return { url: match[1], stdout, stderr };
          } catch {
            /* not ready yet */
          }
        }
        if (child.exitCode !== null && child.pid && process.kill(child.pid, 0) === undefined) {
          throw new Error(`server exited early (${child.exitCode}): ${stderr}`);
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error(`server not ready within ${timeoutMs}ms; stderr: ${stderr}`);
    },
    async stop() {
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, 'SIGTERM'); // whole process group
        } catch {
          /* already gone */
        }
      }
      // Wait until the group is gone so inherited pipes close and node can exit.
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        try {
          process.kill(-child.pid, 0);
          await new Promise((r) => setTimeout(r, 100));
        } catch {
          return;
        }
      }
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        /* gone */
      }
    },
  };
}

async function npxAvailable(tarball) {
  // npx must exist and accept a local tarball; probe cheaply.
  try {
    const probe = spawnSync('npx', ['--version'], { encoding: 'utf8' });
    if (probe.status !== 0 || !existsSync(tarball)) return false;
    return true;
  } catch {
    return false;
  }
}

async function verify(label, home, excerpts) {
  console.log(`\n== ${label} (home=${home})`);
  const tarball = findTarball();
  console.log(`  tarball: ${path.relative(pkgDir, tarball)}`);

  let launch;
  let launchPath;
  if (await npxAvailable(tarball)) {
    // npm 10 note: the bare `npx <tarball>` form exec-runs the local file, so
    // the tarball must be passed as a package spec (`file:` protocol), which
    // installs it into the npx cache and runs the `agent-viewer` bin.
    launchPath = 'A: npx -y file:<tarball>';
    launch = {
      command: 'npx',
      args: (extra) => ['-y', `file:${tarball}`, ...extra],
      cwd: os.tmpdir(),
    };
  } else {
    launchPath = 'B: node <unpacked>/dist/cli.js';
    const dest = mkdtempSync(path.join(os.tmpdir(), 'agent-viewer-smoke-'));
    const unpacked = extract(tarball, dest);
    launch = {
      command: process.execPath,
      args: (extra) => [path.join(unpacked, 'dist', 'cli.js'), ...extra],
      cwd: dest,
    };
  }
  console.log(`  launch path: ${launchPath}`);

  const server = startServer(launch, ['--no-browser', '--port', '0', '--home', home]);
  let url;
  let stdout;
  try {
    ({ url, stdout } = await server.ready());
    console.log(`  server: ${url}`);

    const healthRes = await fetch(`${url}/api/health`);
    const health = await healthRes.json();
    check('GET /api/health -> 200 {status:ok}', healthRes.status === 200 && health.status === 'ok', JSON.stringify(health));

    const pageRes = await fetch(`${url}/`);
    const page = await pageRes.text();
    check(
      'GET / -> 200 text/html Web UI entry page',
      pageRes.status === 200 &&
        page.includes('AgentViewer') &&
        page.includes('/assets/') &&
        page.includes('id="root"') &&
        (pageRes.headers.get('content-type') ?? '').includes('text/html'),
    );
    // Requirement #5 (AC-F6.2): the entry bundle referenced by the page must
    // itself be reachable and served as JavaScript.
    const assetMatch = /<script[^>]+src="(\/assets\/[^"]+)"/.exec(page);
    if (assetMatch) {
      const jsRes = await fetch(`${url}${assetMatch[1]}`);
      check(
        `GET ${assetMatch[1]} -> 200 text/javascript`,
        jsRes.status === 200 && (jsRes.headers.get('content-type') ?? '').includes('text/javascript'),
      );
    } else {
      check('GET / -> references an /assets/ entry script', false, 'no <script src="/assets/…"> found');
    }

    // F-3 fix (requirement #5 §8.4): limit=0 must be rejected, not answered
    // with an empty page whose cursor never advances.
    const zeroLimitRes = await fetch(`${url}/api/sessions?limit=0`);
    check(
      'GET /api/sessions?limit=0 -> 400 (F-3 guard)',
      zeroLimitRes.status === 400,
      `got ${zeroLimitRes.status}`,
    );

    const agentsRes = await fetch(`${url}/api/agents`);
    const agents = await agentsRes.json();
    check('GET /api/agents -> 200 array', agentsRes.status === 200 && Array.isArray(agents), JSON.stringify(agents).slice(0, 200));

    const sessionsRes = await fetch(`${url}/api/sessions`);
    const sessions = await sessionsRes.json();
    check(
      'GET /api/sessions -> 200 array with summary fields',
      sessionsRes.status === 200 &&
        Array.isArray(sessions) &&
        (sessions.length === 0 || ('messageCountEstimated' in sessions[0] && 'summary' in sessions[0])),
      `sessions=${Array.isArray(sessions) ? sessions.length : typeof sessions}`,
    );

    if (excerpts.expectAgentIds) {
      const ids = agents.map((a) => a.id);
      for (const expected of excerpts.expectAgentIds) {
        check(`/api/agents contains ${expected}`, ids.includes(expected), `got ${JSON.stringify(ids)}`);
      }
    }
    if (excerpts.expectMinSessions) {
      check(`/api/sessions returns >= ${excerpts.expectMinSessions} sessions`, sessions.length >= excerpts.expectMinSessions, `got ${sessions.length}`);
    }

    if (sessions.length > 0) {
      const first = sessions[0];
      const detailRes = await fetch(`${url}/api/sessions/${first.id}?limit=5`);
      const detail = await detailRes.json();
      check(
        'GET /api/sessions/:id -> 200 SessionDetail',
        detailRes.status === 200 && typeof detail.totalMessages === 'number' && Array.isArray(detail.messages),
      );
      if (excerpts.print) {
        const trim = (obj, n) => JSON.stringify(obj).slice(0, n);
        console.log('  --- response excerpts (truncated) ---');
        console.log('  agents  :', trim(agents, 300));
        console.log('  session :', trim({ ...first, filePath: path.basename(first.filePath) }, 300));
        console.log('  detail  :', trim(detail, 400));
        console.log('  cli out :', JSON.stringify(stdout.slice(0, 200)));
      }
    }
  } finally {
    await server.stop();
  }
}

console.log('AgentViewer smoke test');
await verify('pass 1: packaged artifact on fixtures home', fixturesHome, {
  expectAgentIds: ['claude-code', 'codex', 'pi'],
  expectMinSessions: 14,
  print: true,
});

const wantRealHome = process.argv.includes('--real-home');
if (wantRealHome) {
  await verify('pass 2: packaged artifact on the real $HOME', os.homedir(), {
    expectAgentIds: ['claude-code'], // this sandbox has real Claude Code sessions
    expectMinSessions: 1,
    print: true,
  });
} else {
  console.log('\n(pass 2 on the real $HOME skipped: run `node scripts/smoke.mjs --real-home`)');
}

if (failures.length > 0) {
  console.error(`\nSMOKE FAILED (${failures.length} failures):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('\nSMOKE PASSED');
