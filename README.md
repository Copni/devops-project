# URL Shortener: DevOps project

ST2DCE project: a small URL shortener used as the workload for a complete DevOps toolchain (CI/CD, containers, Kubernetes, Terraform, observability, incident management). The application is deliberately simple; the work is on how it is built, shipped and operated.

> **Status:** the application, CI, Kubernetes deployment manifests, Terraform preview and monitoring (metrics, dashboard, alerts, SLO, logs) are in place. See [docs/requirements-tracking.md](docs/requirements-tracking.md) for the incident work.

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
k8s/                  Kubernetes manifests (Kustomize) and deploy script
infra/                Terraform for Kind and ephemeral previews
monitoring/           Prometheus, Grafana, Loki: Helm values, alert rules, dashboard
load-tests/           k6 scripts (to do)
docs/                 architecture, contributing guide, GenAI declaration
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
| `Lint` | `ruff check`, `ruff format --check`, `hadolint` on both Dockerfiles | any lint error |
| `Unit tests` | `pytest` with coverage; JUnit and coverage reports uploaded as artifacts | a test fails or coverage < 80% |
| `Frontend lint and tests` | ESLint, type check, Vitest with coverage, production build | any error |
| `Dependency scan (Trivy)` | `trivy fs` on the Python and npm dependencies | a CRITICAL vulnerability is found |
| `Build, scan and push image` | builds the API image tagged with the commit SHA, `trivy image`, smoke test (`/health` returns the SHA, container runs as uid 10001), pushes to `ghcr.io/copni/devops-project:<sha>` | a CRITICAL fixable vulnerability is found, or the smoke test fails |
| `Build, scan and push frontend image` | same for `ghcr.io/copni/devops-project-frontend:<sha>` (nginx, uid 101, security headers checked) | same |
| `Deploy to dev and smoke test` | on `main` only: creates a Kind cluster with the Ingress controller, deploys both images of the commit with `k8s/deploy.sh`, runs `k8s/smoke-test.sh` through the Ingress, then destroys the cluster | the rollout does not complete, or the smoke test fails |

The image jobs only run if the lint, test and scan jobs pass, and they only push on `main`. Pull requests build and scan the images without pushing them. HIGH vulnerabilities are reported in the logs but do not fail the build. Images are only tagged with the full commit SHA (no `latest`), so every deployed image points to exactly one commit (`org.opencontainers.image.revision` label).

### Automated deployment

