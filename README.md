# URL Shortener: DevOps project

ST2DCE project: a small URL shortener used as the workload for a complete DevOps toolchain (CI/CD, containers, Kubernetes, Terraform, observability, incident management). The application is deliberately simple; the work is on how it is built, shipped and operated.

> **Status:** the application, CI and Terraform preview are in place. The permanent deployment, monitoring and incident exercise are tracked in [docs/requirements-tracking.md](docs/requirements-tracking.md).

## Architecture

```mermaid
flowchart LR
    user([Client]) -->|"POST /api/shorten<br/>GET /{code}"| api["shortener API<br/>FastAPI, Python 3.13"]
    api -->|SQLAlchemy / psycopg| db[(PostgreSQL 17)]
    prom[Prometheus] -.->|scrape /metrics| api
    logs[Log collector] -.->|stdout, JSON| api

    subgraph CI ["GitHub Actions"]
      lint[Lint] --> image
      tests[Unit tests] --> image
      scan[Dependency scan] --> image
      image["Build, scan,<br/>smoke test, push"]
    end
    image -->|"ghcr.io/copni/devops-project:SHA"| registry[(GHCR)]
```

Two components: a stateless API and a PostgreSQL database. Details and design decisions: [docs/architecture.md](docs/architecture.md).

## Repository layout

```
app/                  application (Python package shortener/, unit tests, dependencies)
Dockerfile            multi-stage, non-root image
docker-compose.yml    local stack: API + PostgreSQL
.github/workflows/    CI pipeline
k8s/                  Kubernetes manifests
infra/                Terraform for Kind and ephemeral previews
monitoring/           Prometheus, Grafana, Loki configuration (to do)
load-tests/           k6 scripts (to do)
docs/                 architecture, contributing guide, GenAI declaration
```

## Prerequisites

| Tool | Version used | Needed for |
|---|---|---|
| Docker + Docker Compose | 28 / v2.40 | running the stack locally, building the image |
| Python | 3.13 | running tests and linters without Docker |
| Git | any recent | |

## Run locally

```bash
cp .env.example .env          # then set POSTGRES_PASSWORD
docker compose up --build
```

Then:

```bash
curl -X POST localhost:8000/api/shorten -H "Content-Type: application/json" \
     -d '{"url":"https://example.com/page/1"}'
# {"code":"bewZdrF","short_url":"http://localhost:8000/bewZdrF",...}

curl -i localhost:8000/bewZdrF          # 302, Location: https://example.com/page/1
curl localhost:8000/api/links/bewZdrF   # click count
```

OpenAPI UI: <http://localhost:8000/docs>. Stop with `docker compose down` (add `-v` to delete the database volume).

### Endpoints

| Endpoint | Description |
|---|---|
| `POST /api/shorten` | body `{"url": "https://..."}` → `201` with `code` and `short_url` |
| `GET /{code}` | `302` redirect to the target URL (counts a click) |
| `GET /api/links/{code}` | link stats (target, clicks, creation date) |
| `GET /health` | liveness (process up, no DB call) |
| `GET /ready` | readiness (checks the database) |
| `GET /metrics` | Prometheus metrics |
| `GET /docs` | OpenAPI UI |

Logs are JSON lines on stdout. Configuration comes from environment variables (see `.env.example` and [app/shortener/README.md](app/shortener/README.md)).

## Lint and tests

No database needed: unit tests use in-memory SQLite.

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

## Deploy and destroy

The Terraform preview deploys the FastAPI backend and PostgreSQL on a
single-node Kind cluster. Terraform manages the cluster and each
`pr-<number>` namespace in separate states. GitHub Actions validates, plans,
and scans the infrastructure, then creates the preview, checks the API,
and destroys the preview and cluster at the end of the run.

See the [Terraform run instructions](infra/README.md) for prerequisites,
Bash and PowerShell commands, and state and cleanup details.

## Documentation

| Document | Content |
|---|---|
| [docs/architecture.md](docs/architecture.md) | components, data model, design decisions |
| [docs/contributing.md](docs/contributing.md) | branching strategy, commits, pull requests |
| [docs/requirements-tracking.md](docs/requirements-tracking.md) | progress against requirements R1 to R8 |
| [docs/genai-usage.md](docs/genai-usage.md) | GenAI usage declaration |
| [app/shortener/README.md](app/shortener/README.md) | application internals: configuration, metrics, logs |
