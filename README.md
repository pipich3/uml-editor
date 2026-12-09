# uml-editor

Educational prototype of a distributed, AI-assisted UML/architecture modeling platform: a text DSL and a visual canvas that stay in sync, multi-user editing over WebSocket, a rule-based "AI" linter, mock Git commits and PR drift detection over Redis Pub/Sub, and a read-only embeddable SVG view.

## Architecture

| Service | Port | Role |
| :--- | :---: | :--- |
| `frontend` | 5173 | React + Vite + React Flow: DSL editor, canvas, lint panel, drift alert, event log |
| `workspace` | 3001 | BFF: REST, WebSocket rooms, PostgreSQL, mock RBAC, MCP endpoint, embed view, publishes `diagram.saved` |
| `modeling-engine` | 3002 | Stateless DSL ⇄ graph: parser, dagre layout, generator |
| `ai-agent` | 3003 | Rule-based linter; consumes `vcs.pr.opened`, publishes `ai.drift.detected` |
| `vcs-mock` | 3004 | Consumes `diagram.saved` (writes `<id>.dsl` to a volume), simulates PRs |
| `postgres` | 5432 | Diagram state and commit history |
| `redis` | 6379 | Pub/Sub channels `diagram.saved`, `vcs.pr.opened`, `ai.drift.detected` |

Shared types and the event bus live in `packages/shared` (`@uml/shared`, `@uml/shared/bus`).

## Run with Docker

```bash
docker compose up --build
```

Open http://localhost:5173. Use `?d=<diagramId>` to open another diagram (default `demo`) and the role switcher (`editor` / `viewer`) in the top bar.

## Run with Podman

Tested on macOS with Podman 6 and the standalone `docker-compose` binary (no Docker Desktop needed). `podman compose` hands the compose file to `docker-compose`, which talks to Podman's Docker-compatible API.

1. Install the tools (once):

   ```bash
   brew install podman docker-compose
   ```

2. Create and start the Podman VM. `init` is needed once; 2 GB of memory is enough, raise it if image builds get killed:

   ```bash
   podman machine init
   podman machine start
   # optional: podman machine stop && podman machine set --memory 4096 && podman machine start
   ```

3. Build and start all 7 containers from the repo root, detached:

   ```bash
   podman compose up --build -d
   ```

4. Wait until every container is `healthy` (they start in `depends_on` order, about 20–30 s after the build):

   ```bash
   podman ps --format '{{.Names}}\t{{.Status}}'
   ```

5. Open http://localhost:5173. The embed view is at http://localhost:3001/embed/demo.

Useful commands:

```bash
podman compose logs -f workspace ai-agent vcs-mock   # follow service logs
podman compose exec vcs-mock ls /mock-git-repo        # files written by "Save & Commit"
podman compose up --build -d workspace                # rebuild one service after a code change
podman compose down                                   # stop; diagrams and commits stay in volumes
podman compose down -v                                # stop and wipe the Postgres and repo volumes
podman machine stop                                   # stop the VM
```

Notes:

- Images are referenced by full names (`docker.io/library/...`), so Podman pulls them without asking which registry to use.
- Ports 3001–3004, 5173, 5432 and 6379 must be free; stop a locally running dev stack or other Postgres/Redis first.
- `podman compose` prints a banner about the external compose provider; it is informational.

## Run locally without Docker

Requires Node 20+.

```bash
npm install
npm run dev -w @uml/modeling-engine-service
npm run dev -w @uml/vcs-mock-service
npm run dev -w @uml/ai-agent-service
npm run dev -w @uml/workspace-service
npm run dev -w @uml/frontend
```

Each command runs in its own terminal. Without `DATABASE_URL`, `workspace` keeps diagrams in memory; without `REDIS_URL`, the event bus is a no-op, so commit-to-file and drift detection need Redis (`REDIS_URL=redis://localhost:6379` for `workspace`, `vcs-mock` and `ai-agent`). Service URLs default to `http://localhost:<port>`.

## Tests

```bash
npm run typecheck
npm test
```

## DSL

```text
# comment
node GW "API Gateway"
node Auth "IAM Service"
GW -> Auth : JWT Check
Auth -> DB : SQL Query     # DB is created implicitly
```

## API

Role: header `X-User-Role: editor|viewer` for REST, `?role=` for WebSocket; the default is `viewer`. Diagram ids match `[A-Za-z0-9_-]{1,64}`.

| Method | Path | Notes |
| :--- | :--- | :--- |
| `GET` | `/api/diagrams/:id` | Current state (created on first access) |
| `PUT` | `/api/diagrams/:id` | `{ dsl }`, editor only; `422` with parse errors |
| `POST` | `/api/diagrams/:id/lint` | Rule-based lint of the stored DSL |
| `POST` | `/api/diagrams/:id/commit` | `{ message }`, editor only; publishes `diagram.saved` |
| `GET` | `/api/diagrams/:id/commits` | Commit history from `vcs-mock` |
| `POST` | `/api/diagrams/:id/simulate-pr` | Editor only; triggers the drift chain |
| `POST` | `/mcp/call` | JSON-RPC 2.0: `get_diagram`, `update_diagram` |
| `GET` | `/embed/:id` | Read-only HTML + SVG for an `<iframe>` |
| `WS` | `/ws/:id?role=&clientId=` | `DSL_UPDATE` / `GRAPH_UPDATE` in; `STATE`, `PARSE_ERROR`, `ERROR`, `SYSTEM_EVENT` out |

`vcs-mock` (port 3004) also accepts `POST /webhooks/github` with `X-GitHub-Event: pull_request` and a GitHub-shaped payload labelled `diagram:<id>`; an anti-corruption layer turns it into `vcs.pr.opened`. The AI advice in lint responses goes through a similar LLM anti-corruption layer (`ai-agent/src/llm.ts`) backed by a mock provider.

Embed example:

```html
<iframe src="http://localhost:3001/embed/demo" width="800" height="400"></iframe>
```

## Known limitations

- Multi-user editing is last-write-wins with full-state broadcast, no CRDT: simultaneous typing in two tabs can overwrite changes.
- Redis Pub/Sub has no delivery guarantee: events published while a subscriber is down are lost.
- RBAC is a mock: the client sends its own role.
- The "AI" linter and drift suggestions are rule-based mocks; no LLM is called (`LLM_API_KEY` is ignored).
- Git is a mock: commits are files plus a JSONL log in a volume with fake SHAs; PR diffs are a built-in sample. Drift detects added elements only.
- The embed view is static (straight edges, no live updates); reload to see changes.
