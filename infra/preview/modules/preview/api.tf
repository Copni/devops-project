resource "kubernetes_deployment_v1" "api" {
  metadata {
    name      = "url-shortener"
    namespace = local.namespace
  }

  spec {
    replicas               = 2
    revision_history_limit = 5

    selector {
      match_labels = local.api_labels
    }

    strategy {
      type = "RollingUpdate"
      rolling_update {
        max_surge       = "1"
        max_unavailable = "0"
      }
    }

    template {
      metadata {
        labels = local.api_labels
      }
      spec {
        automount_service_account_token = false
        enable_service_links            = false

        security_context {
          run_as_non_root = true
          run_as_user     = 10001
          run_as_group    = 10001
          seccomp_profile {
            type = "RuntimeDefault"
          }
        }

        container {
          name              = "api"
          image             = var.api_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 8000
          }
          env_from {
            config_map_ref {
              name = kubernetes_config_map_v1.app.metadata[0].name
            }
          }
          env_from {
            secret_ref {
              name = kubernetes_secret_v1.postgres.metadata[0].name
            }
          }
          resources {
            requests = local.api_request
            limits   = local.api_limit
          }
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            capabilities {
              drop = ["ALL"]
            }
          }
          startup_probe {
            http_get {
              path = "/health"
              port = "http"
            }
            period_seconds    = 3
            failure_threshold = 30
          }
          liveness_probe {
            http_get {
              path = "/health"
              port = "http"
            }
            period_seconds = 10
          }
          readiness_probe {
            http_get {
              path = "/ready"
              port = "http"
            }
            period_seconds    = 5
            failure_threshold = 2
          }
        }
      }
    }
  }

  timeouts {
    create = "5m"
    update = "5m"
  }

  depends_on = [kubernetes_stateful_set_v1.postgres]
}

resource "kubernetes_service_v1" "api" {
  metadata {
    name      = "url-shortener"
    namespace = local.namespace
  }

  spec {
    type     = "ClusterIP"
    selector = local.api_labels
    port {
      name        = "http"
      port        = 80
      target_port = "http"
    }
  }
}
