# R7 incident timeline — spike in HTTP 500 responses

The 12 December 2026 drill ran in the `dev` namespace on Kind
(`kind-shortener`). The API image was built from commit
`0ca4c996784c2b57377348ebdf4e5cf570392ae8`. The `monitoring/traffic.sh`
script sent test traffic through the Ingress.

| Time (UTC) | Event | Observation |
|---|---|---|
| 14:51:10 | Baseline | Prometheus reports two API targets up. Creating test link `iax0a1b` returns `201` and following it returns `302`. The healthy API revision is `1`. |
| 14:53:11 | Fault injection | The five-minute `5xx` rate is 0%. The API Deployment receives `FAULT_ERROR_RATIO=0.5`. |
| 14:53:37 | First observed failure | Following the test link through the Ingress returns HTTP `500`. Request ID: `be933b00e1b0e9407ac030029c6ca872`. |
| 14:54:54 | Alert pending | FastBurn is observed in `pending`. Prometheus reports a start time of 14:54:23 UTC. The five-minute error rate is 15.5% at observation. |
| 14:56:54 | Alert firing | `ShortenerErrorBudgetFastBurn` is observed in `firing`, 3 min 43 s after injection. The five-minute `5xx` rate reaches 29.8%. |
| 14:57:07 | Mitigation | The rollback targets healthy revision `1`. By then, repeated checks of the test link have recorded 21 HTTP `500` responses. |
| 14:57:53 | Recovery verified | Both replicas are ready and the pod template no longer contains `FAULT_ERROR_RATIO`. The original link still redirects (`302`). A new link can be created (`201`) and followed (`302`). |
| 14:57:54 | Log correlation | Loki shows the HTTP `500` from 14:53:37 with the same request ID. |
| 14:59:39 | Post-rollback monitoring | FastBurn is still `firing`. The rolling five-minute error rate is 44.9% because the window still includes requests from the faulty period. |
| 15:02:37 | FastBurn resolves | FastBurn no longer appears in Prometheus's active alerts. The five-minute error rate is still 8.4% and SlowBurn is `pending`. |
| 15:03:26 | Incident closed | The five-minute `5xx` rate has returned to 0% and FastBurn remains inactive. Link creation and redirection were verified after the rollback. |

## Screenshots

- [Grafana dashboard showing 29.8% 5xx over five minutes and one firing alert](evidence/r7/grafana-during-incident.png)
- [FastBurn firing in Prometheus](evidence/r7/prometheus-fastburn-firing.png)

This LogQL query matches the HTTP `500` to the API log:

```logql
{namespace="dev", app="url-shortener"} | json | request_id = "be933b00e1b0e9407ac030029c6ca872"
```

## Repeat the drill

On the local demo cluster, follow the [Kubernetes setup](../README.md#deploy-on-kubernetes)
and [monitoring setup](../monitoring/README.md#install). Run
`monitoring/traffic.sh http://localhost:8088 1500` in a separate terminal.
Record the healthy revision and [inject the fault](../monitoring/README.md#fault-injection-alert-demos-incident-drills)
with `FAULT_ERROR_RATIO=0.5`. Roll back after capturing the firing alert or
after eight minutes, whichever comes first. Keep traffic running for the
runbook's recovery checks, then stop the generator.

See the [postmortem](postmortem.md) and [runbook](runbook.md#high-error-rate).
