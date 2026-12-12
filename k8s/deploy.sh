#!/usr/bin/env bash
# Deploys a k8s overlay with both images pinned to one commit SHA, then waits
# for the rollout. The SHA and the commit subject are recorded in the
# kubernetes.io/change-cause annotation, so `kubectl rollout history` shows
# which commit each revision runs.
#
# Usage:  k8s/deploy.sh [overlay]            (default overlay: dev)
# Environment variables:
#   IMAGE_TAG     commit SHA of the images to deploy (default: git HEAD)
#   REGISTRY      image registry prefix (default: ghcr.io/copni)
#   BUILD_LOCAL=1 build both images locally and load them into the kind cluster
#                 instead of pulling them from the registry
#   KIND_CLUSTER  kind cluster name (default: shortener)
set -euo pipefail

cd "$(dirname "$0")/.."

OVERLAY="${1:-dev}"
NAMESPACE="${NAMESPACE:-$OVERLAY}"
TAG="${IMAGE_TAG:-$(git rev-parse HEAD)}"
REGISTRY="${REGISTRY:-ghcr.io/copni}"
API_IMAGE="$REGISTRY/devops-project"
FRONTEND_IMAGE="$REGISTRY/devops-project-frontend"
CAUSE="$(git log -1 --format=%s "$TAG" 2>/dev/null || echo "image $TAG")"
CAUSE="${CAUSE//\"/\'}"

if [[ ! -f "k8s/overlays/$OVERLAY/secret.env" ]]; then
  echo "error: k8s/overlays/$OVERLAY/secret.env is missing." >&2
  echo "       cp k8s/overlays/$OVERLAY/secret.env.example k8s/overlays/$OVERLAY/secret.env and set the password." >&2
  exit 1
fi

if [[ "${BUILD_LOCAL:-0}" == "1" ]]; then
  if [[ -n "$(git status --porcelain)" ]]; then
    echo "warning: uncommitted changes; the images tagged $TAG will not match that commit exactly." >&2
  fi
  docker build --build-arg APP_VERSION="$TAG" -t "$API_IMAGE:$TAG" .
  docker build -t "$FRONTEND_IMAGE:$TAG" app/frontend
  kind load docker-image --name "${KIND_CLUSTER:-shortener}" "$API_IMAGE:$TAG" "$FRONTEND_IMAGE:$TAG"
fi

# Temporary kustomization on top of the overlay: sets the image tags and the
# traceability metadata without modifying any committed file.
mkdir -p k8s/.deploy
cat > k8s/.deploy/kustomization.yaml <<YAML
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../overlays/$OVERLAY
images:
  - name: ghcr.io/copni/devops-project
    newName: $API_IMAGE
    newTag: "$TAG"
  - name: ghcr.io/copni/devops-project-frontend
    newName: $FRONTEND_IMAGE
    newTag: "$TAG"
patches:
  - target:
      kind: Deployment
    patch: |-
      apiVersion: apps/v1
      kind: Deployment
      metadata:
        name: any
        annotations:
          kubernetes.io/change-cause: "$TAG: $CAUSE"
      spec:
        template:
          metadata:
            labels:
              app.kubernetes.io/version: "$TAG"
YAML

kubectl apply -k k8s/.deploy

kubectl -n "$NAMESPACE" rollout status statefulset/postgres --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/url-shortener --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/frontend --timeout=180s

kubectl -n "$NAMESPACE" rollout history deployment/url-shortener
echo "Deployed $TAG to namespace $NAMESPACE."
