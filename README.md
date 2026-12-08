# devops-project
## Backend (URL shortener API)

Python 3.13 / FastAPI / SQLAlchemy / PostgreSQL. Source in `app/shortener/`, tests in `app/tests/`.

| Endpoint | Description |
|---|---|
| `POST /api/shorten` | body `{"url": "https://..."}` → `201` with `code` and `short_url` |
| `GET /{code}` | `302` redirect to the target URL (counts a click) |
| `GET /api/links/{code}` | link stats (target, clicks, creation date) |
| `GET /health` | liveness (process up, no DB call) |
| `GET /ready` | readiness (checks the database) |
| `GET /metrics` | Prometheus metrics |
| `GET /docs` | OpenAPI UI |

Logs are JSON lines on stdout. Configuration comes from environment variables (see `.env.example`).

### Run locally with Docker

```bash
cp .env.example .env          # then set POSTGRES_PASSWORD
docker compose up --build
curl -X POST localhost:8000/api/shorten -H "Content-Type: application/json" -d '{"url":"https://example.com"}'
```

### Lint and tests (no database needed: tests use in-memory SQLite)

```bash
cd app
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check .
pytest --cov=shortener
```
