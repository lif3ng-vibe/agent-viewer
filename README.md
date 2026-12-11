# AgentViewer

A tool to view local Agent session records on your machine.

## Overview

AgentViewer scans your home directory for installed/used Agents (Claude Code, Codex, PI, etc.) and lets you browse their session records.

Planned for v1 (single machine):

1. **Agent detection** — scan the home directory and report which Agents are installed or have been used.
2. **Session list** — list sessions from every Agent and project directory, with summary info.
3. **Session detail** — open a list item to read the conversation, including tool calls.
4. **Launch and distribution** — start the latest version with `npx <package>` to browse all local Agent sessions.

Viewing sessions of another machine over the network (share / view request) is planned for a later version.

## Status

Product definition is complete; implementation has not started.

## Documentation

| Document | Description |
| --- | --- |
| [docs/requirement.md](docs/requirement.md) | Requirements: goals, scenarios, functional and non-functional requirements, acceptance criteria, open questions |
| [docs/design.md](docs/design.md) | Product design: architecture, data model, per-Agent parsing strategies, Web UI, HTTP API, performance, security, npm distribution |
| [docs/review.md](docs/review.md) | Independent review of the design (PASS, 14 improvement suggestions) |
| [docs/delivery.md](docs/delivery.md) | Delivery summary: results, items to fix before implementation, open questions, known limitations |

See `docs/delivery.md` for the open questions (Q1–Q7) that still need a decision before implementation starts.
