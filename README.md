# URL Shortener: DevOps project

Create a short link, copy it and track its clicks. This ST2DCE project runs the same app with Docker Compose and Kubernetes.

Incident demo: [incident timeline](docs/incident-timeline.md), [postmortem](docs/postmortem.md), [runbook](docs/runbook.md).

## Architecture

```mermaid
flowchart LR
    user([Browser]) --> gateway["Compose gateway :8080<br/>Kind Ingress :8088"]
    gateway -->|"/ and /assets/*"| web["Vue 3 frontend<br/>nginx"]
    gateway -->|"/api/* and short links"| api["FastAPI<br/>Python 3.13"]
    api -->|SQLAlchemy / psycopg| db[(PostgreSQL 17)]
    prom[Prometheus] -.->|scrape /metrics| api
    api -.->|JSON logs| loki[Loki via Alloy]
```

The browser uses one address for the UI, API and redirects. The [architecture notes](docs/architecture.md) show how the API stores links and counts clicks.

## Repository layout

```
app/                  Vue frontend, FastAPI backend and application tests
Dockerfile            multi-stage, non-root image
docker-compose.yml    local gateway, frontend, API and PostgreSQL
.github/workflows/    CI pipeline
k8s/                  Kubernetes manifests (Kustomize) and deploy script
infra/                Terraform for Kind and ephemeral previews
monitoring/           Prometheus, Grafana, Loki: Helm values, alert rules, dashboard
docs/                 architecture, requirements, incident and GenAI declaration
```

## Prerequisites

| Tool | Version used | Needed for |
|---|---|---|
| Docker + Docker Compose | 28 / v2.40 | running the stack locally, building the image |
| Python | 3.13 | running tests and linters without Docker |
| kubectl, kind | 1.34 / 0.33 | deploying on Kubernetes |
| Terraform | 1.11.4 | provisioning the preview cluster and namespace |
| Helm | 3.14+ | installing the monitoring stack |
| Git | any recent | |

## Run locally

```bash
cp .env.example .env          # then set POSTGRES_PASSWORD
docker compose up --build
```

Open the frontend at <http://localhost:8080>. The gateway also serves the API:

```bash
curl -X POST http://localhost:8080/api/shorten -H "Content-Type: application/json" \
     -d '{"url":"https://example.com/page/1"}'
# {"code":"bewZdrF","short_url":"http://localhost:8080/bewZdrF",...}

# Substitute the code returned by the first request.
curl -i http://localhost:8080/bewZdrF          # 302, Location: https://example.com/page/1
curl http://localhost:8080/api/links/bewZdrF   # click count
```

OpenAPI UI: <http://localhost:8080/docs>. Direct API access: <http://localhost:8000>. Stop with `docker compose down` (add `-v` to delete the database volume).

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

The API writes JSON logs to stdout. See the [API guide](app/shortener/README.md) for environment variables.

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

The [CI workflow](.github/workflows/ci.yml) runs on pull requests to `main`, pushes to `main` and manual dispatch.

| Stage | Checks |
|---|---|
| Lint and tests | Ruff, hadolint, pytest (80% minimum coverage), ESLint, Vue type check, Vitest and frontend build |
| Security | Trivy blocks critical dependency findings and fixable critical image findings. HIGH findings appear in the logs. |
| Images | Build both images and smoke-test the containers. Push SHA-tagged images to GHCR on `main`. |
| Deploy to dev | On pushes to `main`, deploy both images to a temporary Kind cluster and smoke-test through the Ingress. |

### Automated deployment

