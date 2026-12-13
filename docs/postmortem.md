# Postmortem — spike in HTTP 500 responses

## Context

The R7 drill ran in the `dev` namespace on the Kind cluster `shortener`.
Test traffic created and followed short links through the Ingress.

## Impact and detection

Repeated checks of the test link returned 21 HTTP 500 responses before
the rollback. When `ShortenerErrorBudgetFastBurn` fired 3 min 43 s after
injection, the five-minute `5xx` rate had risen from 0% to 29.8%. Grafana's
30-day panel uses the history available on the demo cluster.

The [incident timeline](incident-timeline.md) includes UTC timestamps, the Loki query and screenshots.

## Mitigation and recovery

The rollback restored the healthy revision. At 14:57:53 UTC, both pods
were ready, the fault setting was gone and the Ingress checks passed.
The incident closed at 15:03:26 UTC after the five-minute `5xx` rate
returned to 0% and FastBurn was inactive. Earlier errors remained in
the rolling window after service recovered. See the [runbook checks](runbook.md#high-error-rate).

## Root cause — five whys

1. **Why did requests fail?** The middleware returned HTTP 500 before
   the application route ran.
2. **Why did the middleware return errors?** The drill revision set
   `FAULT_ERROR_RATIO=0.5`.
3. **Why did both replicas receive the change?** The environment
   variable was in the Deployment's pod template, so the rolling update
   applied it to both replicas.
4. **Why could the rollout appear healthy?** The probes check the
   process and access to PostgreSQL. Fault injection skips those endpoints.
5. **Why did the failure surface in user traffic?** At the time of the
   drill, the deployment did not check link creation or redirection
   through the Ingress after configuration changes. FastBurn detected
   errors in application traffic.

The fault setting caused the errors. The drill exposed a gap between
Kubernetes rollout health and the checks users rely on.

## Follow-up actions

| Action | Proposed owner | Due date | Status and acceptance criteria |
|---|---|---|---|
| Test the link flow through the Ingress after deploying to `dev`. | Ali (R7) | 2026-12-19 | **Delivered.** The `dev` job creates and follows ten links. Any HTTP 5xx fails the test. [PR #11](https://github.com/Copni/devops-project/pull/11) |
| Restrict fault injection in shared deployments. | Ali (R7) | 2026-12-22 | **Open.** Reject ordinary deployment manifests with a nonzero fault setting. Keep fault injection available on the demo cluster. |
