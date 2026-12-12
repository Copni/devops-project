#!/usr/bin/env bash
# Installs the monitoring stack in the "monitoring" namespace, then the
# project's ServiceMonitor, alert rules and Grafana dashboard.
#   Metrics: kube-prometheus-stack (Prometheus, Alertmanager, Grafana)
#   Logs:    Loki (single binary) + Grafana Alloy (collector)
# Idempotent: run it again after changing a values file, rule or dashboard.
set -euo pipefail

cd "$(dirname "$0")"

KPS_VERSION=96.2.1
LOKI_VERSION=7.7.0
ALLOY_VERSION=1.16.1

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null
helm repo add grafana https://grafana.github.io/helm-charts >/dev/null
helm repo update prometheus-community grafana >/dev/null

kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -

helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring --version "$KPS_VERSION" -f helm/kube-prometheus-stack.yaml --wait --timeout 10m
helm upgrade --install loki grafana/loki \
  --namespace monitoring --version "$LOKI_VERSION" -f helm/loki.yaml --wait --timeout 10m
helm upgrade --install alloy grafana/alloy \
  --namespace monitoring --version "$ALLOY_VERSION" -f helm/alloy.yaml --wait --timeout 5m

kubectl apply -k .

echo
echo "Grafana:    kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80   -> http://localhost:3001"
echo "            user admin, password: kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d"
echo "Prometheus: kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090"
echo "Alerts:     kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-alertmanager 9093:9093"
