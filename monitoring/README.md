# Monitoring

Metrics, dashboards, alerts and logs for the URL shortener, on the same Kubernetes cluster.

```mermaid
flowchart LR
    api["API pods<br/>/metrics, JSON logs on stdout"]
    sm[ServiceMonitor] -.->|selects| api
    prom[Prometheus] -->|scrape every 15 s| api
    prom -->|rules: SLIs + alerts| am[Alertmanager]
    alloy[Grafana Alloy] -->|tail container logs<br/>parse JSON level| loki[Loki]
    graf[Grafana] --> prom
    graf --> loki
```

| Path | Content |
|---|---|
| `install.sh` | installs everything below, idempotent |
| `kustomization.yaml` | the project's monitoring objects: ServiceMonitor, rules, dashboard ConfigMap (`kubectl apply -k monitoring`) |
| `helm/kube-prometheus-stack.yaml` | Prometheus, Alertmanager, Grafana (+ Loki data source), kube-state-metrics, node-exporter |
| `helm/loki.yaml`, `helm/alloy.yaml` | Loki (single binary, 7 days retention) and the Alloy log collector |
| `k8s/servicemonitor.yaml` | tells Prometheus to scrape the API Service, port `http`, every 15 s, in every namespace |
| `k8s/prometheus-rules.yaml` | SLI recording rules and the four alerts |
| `dashboards/url-shortener.json` | Grafana dashboard, loaded automatically (ConfigMap labelled `grafana_dashboard`) |
| `traffic.sh` | traffic generator for demos |

## Install

Prerequisites: the kind cluster and the application deployed (see the main README), `helm` ≥ 3.14, about 4 GB of RAM for Docker.

```bash
monitoring/install.sh          # 5 to 10 minutes the first time (image downloads)

kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80 &
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d; echo
# http://localhost:3001, user admin -> Dashboards -> "URL shortener: golden signals and SLO"

kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 &
# http://localhost:9090/targets: serviceMonitor/monitoring/url-shortener/0 shows 2/2 UP
```

Uninstall: `helm -n monitoring uninstall alloy loki monitoring && kubectl delete namespace monitoring`.

## Metrics

Exposed by the API on `/metrics` (not reachable through the Ingress: Prometheus scrapes the pods directly).

| Metric | Type | Labels |
|---|---|---|
| `http_requests_total` | counter | `handler` (route template, e.g. `/{code}`), `method`, `status` (`2xx`, `4xx`, `5xx`) |
| `http_request_duration_highr_seconds` | histogram | none (many buckets, used for percentiles) |
| `http_request_duration_seconds` | histogram | `handler`, `method` (few buckets) |
| `shortener_links_created_total` | counter | |
| `shortener_redirects_total` | counter | `result` (`found`, `not_found`) |

Labels use the route template, never the short code or the full URL: one series per route, not one per link (bounded cardinality).

## SLOs

| SLI | SLO | Error budget |
|---|---|---|
| Availability: share of requests answered without a 5xx (4xx are client errors and do not count) | **99% over 30 days** | 1% of requests, about 7 h 12 min of full outage per 30 days |
| Latency: 95th percentile of request duration | **under 500 ms** | |

Recording rules (`k8s/prometheus-rules.yaml`) precompute the SLIs per namespace: `shortener:requests:rate5m`, `shortener:errors:ratio_rate{5m,30m,1h,6h,30d}`, `shortener:latency:p95_5m`.

## Alerts

All alerts are symptom-based (what users experience), each one links to its section of [docs/runbook.md](../docs/runbook.md).

| Alert | Condition | Severity |
|---|---|---|
| `ShortenerErrorBudgetFastBurn` | error ratio > 14.4% over 1 h **and** over 5 min, for 2 min (2% of the monthly budget burnt per hour) | critical |
| `ShortenerErrorBudgetSlowBurn` | error ratio > 6% over 6 h **and** over 30 min, for 15 min | warning |
| `ShortenerHighLatency` | p95 > 500 ms for 5 min | warning |
| `ShortenerUnavailable` | no API pod can be scraped for 2 min | critical |

The two burn-rate alerts follow the multi-window method of the Google SRE workbook: the long window proves the problem is significant, the short one that it is still happening (the alert resolves quickly after a fix). `for:` filters out short spikes, and `severity` separates what must wake someone up (critical) from what can wait for working hours (warning): both reduce alert fatigue.

## Dashboard

`URL shortener: golden signals and SLO`, with a namespace selector (dev, previews):

- **SLO row:** 30-day availability, error budget left, traffic, error ratio, p95 latency, firing alerts.
- **Golden signals:** traffic per route, errors (5xx ratio, with 4xx for comparison), latency (p50, p95, p99), saturation (CPU and memory used / limit per pod).
- **Pods and logs:** available replicas and restarts, live API errors and warnings from Loki.
- Deployments of the API are shown as annotations on every graph.

## Example PromQL queries

```promql
# Traffic: requests per second
sum(rate(http_requests_total{job="url-shortener"}[5m]))

# Errors: share of 5xx
sum(rate(http_requests_total{job="url-shortener", status="5xx"}[5m]))
  / sum(rate(http_requests_total{job="url-shortener"}[5m]))

# Latency: 95th percentile
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_highr_seconds_bucket{job="url-shortener"}[5m])))

# Saturation: memory per pod
sum by (pod) (container_memory_working_set_bytes{namespace="dev", container="api"})
```

## Logs (Loki)

Alloy collects the stdout of every pod and adds the labels `namespace`, `pod`, `container`, `app`. For the API, the JSON `level` field is also turned into a label. Queries for Grafana → Explore → Loki:

```logql
# All API logs, JSON fields extracted (request_id, method, path, status, duration_ms)
{namespace="dev", app="url-shortener"} | json

# Errors only
{namespace="dev", app="url-shortener", level="ERROR"}

# Server errors returned to users
{namespace="dev", app="url-shortener"} | json | status >= 500

# Slow requests (over 500 ms)
{namespace="dev", app="url-shortener"} | json | duration_ms > 500

# Follow one request (the id is returned in the x-request-id response header)
{namespace="dev", app="url-shortener"} | json | request_id = "01a927434c8d3bdeef83f69d1f80f11f"

# Log lines per level, per minute
sum by (level) (count_over_time({namespace="dev", app="url-shortener"}[1m]))

# Paths returning the most 5xx in the last 15 minutes
topk(5, sum by (path) (count_over_time({namespace="dev", app="url-shortener"} | json | status >= 500 [15m])))

# Database connection problems
{namespace="dev", app="url-shortener"} |= "database"
```

## Fault injection (alert demos, incident drills)

The API can be made to fail on purpose with two environment variables (off by default, never applied to `/health`, `/ready`, `/metrics`, so the pods stay in service):

```bash
monitoring/traffic.sh &                                                          # traffic
kubectl -n dev set env deployment/url-shortener FAULT_ERROR_RATIO=0.3          # 30% of requests -> 500
kubectl -n dev set env deployment/url-shortener FAULT_DELAY_MAX_SECONDS=2      # up to 2 s extra latency
# ShortenerErrorBudgetFastBurn fires after about 3 minutes, ShortenerHighLatency after about 6
kubectl -n dev rollout undo deployment/url-shortener                           # mitigate: roll back
```
