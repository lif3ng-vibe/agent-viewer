# AgentViewer

Browse your local AI coding agent sessions — **Claude Code**, **Codex CLI** (experimental) and
**PI (pi coding agent)** — in a browser, with a single command and zero runtime dependencies.

```bash
npx agent-viewer
# or from a local build / tarball:
npx ./agent-viewer-0.1.0.tgz
```

AgentViewer starts a **read-only** HTTP server bound to `127.0.0.1`, scans the default session
directories of the supported agents, opens your browser and shows your conversations.

## Usage

```
agent-viewer [options]

Options:
  --port <n>       TCP port (default 7432; falls back to an ephemeral port when busy)
  --no-browser     do not open a browser automatically
  --home <dir>     home directory to scan (default: OS home)
  --version        print the version and exit
  --help           show this help
```

On headless machines (SSH, Docker, CI) the browser cannot be opened — the CLI prints the URL
instead:

```
AgentViewer v0.1.0
  URL: http://127.0.0.1:7432
  Home: /home/you
  Scanning agents...
  Browser: not available (headless) — open the URL manually
  claude-code: 12 session(s)
```

## Supported agents and scan scope

v1 scans only the default session locations (no configuration):

| Agent | Session root | Notes |
|-------|--------------|-------|
| Claude Code | `~/.claude/projects` | `--home` relocates the whole scan root |
| Codex CLI | `~/.codex/sessions` or `$CODEX_HOME/sessions` | **experimental**: unparseable sessions are skipped with a stderr warning |
| PI | `~/.pi/agent/sessions` or `$PI_CODING_AGENT_SESSION_DIR` | |

## HTTP API

All responses are JSON; errors are `{ "error": string }` (404 unknown, 400 invalid parameter,
405 non-GET method).

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | `{ status, version, pid }` |
| `GET /api/agents` | detected agents: `AgentInfo[]` |
| `GET /api/sessions` | `SessionSummary[]`; query: `agentId`, `dirName`, `q` (substring over summary/displayName/workingDir), `offset`, `limit` (default 100, max 500); sorted by `lastModified` desc |
| `GET /api/sessions/:id` | `SessionDetail`; query: `offset`, `limit` (default 50, max 500) |
| `GET /` | Web UI static assets (placeholder page in this release) |

Session ids are URL-safe base64url of `agentId:dirName:fileName` and are only accepted when the
resolved file stays inside the agent's session root (path-traversal safe). The server is
strictly read-only and never talks to the network.

## Development

```bash
npm install          # install devDependencies (TypeScript, tsup, eslint, vitest)
npm run build        # bundle dist/ with tsup
npm run typecheck    # tsc --noEmit
npm run lint         # eslint + typecheck
npm test             # build + vitest (unit + integration + CLI tests)
npm run smoke        # build + npm pack + verify the tarball with npx
```

Fixtures for the unit/integration tests live in `tests/fixtures/home` and mirror a real `$HOME`
(`.claude/projects`, `.pi/agent/sessions`, `.codex/sessions`), including boundary cases: empty
files, header-only files and half-written JSON lines.

### Verifying the npm package locally

```bash
npm run build
npm pack                                  # -> agent-viewer-<version>.tgz
npx -y file:./agent-viewer-<version>.tgz --no-browser --port 0 --home <dir>
# (with npm 10, the bare `npx ./file.tgz` form exec-runs the file; `file:` installs it properly)
node scripts/smoke.mjs --real-home        # smoke-verify the packed tarball
```

## Architecture

```
src/
├── cli.ts            # bin entry: args → listen(127.0.0.1) → openBrowser → prewarm scan
├── index.ts          # library exports (models, provider, adapters)
├── models.ts         # unified data model (AgentInfo / SessionSummary / MessageBlock / …)
├── config.ts         # tunables (port, thresholds, page sizes)
├── jsonl.ts          # streaming JSONL reader, tolerant of half-written lines
├── sessionId.ts      # base64url session id codec
├── pathGuard.ts      # session-path validation (path-traversal protection)
├── scanner.ts        # lazy scan + process-lifetime cache
├── registry.ts       # adapter registry: new agent = implement + one line
├── adapters/         # claudeCode / pi / codex (experimental) + shared scan helper
├── provider/         # LocalProvider (SessionProvider impl; RemoteProvider reserved)
└── server/           # HTTP routing, static hosting (public/)
```

Design decisions and review-fix mapping (F1–F14 of `docs/review.md`) are documented in
`docs/design.md` and `docs/delivery.md`.

## Known limitations (v1)

- Codex support is experimental: the rollout format has not been verified against a real local
  sample in this environment; sessions that cannot be parsed are skipped with a warning.
- PI sessions are a tree; v1 renders rows linearly, so branched conversations interleave.
- PI `custom_message(display:true)` and compaction summaries are not shown.
- Session files larger than 50MB report an estimated message count
  (`messageCountEstimated: true`).
- Windows paths have not been exercised in this environment (static review only).
- Publishing to npm is out of scope; the package is "publishable" (`prepublishOnly` builds).
