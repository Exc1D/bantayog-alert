resource "google_logging_metric" "audit_export_failure_count" {
  project = var.project_id
  name    = "bantayog/audit_export_failure_count"
  filter  = "resource.type=\"cloud_run_revision\" jsonPayload.code=\"SCHEDULED_JOB_FAILED\" jsonPayload.data.job=\"auditExportBatch\""

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
    unit        = "1"
  }
}

# Fired by hand with `gcloud logging write`, which logs under the "global" resource.
resource "google_logging_metric" "test_alert_trigger" {
  project = var.project_id
  name    = "bantayog/test_alert_trigger"
  filter  = "resource.type=\"global\" jsonPayload.event=\"SYNTHETIC_ALERT_TEST\""

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
    unit        = "1"
  }
}
