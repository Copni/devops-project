# Runbook: URL shortener

One section per alert (the alerts link here). Each one: what users see, quick checks, how to mitigate first, then how to find the cause. **Mitigate before investigating:** restoring service comes first, the root cause can be found afterwards from the logs and metrics.

Useful access (see [monitoring/README.md](../monitoring/README.md)):

```bash
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80                       # dashboard
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090  # alerts, queries
```

Common commands (namespace `dev`; replace it for another environment):

```bash
kubectl -n dev get pods -L app.kubernetes.io/version            # pods and the commit they run
kubectl -n dev rollout history deployment/url-shortener          # what was deployed, when
kubectl -n dev logs deployment/url-shortener --tail=50           # recent logs (one pod)
kubectl -n dev rollout undo deployment/url-shortener             # back to the previous version
kubectl -n dev get events --sort-by=.lastTimestamp | tail -20
```

## High error rate

Alerts: `ShortenerErrorBudgetFastBurn` (critical), `ShortenerErrorBudgetSlowBurn` (warning).

**Symptoms:** a share of requests gets HTTP 500 (link creation fails, redirects fail). Dashboard: "Error ratio" in red, error budget dropping.

**Quick checks (2 min):**

1. Did it start with a deployment? Dashboard annotations ("API rollout") and `kubectl -n dev rollout history deployment/url-shortener`.
2. Which routes fail? Dashboard "Traffic" panel, or in Prometheus: `sum by (handler) (rate(http_requests_total{job="url-shortener", status="5xx"}[5m]))`.
3. What do the logs say? Grafana Explore → Loki: `{namespace="dev", app="url-shortener", level=~"ERROR|WARNING"}`.
4. Is the database reachable? `curl -s localhost:8088/ready` and `kubectl -n dev get pods -l app=postgres`.

**Mitigation:**

- **Started with a deployment** → roll back immediately: `kubectl -n dev rollout undo deployment/url-shortener`, then `kubectl -n dev rollout status deployment/url-shortener`. A configuration change (`kubectl set env`, ConfigMap) is rolled back the same way, since it creates a new revision.
- **Database errors** (`database unreachable`, `OperationalError` in the logs) → see [Database unavailable](#database-unavailable).
- **No recent change, errors on all pods** → restart the API: `kubectl -n dev rollout restart deployment/url-shortener`.

**Verify:** confirm both API replicas are ready and the faulty setting is
absent from the Deployment. From the Ingress, check that a known short
link still redirects and that creating and following a new link works.
Keep traffic running until the five-minute error ratio is below 1% and
the alert has resolved in Prometheus.

**Then:** find the root cause in the logs of the faulty version, open an issue, write the postmortem if users were affected.

## High latency

Alert: `ShortenerHighLatency` (warning).

**Symptoms:** pages and redirects are slow, p95 above 500 ms.

**Quick checks:**

1. Recent deployment? (same as above).
2. Saturation: dashboard "CPU and memory used / limit". At 100% of the CPU limit the pods are throttled.
3. Slow requests in the logs: `{namespace="dev", app="url-shortener"} | json | duration_ms > 500`: one route or all of them?
4. Database: PostgreSQL pod CPU and memory, `kubectl -n dev top pod` (if metrics-server is installed).

**Mitigation:**

- Started with a deployment → `kubectl -n dev rollout undo deployment/url-shortener`.
- Pods throttled because of traffic → add replicas: `kubectl -n dev scale deployment/url-shortener --replicas=4` (and raise the CPU limit in `k8s/base/deployment.yaml` afterwards if needed).
- Database slow → see [Database unavailable](#database-unavailable).

**Verify:** p95 back under 500 ms on the dashboard, alert resolved.

## Service unavailable

Alert: `ShortenerUnavailable` (critical).

**Symptoms:** the site returns 503 from the Ingress, or does not answer at all. Prometheus cannot scrape any API pod.

**Quick checks:**

1. `kubectl -n dev get pods -l app=url-shortener`: are the pods running, crashing (`CrashLoopBackOff`), pending, or failing to pull their image (`ImagePullBackOff`)?
2. `kubectl -n dev describe pod <pod>`: events at the bottom (OOMKilled, failed probes, image not found, unschedulable).
3. `kubectl -n dev logs <pod> --previous`: logs of the crashed container.

**Mitigation:**

- `ImagePullBackOff` or crash after a deployment → `kubectl -n dev rollout undo deployment/url-shortener`. With `maxUnavailable: 0` the old pods normally keep serving during a failed rollout: check that they are still there.
- `OOMKilled` → raise the memory limit in `k8s/base/deployment.yaml` and redeploy; meanwhile roll back if it started with a new version.
- Pods running but not ready → it is the database: see below.
- Deployment scaled to 0 or deleted → `k8s/deploy.sh dev` redeploys the current commit.

**Verify:** `kubectl -n dev get deploy url-shortener` shows 2/2, `curl -s localhost:8088/health` answers, the alert resolves.

## Database unavailable

No dedicated alert: it shows up as `ShortenerErrorBudgetFastBurn` (requests fail) and then `ShortenerUnavailable` (readiness probes fail, the pods are removed from the Service).

**Symptoms:** `/ready` returns 503, logs contain `readiness check failed: database unreachable`.

**Quick checks:**

1. `kubectl -n dev get pods -l app=postgres` and `kubectl -n dev logs postgres-0 --tail=50`.
2. `kubectl -n dev get pvc`: is the volume bound? Is it full? (`kubectl -n dev exec postgres-0 -- df -h /var/lib/postgresql/data`)
3. Password: `password authentication failed` in the API logs means the Secret and the database password differ (see the README: the password is only set when the volume is created).

**Mitigation:**

- Pod crashed or stuck → `kubectl -n dev delete pod postgres-0` (the StatefulSet recreates it, the data stays on the volume). Expect 10 to 20 s of errors; the API reconnects by itself.
- Volume full → increase `storage` in `k8s/base/postgres.yaml` (if the storage class allows expansion) or clean up old data.
- Password mismatch → restore the previous `secret.env` and redeploy.

**Verify:** `curl -s localhost:8088/ready` returns `{"status":"ready"}`, both API pods ready, error ratio back to 0.
