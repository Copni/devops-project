# GenAI usage declaration

This declaration covers section 6 of the project brief. It records what AI tools contributed, which decisions the team made and how the team verified the results.

[Tools](#tools) - [Usage log](#usage-log) - [Verification](#verification)

## Tools

| Tool | Project use |
|---|---|
| **Claude Code** (Anthropic, Claude Opus 5.5) | Ran in VS Code on a team member's machine. It could edit repository files, run tests and Docker commands and, on request, push branches and open pull requests. |
| **OpenAI Codex** | Assisted with Terraform provisioning, CI, the incident exercise and documentation. |

Following the [contribution guidelines](contributing.md), commits produced with Claude Code carry this trailer.

```text
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Usage log

The team updates this log as work progresses. Review notes reflect the status recorded on each date.

### 8 December 2026 - Application and CI

| Task | AI contribution | Team decisions and review |
|---|---|---|
| **Application choice** | Analysed the brief and grading rubric and proposed several applications. | Chose a URL shortener. |
| **Test strategy** | Proposed using `example.com` and checking redirects without following them, including in k6 tests. | Validated the approach. |
| **Backend** - [PR #2](https://github.com/Copni/devops-project/pull/2) | Wrote the FastAPI service, unit tests, Dockerfile, `docker-compose.yml` and [backend README](../app/shortener/README.md). | Chose Python and PostgreSQL, requested local Docker tests, then reviewed and merged the PR. |
| **CI pipeline** - [PR #3](https://github.com/Copni/devops-project/pull/3) | Wrote the [CI workflow](../.github/workflows/ci.yml) and updated the base image to `python:3.13.18-slim-trixie`. | Requested a two-step pipeline and enabled branch protection on `main`. **Review pending.** |
| **Documentation** | Restructured the [project README](../README.md) and drafted the files in `docs/`. | **Review pending.** |

### 12 December 2026 - Infrastructure and operations

| Task | AI contribution | Team decisions and review |
|---|---|---|
| **Kubernetes (R4)** - [PR #7](https://github.com/Copni/devops-project/pull/7) | Added Secret and ConfigMap generators, the frontend Deployment and Ingress. Wrote [deploy.sh](../k8s/deploy.sh) with SHA-pinned images and change-cause annotations. Documented hybrid and multi-cloud deployment options. | Asked the assistant to identify and address gaps in R4, then reviewed the PR. |
| **Observability (R6)** | Added API fault injection, Helm values, a ServiceMonitor, SLO recording rules, alerts, a Grafana dashboard, Loki and Alloy. Wrote the [monitoring guide](../monitoring/README.md) and [runbook](runbook.md). | Requested an implementation based on the Session 4 lab. **Review pending.** |
| **Automated deployment** | Added the `deploy` job to the CI workflow, wrote the [smoke test](../k8s/smoke-test.sh) and documented deployment in the README. | Requested automated deployment and a pull request. **Review pending.** |
| **Terraform preview** | Prepared the local kind cluster configuration, Kubernetes preview environment, CI integration and [setup guide](../infra/README.md). | Chose a local lab environment and a feature branch for review. |
| **Incident exercise (R7)** | Codex ran a bounded drill on a local kind cluster, collected evidence from Grafana, Prometheus and Loki, and drafted the [timeline](incident-timeline.md) and [postmortem](postmortem.md). | Selected the HTTP 500 scenario and requested a separate branch and review. |

### 16 December 2026 - Documentation

Codex reorganised this declaration by date, added links to project files and pull requests, and grouped verification results by area at the team's request. **Review pending.**

## Verification

A team member reviews each pull request before it reaches `main`. AI assistants ran checks before handing over changes and recorded the results in pull request descriptions. The documentation draws on those runs for measured behaviour and scan results.

| Area | Checks and observations |
|---|---|
| **Code quality** | Ran Ruff, Hadolint and actionlint. The unit test suite comprised **11 tests** with **91% coverage**. |
| **API and database** | Tested every endpoint against PostgreSQL in Docker Compose, created **1,000 links concurrently** and checked API behaviour while the database was stopped. |
| **Security** | Scanned dependencies and the container image with Trivy. |
| **Kubernetes** | Verified a rolling update under load with **zero downtime** and tested rollback on a local kind cluster. |
| **Monitoring** | Confirmed that every dashboard query returned data and that logs reached Loki. Fault injection triggered alerts for elevated error rate, high latency and scaling to zero. All alerts cleared after rollback. |
| **Terraform** | Ran `terraform fmt` and `terraform validate` and checked the local cluster plan. GitHub Actions exercises the preview environment lifecycle. |
