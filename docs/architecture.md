# Architecture

## Components

| Component | Technology | State | Role |
|---|---|---|---|
| Frontend | Vue 3, TypeScript, nginx | browser-local history | creates short links through the API and shows click counts |
| API | Python 3.13, FastAPI, SQLAlchemy 2, uvicorn | stateless | creates short links, redirects, exposes health and metrics |
| Database | PostgreSQL 17 | stateful | stores links and click counts |

The Compose gateway (port 8080) or Kind Ingress (port 8088) serves the frontend and forwards API traffic and short links to FastAPI. The API can run across replicas because it stores links and click counts in PostgreSQL.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as PostgreSQL
    C->>A: POST /api/shorten {"url": ...}
    A->>D: INSERT link (random code)
    D-->>A: ok (or unique violation → retry with a new code)
    A-->>C: 201 {code, short_url}
    C->>A: GET /{code}
    A->>D: UPDATE clicks = clicks + 1 RETURNING target_url
    A-->>C: 302 Location: target_url
```

## Data model

One table, `links`:

| Column | Type | Notes |
|---|---|---|
| `id` | integer | primary key |
| `code` | varchar(16) | unique, indexed |
| `target_url` | text | |
| `clicks` | integer | |
| `created_at` | timestamptz | |

The table is created at startup (`create_all`). There are no migrations yet.

## Health, readiness and failure behaviour

| Endpoint | Checks | Used for |
|---|---|---|
| `/health` | nothing: answers while the process runs | liveness probe: restart a stuck process |
| `/ready` | `SELECT 1` on the database | readiness probe: stop sending traffic while the database is unreachable |

Liveness deliberately ignores the database: if PostgreSQL goes down, restarting the API would not help and would only add load.

Behaviour measured with `docker compose`:

| | Database up | Database stopped | Database restarted |
|---|---|---|---|
| `/health` | 200 | 200 | 200 |
| `/ready` | 200 | 503 | 200 |
| `GET /{code}` | 302 | 500 + `ERROR` log with traceback | 302 |

The connection pool (`pool_pre_ping`) reconnects by itself: no restart of the API is needed. At startup, the API retries the database connection 10 times, 2 s apart, before exiting.

## Observability

- **Metrics** at `/metrics` (Prometheus format): HTTP request count and latency per route, plus `shortener_links_created_total` and `shortener_redirects_total{result="found"|"not_found"}`. Routes are labelled with their template (`/{code}`), so the number of series does not grow with the number of links.
- **Logs**: Alloy sends the API's JSON stdout logs to Loki. Each request log includes `request_id`, `method`, `path`, `status` and `duration_ms`.
- **Version**: `/health` returns the commit SHA the image was built from.

Prometheus collects the API metrics and evaluates alerts. Grafana shows the golden signals, SLO metrics and logs. See the [monitoring guide](../monitoring/README.md).

## Container image

Multi-stage `Dockerfile`:

1. **builder** stage installs the dependencies into a virtualenv.
2. **runtime** stage copies only the virtualenv and the `shortener` package.

| Property | Value |
|---|---|
| Base image | `python:3.13.18-slim-trixie` (pinned) |
| User | `app`, uid 10001, non-root |
| Build context | whitelist in `.dockerignore`: only `app/requirements.txt` and `app/shortener/` |
| Size | about 300 MB |
| Labels | `org.opencontainers.image.revision` (commit SHA), `source`, `created` |

## Design decisions

| Decision | Reason | Alternatives considered |
|---|---|---|
| URL shortener as the application | small, easy to load-test, gives meaningful business metrics and a natural SLO (redirect latency) | task queue, polling app, task-list API |
| `302` redirect, not `301` | browsers cache `301`, so later clicks would bypass the service and not be counted | `301`, `307` |
| Random 7-character codes with retry on collision | no coordination needed between replicas; 62⁷ ≈ 3.5 × 10¹² possible codes | sequential IDs encoded in base62 (predictable) |
| Click counted with one `UPDATE ... RETURNING` | atomic, safe with several replicas, one round trip | read then write (race condition) |
| Database URL built from `POSTGRES_*` variables | host and port can go in a ConfigMap, the password in a Secret | one `DATABASE_URL` holding the password |
| Unit tests on in-memory SQLite | CI unit tests need no database service. The Kind smoke test exercises the PostgreSQL deployment. | PostgreSQL service container for unit tests |
| Tables created at startup, no migrations | single table, schema not expected to change | Alembic (to add if the schema evolves) |
| Base image `python:3.13.18-slim-trixie` | pinned Python 3.13 runtime on Debian 13 | distroless |
| Application CI reports HIGH findings and fails on CRITICAL findings | critical dependency findings and fixable critical image findings block the pipeline | fail on HIGH |
| Image tagged only with the commit SHA | immutable, every running image maps to one commit | `latest` or semantic versions (mutable or manual) |
| Application CI runs Trivy and hadolint from pinned Docker images | reproducible tool versions | dedicated scanner actions |
| GitHub Container Registry | same platform as the code, authenticated with the built-in `GITHUB_TOKEN` | Docker Hub (needs a secret) |
