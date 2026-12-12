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

## Kubernetes deployment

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
- **Delivery and operations.** The cluster, namespaces and DNS are created by Terraform with one module per provider (see `infra/`). The CI deploys the same SHA to every cluster, or a GitOps tool such as Argo CD syncs each cluster from its overlay. Prometheus and Loki in each cluster send data to a central Grafana, so all clusters are monitored in one place.
