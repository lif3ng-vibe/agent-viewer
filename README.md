<!-- Keep README.md and README.zh-CN.md in sync: update both when changing either. -->

# AgentViewer

**English** | [简体中文](README.zh-CN.md)

Browse your local AI coding agent sessions — **Claude Code**, **Codex CLI** (experimental) and
**PI (pi coding agent)** — in a browser, with a single command and zero runtime dependencies.

```bash
npx agent-viewer
# or from a locally packed tarball:
npm pack                                        # -> agent-viewer-<version>.tgz
npx -y file:./agent-viewer-<version>.tgz
```

> With npm 10, the bare `npx ./agent-viewer-0.1.0.tgz` form **exec-runs** the local file instead
> of installing it; the `file:` package spec installs the tarball properly and runs its bin.

AgentViewer starts a **read-only** HTTP server bound to `127.0.0.1`, scans the default session
directories of the supported agents, opens your browser and shows your conversations:
agent overview (per-agent session counts), the session list (filter by agent / directory /
keyword, newest first) and the conversation detail (thinking blocks, tool calls and results,
bash executions — markdown rendered safely, session content never executed as HTML).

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
| `GET /api/sessions` | `SessionSummary[]`; query: `agentId`, `dirName`, `q` (substring over summary/displayName/workingDir), `offset`, `limit` (default 100, max 500, **0 rejected with 400**); sorted by `lastModified` desc |
| `GET /api/sessions/:id` | `SessionDetail`; query: `offset`, `limit` (default 50, max 500, **0 rejected with 400**) |
| `GET /` | Web UI (the built frontend in `public/`) |

Session ids are URL-safe base64url of `agentId:dirName:fileName` and are only accepted when the
resolved file stays inside the agent's session root (path-traversal safe). The server is
strictly read-only and never talks to the network.

## Development

```bash
npm install          # install devDependencies (TypeScript, tsup, vite, tailwind, vitest, RTL)
npm run build        # bundle dist/ (tsup) AND build the web UI into public/ (vite)
npm run dev          # vite dev server for the web UI (proxies /api to a local backend)
npm run typecheck    # tsc --noEmit (backend) + tsc -p web (frontend)
npm run lint         # eslint + typecheck
npm test             # build + vitest (backend suites + frontend/component/security suites)
npm run smoke        # build + npm pack + verify the tarball with npx (incl. "homepage serves the UI")
```

Fixtures for the unit/integration tests live in `tests/fixtures/home` and mirror a real `$HOME`
(`.claude/projects`, `.pi/agent/sessions`, `.codex/sessions`), including boundary cases: empty
files, header-only files, half-written JSON lines and an XSS injection sample session.

### Web UI / frontend

The frontend is a React + Vite + Tailwind CSS 4 app, source in `web/`, built into `public/` —
the directory the backend serves statically. `public/` is a build artifact and is not committed;
**run `npm run build` once after cloning, otherwise `GET /` answers 404.**

```bash
npm run build      # tsup (backend) + vite build (web/ -> public/)
npm run dev        # vite dev server with HMR; proxies /api to 127.0.0.1:7432
```

Developing against a live backend:

```bash
npm run build && node dist/cli.js --no-browser   # terminal 1: backend on 127.0.0.1:7432
npm run dev                                      # terminal 2: UI on vite's port, /api proxied
```

Layout of `web/src`:

```
web/src/
├── App.tsx            # shell: header, filter rail, list/detail panes (both kept mounted)
├── routes.ts          # hash routes (#/ with filters, #/session/<id>) — pure functions
├── hooks/             # useHashRoute / useAgents / useSessions / useSessionDetail / useInView
├── lib/               # api client + error taxonomy, pagination guards, directory merge,
│                      # formatting, block render decisions, contract validators
└── components/        # sidebar, filter bar, list, detail, blocks (text/thinking/toolCall/
                       # toolResult/bashExecution), StatusPanel (five UI states)
```

Tests live next to the code (`web/src/**/*.test.{ts,tsx}`); component tests opt into jsdom with
a `// @vitest-environment jsdom` docblock. The security suite is `web/src/security/xss.test.tsx`.
The UI walkthrough driver used for the journey audits (see `docs/ui-walkthrough.md`) is
`scripts/ui-walkthrough.mjs`.

### Verifying the npm package locally

```bash
npm run build
npm pack                                  # -> agent-viewer-<version>.tgz (includes public/)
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
web/                  # React + Vite + Tailwind frontend (built into public/)
```

Design decisions and review-fix mapping (F1–F14 of `docs/review.md`) are documented in
`docs/design.md` and `docs/delivery.md`.

## Releasing to npm

Publishing is automated by `.github/workflows/release.yml`. It runs when a `v*` tag is pushed
(or manually from the Actions tab): install → lint → test → smoke-test the tarball → `npm publish`.
A plain CI run (lint, test, smoke) happens on every pull request and push to `main`
(`.github/workflows/ci.yml`).

One-time setup — pick one of the two ways to authenticate:

- **Trusted publishing (recommended, no secret)**: on npmjs.com, register a trusted publisher for
  the package `agent-viewer` with the GitHub organization `lif3ng-vibe`, repository `agent-viewer`
  and workflow file `release.yml`. The workflow then publishes with OIDC and attaches provenance.
- **Token**: create a granular access token on npmjs.com that may publish `agent-viewer`, and add
  it as the repository secret `NPM_TOKEN` (Settings → Secrets and variables → Actions). Whenever
  that secret exists, the workflow uses it automatically.

Cutting a release:

```bash
npm version patch          # or minor / major: bumps package.json, commits, tags vX.Y.Z
git push && git push --tags
```

The workflow checks that the tag matches `version` in `package.json` and then publishes; the
first release also claims the package name on npm.

## Known limitations (v1)

- Codex support is experimental: the rollout format has not been verified against a real local
  sample in this environment; sessions that cannot be parsed are skipped with a warning.
- PI sessions are a tree; v1 renders rows linearly, so branched conversations interleave.
- PI `custom_message(display:true)` and compaction summaries are not shown.
- Session files larger than 50MB report an estimated message count
  (`messageCountEstimated: true`).
- In the conversation detail, an assistant message's follow-up text appears before the tool
  result card (the backend merges blocks at the message's first position and the UI renders the
  interface order verbatim).
- The directory filter options are merged from the sessions **already loaded** in the list —
  directories on not-yet-loaded pages become available as you page.
- Markdown is rendered safely: raw HTML is shown as text, links and images are not clickable or
  loadable, and code blocks are monospace without syntax highlighting.
- `limit=0` is rejected with 400 on both list and detail endpoints (it used to return an empty
  page whose cursor never advanced, trapping clients in a fetch loop).
- `public/` is a build artifact and not committed — run `npm run build` before expecting the
  Web UI on `GET /`.
- Windows paths have not been exercised in this environment (static review only).