The [Ingress smoke test](k8s/smoke-test.sh) checks the deployed SHA, readiness, the frontend, ten link creations and redirects, and a 404 for `/metrics`. CI reports the rollout and deletes the cluster when the job ends. The test delivers the first postmortem action. [PR #11](https://github.com/Copni/devops-project/pull/11)

## Deploy on Kubernetes

Kustomize combines the shared manifests in `k8s/base/` with the `dev` overlay. The API and frontend each run two replicas. PostgreSQL uses a StatefulSet and a 1 GiB volume. The [requirements tracker](docs/requirements-tracking.md#r4-kubernetes-deployment-3-pts) lists probes, resource limits and rollout settings.

The generated ConfigMap and Secret names change with their contents, triggering a rollout. PostgreSQL reads its initial password when it creates the database. For an existing volume, run `ALTER USER`, update `secret.env`, then redeploy.

### Prerequisites

Docker, `kubectl` ≥ 1.27, [kind](https://kind.sigs.k8s.io/) (or any cluster with an `nginx` Ingress controller), Git Bash on Windows.

### Deploy on a local kind cluster

```bash
# 1. Cluster + Ingress controller
kind create cluster --config k8s/kind-config.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.12.1/deploy/static/provider/kind/deploy.yaml
kubectl -n ingress-nginx rollout status deployment/ingress-nginx-controller --timeout=300s

# 2. Database password (never committed)
cp k8s/overlays/dev/secret.env.example k8s/overlays/dev/secret.env   # then edit it

# 3. Deploy
BUILD_LOCAL=1 k8s/deploy.sh dev    # build both images and load them into Kind
```

Open <http://localhost:8088>. If you have access to the published GHCR images, deploy one of those commits with `IMAGE_TAG=<sha> k8s/deploy.sh dev`.

### Check, roll back, destroy

```bash
kubectl -n dev get pods -L app.kubernetes.io/version     # which commit each pod runs
kubectl -n dev rollout history deployment/url-shortener  # one revision per deployed commit
curl -s localhost:8088/health                            # also returns the version (commit SHA)
k8s/smoke-test.sh http://localhost:8088

kubectl -n dev rollout undo deployment/url-shortener     # back to the previous revision
kubectl -n dev rollout undo deployment/url-shortener --to-revision=2

kubectl delete namespace dev                             # remove the application (and its data)
kind delete cluster --name shortener                     # remove the whole cluster
```

### Extending to a hybrid or multi-cloud setup

- **Per-cluster overlays.** Share the base and SHA-tagged images. Configure each cluster's public URL, ingress controller, storage class and replica counts in its overlay.
- **Data and secrets.** Use a shared PostgreSQL primary for writes and configure connectivity, credentials and failover for each cluster. A secret manager could supply the existing Kubernetes Secret.
- **Delivery.** Provider-specific Terraform modules could provision clusters and DNS. CI or GitOps could deploy the same commit to each cluster, with Grafana presenting metrics and logs across clusters.

## Monitoring

Prometheus, Alertmanager and Grafana (kube-prometheus-stack), Loki and Grafana Alloy for logs, installed in the `monitoring` namespace of the same cluster:

```bash
monitoring/install.sh  # after the application is deployed
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d; echo
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80  # http://localhost:3001, user admin
```

Open **URL shortener: golden signals and SLO** in Grafana. The [monitoring guide](monitoring/README.md) explains the alerts, SLO, queries and fault injection.

## Terraform preview

Terraform creates a Kind cluster and an API/PostgreSQL preview in `pr-<number>`. CI validates, plans and scans the configuration, then tests and destroys the preview. The [Terraform guide](infra/README.md) covers local setup, state and teardown.

## Documentation

| Document | Content |
|---|---|
| [docs/architecture.md](docs/architecture.md) | components, data model, design decisions |
| [docs/contributing.md](docs/contributing.md) | branching strategy, commits, pull requests |
| [docs/requirements-tracking.md](docs/requirements-tracking.md) | progress against requirements R1 to R8 |
| [docs/runbook.md](docs/runbook.md) | procedures for alerts and common failures |
| [docs/incident-timeline.md](docs/incident-timeline.md) | UTC timeline, dashboard and alert captures |
| [docs/postmortem.md](docs/postmortem.md) | impact, root cause and follow-up actions |
| [monitoring/README.md](monitoring/README.md) | metrics, SLOs, alerts, dashboard, log queries |
| [docs/genai-usage.md](docs/genai-usage.md) | GenAI usage declaration |
| [app/shortener/README.md](app/shortener/README.md) | application internals: configuration, metrics, logs |
