locals {
  # 1 year, matching event logs in docs/runbooks/data-privacy.md.
  audit_retention_ms = 365 * 24 * 60 * 60 * 1000
}

resource "google_bigquery_dataset" "audit" {
  dataset_id                 = "bantayog_audit"
  project                    = var.project_id
  location                   = var.location
  delete_contents_on_destroy = false

  # Listing access explicitly drops BigQuery's default entries, which let every
  # project viewer read the audit log. Project-level IAM grants still apply.
  access {
    role          = "OWNER"
    special_group = "projectOwners"
  }

  access {
    role          = "roles/bigquery.dataEditor"
    user_by_email = var.functions_runtime_sa_email
  }

  # Do not set default_table_expiration_ms: it deletes whole tables, not old
  # rows, and deletion_protection does not stop it.
}

resource "google_bigquery_table" "streaming_events" {
  dataset_id          = google_bigquery_dataset.audit.dataset_id
  table_id            = "streaming_events"
  project             = var.project_id
  deletion_protection = true

  # Partitioned by load time, so BigQuery drops old rows a day at a time.
  time_partitioning {
    type          = "DAY"
    expiration_ms = local.audit_retention_ms
  }

  schema = jsonencode([
    { name = "event_type", type = "STRING", mode = "REQUIRED" },
    { name = "actor_uid", type = "STRING", mode = "REQUIRED" },
    { name = "session_id", type = "STRING", mode = "NULLABLE" },
    { name = "target_collection", type = "STRING", mode = "NULLABLE" },
    { name = "target_document_id", type = "STRING", mode = "NULLABLE" },
    { name = "metadata", type = "STRING", mode = "NULLABLE" },
    { name = "occurred_at", type = "INTEGER", mode = "REQUIRED" },
    { name = "inserted_at", type = "TIMESTAMP", mode = "NULLABLE" }
  ])
}

resource "google_bigquery_table" "batch_events" {
  dataset_id          = google_bigquery_dataset.audit.dataset_id
  table_id            = "batch_events"
  project             = var.project_id
  deletion_protection = true

  # Partitioned by load time, so BigQuery drops old rows a day at a time.
  time_partitioning {
    type          = "DAY"
    expiration_ms = local.audit_retention_ms
  }

  schema = jsonencode([
    { name = "log_name", type = "STRING", mode = "REQUIRED" },
    { name = "resource", type = "STRING", mode = "NULLABLE" },
    { name = "payload", type = "STRING", mode = "NULLABLE" },
    { name = "timestamp", type = "TIMESTAMP", mode = "NULLABLE" }
  ])
}
