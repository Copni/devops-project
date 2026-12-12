# GenAI usage declaration

Required by the subject (section 6). This file lists where generative AI was used, what it produced, and how the team checked it. It is updated as the project goes.

## Tool

Claude Code (Anthropic), model Claude Opus 5.5, run from VS Code on a team member's machine. It could read and write files in the repository, run commands (tests, Docker), and push branches and open pull requests when asked.

Commits produced with it carry the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

OpenAI Codex was used for the Terraform provisioning, CI, and documentation.

## Usage log

| Date | Task | What the AI produced | What the team did |
|---|---|---|---|
| 2026-12-08 | Choosing the application | Analysis of the subject and grading rubric; list of application ideas | Chose the URL shortener |
| 2026-12-08 | Test strategy | Approach to test redirects without real URLs (`example.com`, not following redirects, k6) | Validated the approach |
| 2026-12-08 | Backend (PR #2) | FastAPI code, unit tests, Dockerfile, `docker-compose.yml`, `app/shortener/README.md` | Chose Python and PostgreSQL; asked for local tests with Docker; reviewed and merged the PR |
| 2026-12-08 | CI pipeline (PR #3) | `.github/workflows/ci.yml`; base image update to `python:3.13.18-slim-trixie` | Asked for the pipeline in two steps; set up branch protection on `main`; review pending |
| 2026-12-08 | Documentation | README restructuring and the files in `docs/` | Review pending |
| 2026-12-12 | Kubernetes deployment (PR #7) | Secret and ConfigMap generators, frontend Deployment, Ingress, `k8s/deploy.sh` (SHA-pinned images, change-cause), README sections including hybrid / multi-cloud | Asked for the R4 gap analysis and its completion; reviewed the PR |
| 2026-12-12 | Observability | Fault injection in the API, monitoring stack (Helm values), ServiceMonitor, SLO recording rules and alerts, Grafana dashboard, Loki and Alloy, `monitoring/README.md`, `docs/runbook.md` | Asked for R6 following the Session 4 lab; review pending |
| 2026-12-12 | Automated deployment | `deploy` job in `ci.yml`, `k8s/smoke-test.sh`, README section | Asked for the automated deployment and its pull request; review pending |
| 2026-12-12 | Terraform preview | Kind cluster and Kubernetes preview configuration, CI, and setup documentation | Chose the local lab approach and a feature branch for review |
| 2026-12-12 | Incident exercise (R7) | Codex ran the bounded drill on local Kind, recorded Grafana, Prometheus and Loki evidence, and drafted the timeline and postmortem | Selected the HTTP 500 scenario and requested a separate branch and review |

## How the output was checked

- Every change goes through a pull request reviewed by a team member before reaching `main`.
- The AI ran the checks before handing over, and the results are in the pull request descriptions:
  - linters (ruff, hadolint, actionlint) and unit tests (11 tests, 91% coverage);
  - manual tests against a real PostgreSQL with Docker Compose: every endpoint, 1,000 links created concurrently, behaviour while the database is stopped;
  - Trivy scans of the dependencies and of the image.
- Facts in the documentation (measured behaviour, scan results) come from these runs, not from assumptions.
- Kubernetes and monitoring were tested on a kind cluster: zero-downtime rolling update under load, rollback, every dashboard query returning data, logs reaching Loki, and each alert fired by fault injection (error rate, latency, scaling to 0) then resolved after the rollback.
- Terraform changes were checked with `terraform fmt`, `terraform validate`, and the local cluster plan. The preview lifecycle is exercised by GitHub Actions.
