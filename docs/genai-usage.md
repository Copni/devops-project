# GenAI usage declaration

GenAI use and verification for the ST2DCE submission.

## Tools

The team used Claude Code (Claude Opus 5.5) from VS Code and OpenAI Codex for repository changes and checks. AI-assisted commits use a `Co-Authored-By` trailer. The table identifies the work and its evidence.

## Usage log

| Date | Task | What the AI produced | What the team did |
|---|---|---|---|
| 2026-12-08 | Choosing the application | Analysis of the subject and grading rubric; list of application ideas | Chose the URL shortener |
| 2026-12-08 | Test strategy | Approach to test redirects without real URLs (`example.com`, not following redirects, k6) | Validated the approach |
| 2026-12-08 | Backend | FastAPI, tests, Dockerfile, Compose and API guide | Chose Python and PostgreSQL. [PR #2](https://github.com/Copni/devops-project/pull/2) records 11 passing tests, 91% coverage, 1,000 concurrent link creations and a database outage and recovery check. |
| 2026-12-08 | CI pipeline (PR #3) | `.github/workflows/ci.yml` and the API base image update | Set up branch protection. [CI passed](https://github.com/Copni/devops-project/actions/runs/48083482383) and [PR #3 was approved](https://github.com/Copni/devops-project/pull/3#pullrequestreview-6243377714). |
| 2026-12-08 | Documentation | README restructuring and the files in `docs/` | Reviewed and approved the documentation in [PR #6](https://github.com/Copni/devops-project/pull/6#pullrequestreview-6313032889). |
| 2026-12-12 | Kubernetes deployment (PR #7) | Secret and ConfigMap generators, frontend Deployment, Ingress, `k8s/deploy.sh` (SHA-pinned images, change-cause), README sections including hybrid / multi-cloud | Asked for the R4 gap analysis and its completion; reviewed the PR |
| 2026-12-12 | Observability | API fault injection, monitoring stack, Grafana dashboard, alerts and runbook | Requested R6 following the Session 4 lab. [PR #9](https://github.com/Copni/devops-project/pull/9) records the Kind checks for scraping, dashboard queries, Loki logs and alert recovery. |
| 2026-12-12 | Automated deployment | CI deploy job, `k8s/smoke-test.sh` and README section | [PR #11](https://github.com/Copni/devops-project/pull/11) records local checks against a healthy deployment, a wrong SHA and injected 500s. The [Ingress smoke test passed on main](https://github.com/Copni/devops-project/actions/runs/48991602232/job/150687664352#step:9:1). |
| 2026-12-12 | Terraform preview | Codex wrote the Kind and preview configuration, CI and setup guide | Chose the local Kind approach. `fmt`, `validate` and the cluster plan passed locally. The [CI run](https://github.com/Copni/devops-project/actions/runs/48980391106) verified create, smoke test and destroy. |
| 2026-12-12 | Incident exercise (R7) | Codex ran the Kind drill, captured evidence and drafted both incident documents | Selected the HTTP 500 scenario. The [incident timeline](incident-timeline.md) shows FastBurn firing, a Loki log match and the rollback checks. |
