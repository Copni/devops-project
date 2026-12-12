# `shortener` package

FastAPI service that turns long URLs into short codes and redirects them. Data is stored in PostgreSQL.

## Modules

| File | Role |
|---|---|
| `main.py` | FastAPI app: routes, request-logging middleware, Prometheus instrumentation, table creation at startup |
| `config.py` | Settings read from environment variables (`pydantic-settings`) |
| `db.py` | SQLAlchemy engine, session dependency and the `Link` model |
| `schemas.py` | Request and response models (Pydantic) |
| `metrics.py` | Business Prometheus counters |
| `logging_config.py` | JSON log formatter; routes uvicorn logs through it |

## Endpoints

| Method and path | Response |
|---|---|
| `POST /api/shorten` | Body `{"url": "https://..."}`. `201` with `code`, `short_url`, `target_url`. `422` if the URL is not http(s). |
| `GET /{code}` | `302` to the target URL and `clicks + 1`. `404` if the code is unknown. |
| `GET /api/links/{code}` | `200` with `code`, `target_url`, `clicks`, `created_at`. `404` if unknown. |
| `GET /health` | Liveness. Always `200` while the process runs; does not touch the database. |
| `GET /ready` | Readiness. `200` if `SELECT 1` succeeds, `503` otherwise. |
| `GET /metrics` | Prometheus exposition format. |
| `GET /docs` | OpenAPI UI. |

Codes are 7 random characters from `[A-Za-z0-9]`, drawn with `secrets` (62⁷ ≈ 3.5 × 10¹² values). A collision on insert triggers a retry with a new code (up to 5 attempts). Path parameters must match `^[A-Za-z0-9]{4,16}$`.

The redirect is a `302`, not a `301`: browsers cache a `301`, so later clicks would never reach the service and would not be counted.

## Configuration

All settings are environment variables (case-insensitive). A `.env` file in the working directory is also read, if present.

| Variable | Default | Description |
|---|---|---|
| `POSTGRES_HOST` | `localhost` | Database host |
| `POSTGRES_PORT` | `5432` | Database port |
| `POSTGRES_DB` | `urlshortener` | Database name |
| `POSTGRES_USER` | `urlshortener` | Database user |
| `POSTGRES_PASSWORD` | *(empty)* | Database password: provide it through a Secret, never in code |
| `DATABASE_URL` | *(unset)* | Full SQLAlchemy URL; overrides the `POSTGRES_*` variables (the tests use it for SQLite) |
| `BASE_URL` | `http://localhost:8000` | Public prefix used to build `short_url` |
| `CODE_LENGTH` | `7` | Length of generated codes |
| `LOG_LEVEL` | `INFO` | Python log level |
| `APP_ENV` | `development` | Environment name |
| `APP_VERSION` | `dev` | Shown by `/health`; set to the commit SHA at image build (`--build-arg APP_VERSION=...`) |
| `FAULT_ERROR_RATIO` | `0` | Fault injection: share of requests (0 to 1) answered with HTTP 500. Never applied to `/health`, `/ready`, `/metrics` |
| `FAULT_DELAY_MAX_SECONDS` | `0` | Fault injection: random extra latency, between 0 and this value |

## Database

One table, `links`, created at startup with `Base.metadata.create_all` (there are no migrations):

| Column | Type | Notes |
|---|---|---|
| `id` | integer | primary key |
| `code` | varchar(16) | unique, indexed |
| `target_url` | text | |
| `clicks` | integer | incremented atomically (`UPDATE ... SET clicks = clicks + 1 RETURNING target_url`) |
| `created_at` | timestamptz | |

At startup the service retries the database connection 10 times, 2 s apart, then exits. Once running, a database outage makes `/ready` return `503` and API calls return `500`. The connection pool (`pool_pre_ping`) reconnects by itself when the database comes back; no restart is needed.

## Observability

**Metrics** (`/metrics`):

| Metric | Type | Labels |
|---|---|---|
| `http_requests_total` | counter | `handler`, `method`, `status` (`2xx`, `3xx`...) |
| `http_request_duration_seconds` | histogram | `handler`, `method` |
| `shortener_links_created_total` | counter | — |
| `shortener_redirects_total` | counter | `result` = `found` or `not_found` |

`handler` is the route template (`/{code}`), not the actual path, so the number of series stays the same whatever the number of links. `/health`, `/ready` and `/metrics` are excluded.

**Logs**: one JSON object per line on stdout. Each request (except `/health`, `/ready` and `/metrics`) produces:

```json
{"timestamp": "2026-12-08T13:59:06.848176+00:00", "level": "INFO", "logger": "shortener",
 "message": "request", "request_id": "c5b9466d...", "method": "GET", "path": "/bewZdrF",
 "status": 302, "duration_ms": 7.45}
```

The `request_id` is taken from the `X-Request-ID` header if the caller sends one, otherwise generated. It is returned in the response's `X-Request-ID` header. Unhandled exceptions are logged at `ERROR` with the traceback in `exception`.

## Run and test

See the [root README](../../README.md#backend-url-shortener-api) for Docker Compose. Without Docker, from `app/`:

```bash
pip install -r requirements-dev.txt
pytest --cov=shortener               # in-memory SQLite, no PostgreSQL needed
POSTGRES_PASSWORD=... uvicorn shortener.main:app --reload   # needs a reachable PostgreSQL
```