Every push to `main` is deployed to the `dev` environment (visible in the repository's *Environments* / *Deployments* page) once both images are pushed:

1. A Kind cluster is created on the runner from `k8s/kind-config.yaml`, with the ingress-nginx controller.
2. A random database password is generated into `k8s/overlays/dev/secret.env` (masked in the logs).
3. Both images of the commit are pulled from GHCR and loaded into the cluster.
4. `IMAGE_TAG=<sha> k8s/deploy.sh dev` deploys them and waits for the rollout, exactly as a person would locally.
5. `k8s/smoke-test.sh` checks the environment through the Ingress: `/health` reports the deployed SHA, `/ready`, the frontend, ten links created and followed (a single 5xx fails the job), `/metrics` not exposed.
6. The rollout history goes to the job summary; on failure, pods, events and logs are printed. The cluster is always destroyed.

The project has no permanent cluster, so the `dev` environment lives for the duration of the job. To deploy to a real cluster, only steps 1 and 3 change (a kubeconfig stored as an environment secret, and the cluster pulls from GHCR itself); steps 4 and 5 stay the same. The smoke test can also be run by hand against the local cluster: `k8s/smoke-test.sh http://localhost:8088`.

## Deploy on Kubernetes

Manifests in `k8s/`, assembled with Kustomize (built into `kubectl`):

```
k8s/
├── base/                  # shared by every environment
│   ├── deployment.yaml    # API: 2 replicas, rolling update, probes, requests/limits
│   ├── service.yaml       # API ClusterIP service
│   ├── frontend.yaml      # frontend Deployment (2 replicas) + Service
│   ├── postgres.yaml      # PostgreSQL StatefulSet + headless Service + 1Gi volume
│   ├── ingress.yaml       # single entry point, same routing as compose/gateway.conf
│   └── kustomization.yaml # + ConfigMap generator (non-secret settings)
├── overlays/dev/          # "dev" namespace, public URL, Secret generator
├── kind-config.yaml       # local cluster with the Ingress published on :8088
└── deploy.sh              # deploys an overlay pinned to one commit SHA
```

| Requirement | Where |
|---|---|
| Deployment, Service | `base/deployment.yaml`, `base/frontend.yaml`, `base/service.yaml`, `base/postgres.yaml` |
| ConfigMap | `configMapGenerator` in `base/kustomization.yaml`, merged by the overlay |
| Secret | `secretGenerator` in `overlays/dev/kustomization.yaml`, built from the git-ignored `secret.env` |
| Liveness / readiness probes | API: `/health` (startup + liveness), `/ready` (readiness, checks the DB); frontend: `/healthz`; PostgreSQL: `pg_isready` |
| Requests and limits | on every container |
| 2 replicas, rolling update | API and frontend: `replicas: 2`, `maxSurge: 1`, `maxUnavailable: 0`, `preStop` delay so no request is dropped |
| Traceability | image tag = commit SHA, `kubernetes.io/change-cause` and `app.kubernetes.io/version` set by `deploy.sh`, `revisionHistoryLimit: 5` |

The ConfigMap and the Secret are generated with a content hash in their name: changing a setting rolls the pods automatically. The password is only applied by PostgreSQL when its volume is first initialised: to change it afterwards, run `ALTER USER` in the database first, then update `secret.env` and redeploy.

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
k8s/deploy.sh dev                  # images of the current commit, pulled from GHCR
BUILD_LOCAL=1 k8s/deploy.sh dev    # or: build the images locally and load them into kind
```

Open http://localhost:8088. Images are pulled from GHCR, which only holds commits pushed to `main` (the GHCR packages must be public, or use `BUILD_LOCAL=1`). To deploy another commit: `IMAGE_TAG=<sha> k8s/deploy.sh dev`.

### Check, roll back, destroy

```bash
kubectl -n dev get pods -L app.kubernetes.io/version     # which commit each pod runs
kubectl -n dev rollout history deployment/url-shortener  # one revision per deployed commit
curl -s localhost:8088/health                            # also returns the version (commit SHA)

kubectl -n dev rollout undo deployment/url-shortener     # back to the previous revision
kubectl -n dev rollout undo deployment/url-shortener --to-revision=2

kubectl delete namespace dev                             # remove the application (and its data)
kind delete cluster --name shortener                     # remove the whole cluster
```

### Extending to a hybrid or multi-cloud setup

The design only relies on portable Kubernetes APIs, so the same manifests can run on any conformant cluster: kind locally, an on-premises cluster, EKS, GKE or AKS.

- **One overlay per target.** `base/` stays common; each environment or cloud gets an overlay (`overlays/aws-prod`, `overlays/onprem`...) that only changes what differs: namespace, public URL, replicas, `storageClassName`, Ingress class and annotations.
- **Images.** Images are immutable and identified by commit SHA in one registry (GHCR) that every cluster can pull from. A registry mirror per cloud (ECR, Artifact Registry, ACR) can be added for latency or resilience without changing the tags.
- **Stateless application tier.** The API and frontend keep no state, so they can run in several clusters at once behind a global load balancer or DNS (Route 53, Cloud DNS, Azure Front Door) with health checks on `/ready`.
- **Data.** The database is the only stateful part. In production it moves out of the cluster to a managed PostgreSQL (RDS, Cloud SQL, Azure Database) with cross-region read replicas. Only `POSTGRES_HOST` in the overlay's ConfigMap changes. One cloud owns the primary for writes.
- **Secrets.** The `secret.env` file is replaced by a secret manager per cloud (AWS Secrets Manager, Vault...) synchronised into the same `postgres-secret` by External Secrets Operator, so the Deployments do not change.
- **Ingress.** The Ingress resource is controller-agnostic: each cluster can use its own controller (cloud load balancer, Traefik, Gateway API). Note that the ingress-nginx project used locally is retired upstream; it is only a local test controller here.
- **Delivery and operations.** In a multi-cloud setup, Terraform modules could provision each provider's cluster, namespaces and DNS. CI could deploy the same SHA to every cluster, or a GitOps tool could sync each cluster from its overlay. Prometheus and Loki could send data from each cluster to a central Grafana.

## Monitoring

Prometheus, Alertmanager and Grafana (kube-prometheus-stack), Loki and Grafana Alloy for logs, installed in the `monitoring` namespace of the same cluster:

```bash
monitoring/install.sh                                              # after the application is deployed
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80  # http://localhost:3001, user admin
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

- **Dashboard** "URL shortener: golden signals and SLO" (`monitoring/dashboards/url-shortener.json`): traffic, errors, latency, saturation, SLO and error budget, logs.
- **SLOs:** 99% of requests without a 5xx over 30 days; p95 latency under 500 ms.
- **Alerts** (symptom-based, each linked to [docs/runbook.md](docs/runbook.md)): error budget fast burn and slow burn, high latency, service unavailable.
- **Logs:** JSON logs collected by Alloy into Loki, with example queries.

Details, PromQL and LogQL queries, fault injection for alert demos: [monitoring/README.md](monitoring/README.md).

## Terraform preview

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
| [docs/runbook.md](docs/runbook.md) | what to do for each alert and failure scenario |
| [monitoring/README.md](monitoring/README.md) | metrics, SLOs, alerts, dashboard, log queries |
| [docs/genai-usage.md](docs/genai-usage.md) | GenAI usage declaration |
| [app/shortener/README.md](app/shortener/README.md) | application internals: configuration, metrics, logs |
