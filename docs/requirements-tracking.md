# Requirements tracking

Progress against the requirements of the subject. ✅ done · 🟡 partly done · ⬜ to do.

## Application constraints

| Constraint | Status | Where |
|---|---|---|
| At least two components | ✅ | API + PostgreSQL (`docker-compose.yml`) |
| `/health` endpoint | ✅ | `/health` (liveness) and `/ready` (readiness) |
| Metrics endpoint | ✅ | `/metrics`, Prometheus format |
| Structured JSON logs on stdout | ✅ | `app/shortener/logging_config.py` |

## R1. Version control and collaboration (2 pts)

| Item | Status | Notes |
|---|---|---|
| Clear branching strategy | ✅ | [contributing.md](contributing.md) |
| Merge requests reviewed before `main` | ✅ | `main` protected; PR #1 and #2 merged through pull requests |
| Readable history, every member contributes | 🟡 | Conventional Commits; contributions to balance over the next tasks |
| `.gitignore`, no secrets committed | ✅ | `.env` ignored, `.env.example` with placeholders only |

## R2. CI/CD pipeline (4 pts)

| Item | Status | Notes |
|---|---|---|
| Build and unit tests | ✅ | `Unit tests` job, coverage ≥ 80% enforced |
| Static analysis / lint | ✅ | ruff, hadolint |
| Security scan (dependencies and image) | ✅ | Trivy `fs` and `image` |
| Image push with immutable tag (commit SHA) | ✅ | `ghcr.io/copni/devops-project:<sha>`, on `main` only |
| Automated deployment to one environment | ✅ | `Deploy to dev and smoke test` job: every push to `main` deploys both images of the commit with `k8s/deploy.sh` to a Kind `dev` environment and runs `k8s/smoke-test.sh` through the Ingress. Terraform also deploys a disposable preview on pull requests. |
| Pipeline fails on test or critical scan failure | ✅ | CRITICAL vulnerabilities fail the build; add the jobs as required checks on `main` |

## R3. Containerization (1 pt)

| Item | Status | Notes |
|---|---|---|
| Optimized Dockerfile (multi-stage or minimal base) | ✅ | multi-stage, slim base |
| Non-root user, no secrets in the image | ✅ | uid 10001, checked by the CI smoke test |
| `.dockerignore` and pinned versions | ✅ | whitelist `.dockerignore`; base image and Python dependencies pinned |

## R4. Kubernetes deployment (3 pts)

| Item | Status | Notes |
|---|---|---|
| Deployment, Service, ConfigMap, Secret | ✅ | `k8s/base/` (Kustomize); Secret generated from the git-ignored `k8s/overlays/dev/secret.env` |
| Liveness and readiness probes | ✅ | API `/health` and `/ready`, frontend `/healthz`, PostgreSQL `pg_isready` |
| Resource requests and limits | ✅ | on every container |
| 2 replicas, rolling update | ✅ | API and frontend; `maxUnavailable: 0`, tested with no failed request under load |
| Hybrid / multi-cloud explanation | ✅ | README, "Extending to a hybrid or multi-cloud setup" |
| Traceability, rollout history | ✅ | `k8s/deploy.sh`: image tag = commit SHA, `change-cause` annotation, `rollout undo` tested |

## R5. Infrastructure as Code (3 pts)

Terraform provisions the Kind cluster and a disposable API/PostgreSQL
environment. Inputs, outputs, and local state are documented in
[infra/README.md](../infra/README.md). The Terraform workflow runs validation,
planning, and a create/smoke-test/destroy cycle.

## R6. Observability (3 pts)

| Item | Status | Notes |
|---|---|---|
| Metrics collected, Grafana dashboard | ✅ | kube-prometheus-stack, `ServiceMonitor`; dashboard `monitoring/dashboards/url-shortener.json` (four golden signals, SLO, logs) |
| Two symptom-based alerts | ✅ | four: error budget fast/slow burn, high latency, service unavailable (`monitoring/k8s/prometheus-rules.yaml`) |
| SLO for at least one indicator | ✅ | availability 99% over 30 days, p95 latency < 500 ms, with recording rules and error budget |
| Centralized logs with documented queries | ✅ | Loki + Alloy; LogQL queries in `monitoring/README.md` |

## R7. Incident and postmortem (3 pts)

✅ A Kind drill injected HTTP 500 responses, triggered FastBurn and verified
recovery after a rollback. See the [incident timeline](incident-timeline.md),
the [postmortem](postmortem.md), and the [runbook](runbook.md) covering four
failure scenarios.

## R8. Documentation and reproducibility (1 pt)

🟡 The README covers setup, deployment and teardown for Kubernetes and the Terraform preview. Complete the end-to-end instructions with the monitoring and incident exercises.

## Submission

| Item | Status |
|---|---|
| Video demo (5 to 8 min) | ⬜ |
| Individual contribution statement | ⬜ |
| GenAI usage declaration | 🟡 [genai-usage.md](genai-usage.md), kept up to date |
