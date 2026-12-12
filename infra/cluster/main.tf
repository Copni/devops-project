terraform {
  required_version = "~> 1.11.0"
  backend "local" {}

  required_providers {
    kind = {
      source  = "tehcyx/kind"
      version = "0.13.0"
    }
  }
}

variable "cluster_name" {
  type        = string
  description = "Name of the local Kind cluster."
  default     = "devops-project"
}

variable "kubeconfig_path" {
  type        = string
  description = "Absolute path for the dedicated cluster kubeconfig."
}

resource "kind_cluster" "preview" {
  name            = var.cluster_name
  node_image      = "kindest/node:v1.34.11@sha256:44e222ee2132dab25ff87301682f89eb82c7880ea3a1bf543bfe9708fd08d67d"
  wait_for_ready  = true
  kubeconfig_path = var.kubeconfig_path
}

output "cluster_name" {
  value = kind_cluster.preview.name
}

output "cluster_context" {
  value = kind_cluster.preview.context_name
}

output "kubeconfig_path" {
  value = var.kubeconfig_path
}
