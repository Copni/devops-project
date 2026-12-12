# Terraform preview on Kind

The `cluster` configuration creates a dedicated, one-node Kind cluster using
Docker. The `preview` configuration connects to the live cluster and deploys a
`pr-<number>` namespace with two FastAPI replicas, PostgreSQL, a PVC, internal
services, and resource quotas. The API uses the image built from this repository.

## Prerequisites

- Docker with a running Linux container engine, such as Docker Desktop.
- Terraform 1.11.4, Kind CLI 0.33.0, kubectl 1.34.11, and Git.
- Free local port 8000 for the smoke test. Use a fresh cluster name if
  `devops-project` already exists outside this Terraform state.

## Create and deploy

Run from the repository root in one shell. Use the same inputs for cleanup.

### Bash

```bash
mkdir -p "$PWD/infra/cluster/.terraform"
export TF_VAR_cluster_name=devops-project
export TF_VAR_kubeconfig_path="$PWD/infra/cluster/.terraform/kubeconfig.yaml"
export TF_VAR_pr_number=42 TF_VAR_owner=devops-project
export TF_VAR_expires=$(date -u +%F)
sha=$(git rev-parse HEAD)
export TF_VAR_api_image="url-shortener:$sha"

terraform -chdir=infra/cluster init -lockfile=readonly
terraform -chdir=infra/cluster plan
terraform -chdir=infra/cluster apply
export TF_VAR_kube_context=$(terraform -chdir=infra/cluster output -raw cluster_context)
docker build --build-arg "APP_VERSION=$sha" -t "$TF_VAR_api_image" .
kind load docker-image --name "$TF_VAR_cluster_name" "$TF_VAR_api_image"
terraform -chdir=infra/preview init -lockfile=readonly
terraform -chdir=infra/preview plan
terraform -chdir=infra/preview apply
```

### PowerShell

```powershell
New-Item -ItemType Directory -Force infra/cluster/.terraform | Out-Null
$env:TF_VAR_cluster_name = 'devops-project'
$env:TF_VAR_kubeconfig_path = Join-Path (Get-Location).Path 'infra/cluster/.terraform/kubeconfig.yaml'
$env:TF_VAR_pr_number = '42'
$env:TF_VAR_owner = 'devops-project'
$env:TF_VAR_expires = [DateTime]::UtcNow.ToString('yyyy-MM-dd')
$sha = git rev-parse HEAD
$env:TF_VAR_api_image = "url-shortener:$sha"

terraform -chdir=infra/cluster init -lockfile=readonly
terraform -chdir=infra/cluster plan
terraform -chdir=infra/cluster apply
$env:TF_VAR_kube_context = terraform -chdir=infra/cluster output -raw cluster_context
docker build --build-arg "APP_VERSION=$sha" -t $env:TF_VAR_api_image .
kind load docker-image --name $env:TF_VAR_cluster_name $env:TF_VAR_api_image
terraform -chdir=infra/preview init -lockfile=readonly
terraform -chdir=infra/preview plan
terraform -chdir=infra/preview apply
```

## Verify and destroy

Run `terraform -chdir=infra/preview output -raw port_forward` and copy the
printed command into the deployment shell. While it runs, open
<http://localhost:8000/docs> or use the following commands in another terminal.
On PowerShell, use `curl.exe` for the HTTP checks.

```bash
curl -fsS http://localhost:8000/health
curl -fsS http://localhost:8000/ready
```

Use the OpenAPI page to send a `POST /api/shorten` request with a body such as
`{"url":"https://example.com/preview"}`. Expect HTTP 201 and a short URL hosted
on localhost. A request to that short URL should return HTTP 302 with the
original URL in its `Location` header.

Stop the port-forward and run these commands from the original shell. The first
command deletes the namespace and its database data. The second removes the
dedicated cluster.

```text
terraform -chdir=infra/preview destroy
terraform -chdir=infra/cluster destroy
```

## State and CI lifecycle

The example uses a local state file per root. For simultaneous local previews,
run each from a separate checkout of the same configuration. Set a distinct
PR number in each one and point the preview inputs at the shared Kind
kubeconfig and context. Keep that cluster running until all previews are
destroyed. The preview expiry label records a date for operators. GitHub
Actions destroys its preview at the end of each run, including failed smoke
tests, and the hosted runner is disposable.

Local state and saved plans can contain the generated PostgreSQL password.
The cluster state also contains cluster credentials. Keep these files and the
kubeconfig private, preserve local state until cleanup is complete, and exclude
them from Git and CI artifacts. A shared long-lived environment should use a
remote backend with restricted access, encryption, and locking.

The [Terraform workflow](../.github/workflows/terraform.yml) runs
`fmt`, `validate`, a cluster plan, and a Trivy configuration scan before the
integration job. The integration job creates an isolated cluster, plans and
deploys the SHA-tagged backend, tests creation and redirection of a URL, and
checks cleanup of the namespace, persistent volume and cluster.
