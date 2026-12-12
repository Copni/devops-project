terraform {
  required_version = "~> 1.11.0"
  backend "local" {}

  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "2.38.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "3.7.2"
    }
  }
}

provider "kubernetes" {
  config_path    = var.kubeconfig_path
  config_context = var.kube_context
}

variable "kubeconfig_path" {
  type        = string
  description = "Absolute path to the dedicated Kind kubeconfig."
}

variable "kube_context" {
  type        = string
  description = "Explicit Kind context for this preview."

  validation {
    condition     = can(regex("^kind-.+$", var.kube_context))
    error_message = "Use an explicit Kind context."
  }
}

variable "pr_number" {
  type        = string
  description = "Positive pull request number used in the namespace name."

  validation {
    condition     = can(regex("^[1-9][0-9]{0,59}$", var.pr_number))
    error_message = "Use a positive PR number of at most 60 digits."
  }
}

variable "owner" {
  type        = string
  description = "Owner recorded as a Kubernetes label."

  validation {
    condition     = can(regex("^[A-Za-z0-9]([A-Za-z0-9_.-]{0,61}[A-Za-z0-9])?$", var.owner))
    error_message = "Use a valid non-empty Kubernetes label value."
  }
}

variable "expires" {
  type        = string
  description = "Informational expiry label in YYYY-MM-DD format."

  validation {
    condition = (
      can(regex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", var.expires)) &&
      can(formatdate("YYYY-MM-DD", "${var.expires}T00:00:00Z"))
    )
    error_message = "Use a valid YYYY-MM-DD date."
  }
}

variable "api_image" {
  type        = string
  description = "Versioned API image already available to Kind, or pullable by the node."

  validation {
    condition = (
      can(regex(":[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$", var.api_image)) &&
      !endswith(lower(var.api_image), ":latest")
    )
    error_message = "Provide an explicit image tag other than latest."
  }
}

module "preview" {
  source = "./modules/preview"

  namespace = "pr-${var.pr_number}"
  owner     = var.owner
  expires   = var.expires
  api_image = var.api_image
}

output "namespace" {
  value = module.preview.namespace
}

output "api_service" {
  value = module.preview.api_service
}

output "port_forward" {
  value = "kubectl --kubeconfig \"${var.kubeconfig_path}\" --context ${var.kube_context} -n ${module.preview.namespace} port-forward svc/${module.preview.api_service} 8000:80"
}
