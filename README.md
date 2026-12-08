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

## CI pipeline

GitHub Actions workflow in `.github/workflows/ci.yml`, run on every pull request to `main`, every push to `main`, and on demand.

| Job | What it does | Fails when |
|---|---|---|
| `Lint` | `ruff check`, `ruff format --check`, `hadolint` on the Dockerfile | any lint error |
| `Unit tests` | `pytest` with coverage; JUnit and coverage reports uploaded as artifacts | a test fails or coverage < 80% |
| `Dependency scan (Trivy)` | `trivy fs` on `app/` (Python dependencies) | a CRITICAL vulnerability is found |
| `Build, scan and push image` | builds the image tagged with the commit SHA, `trivy image`, smoke test (`/health` returns the SHA, container runs as uid 10001), pushes to `ghcr.io/copni/devops-project:<sha>` | a CRITICAL fixable vulnerability is found, or the smoke test fails |

The image job only runs if the three other jobs pass, and it only pushes on `main`. Pull requests build and scan the image without pushing it. HIGH vulnerabilities are reported in the logs but do not fail the build. Images are only tagged with the full commit SHA (no `latest`), so every deployed image points to exactly one commit (`org.opencontainers.image.revision` label).
