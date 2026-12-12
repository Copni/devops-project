terraform {
  required_providers {
    kubernetes = {
      source = "hashicorp/kubernetes"
    }
    random = {
      source = "hashicorp/random"
    }
  }
}

variable "namespace" {
  type = string
}

variable "owner" {
  type = string
}

variable "expires" {
  type = string
}

variable "api_image" {
  type = string
}

locals {
  namespace   = kubernetes_namespace_v1.preview.metadata[0].name
  api_labels  = { app = "url-shortener" }
  db_labels   = { app = "postgres" }
  db_name     = "urlshortener"
  api_request = { cpu = "100m", memory = "128Mi" }
  api_limit   = { cpu = "500m", memory = "256Mi" }
  db_request  = { cpu = "100m", memory = "128Mi" }
  db_limit    = { cpu = "500m", memory = "512Mi" }
}

resource "kubernetes_namespace_v1" "preview" {
  metadata {
    name = var.namespace
    labels = {
      purpose = "preview"
      owner   = var.owner
      expires = var.expires
    }
  }
}

resource "kubernetes_resource_quota_v1" "preview" {
  metadata {
    name      = "preview"
    namespace = local.namespace
  }
  spec {
    hard = {
      pods                   = "4"
      "requests.cpu"         = "500m"
      "requests.memory"      = "1Gi"
      "limits.cpu"           = "2"
      "limits.memory"        = "2Gi"
      persistentvolumeclaims = "1"
      "requests.storage"     = "1Gi"
    }
  }
}

resource "kubernetes_limit_range_v1" "preview" {
  metadata {
    name      = "preview"
    namespace = local.namespace
  }
  spec {
    limit {
      type            = "Container"
      default_request = local.api_request
      default         = local.api_limit
      max             = local.db_limit
    }
  }
}

resource "random_password" "postgres" {
  length  = 32
  special = false
}

resource "kubernetes_secret_v1" "postgres" {
  metadata {
    name      = "postgres-secret"
    namespace = local.namespace
  }
  data = {
    POSTGRES_PASSWORD = random_password.postgres.result
  }
}

resource "kubernetes_config_map_v1" "app" {
  metadata {
    name      = "shortener-config"
    namespace = local.namespace
  }
  data = {
    APP_ENV       = "preview"
    BASE_URL      = "http://localhost:8000"
    LOG_LEVEL     = "INFO"
    POSTGRES_HOST = kubernetes_service_v1.postgres.metadata[0].name
    POSTGRES_PORT = "5432"
    POSTGRES_DB   = local.db_name
    POSTGRES_USER = local.db_name
  }
}

output "namespace" {
  value = local.namespace
}

output "api_service" {
  value = kubernetes_service_v1.api.metadata[0].name
}
