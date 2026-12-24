variable "project_id" {
  type        = string
  description = "GCP project ID"
}

variable "location" {
  type        = string
  default     = "asia-southeast1"
  description = "BigQuery dataset location"
}

variable "functions_runtime_sa_email" {
  type        = string
  description = "Email of the account the deployed functions run as (granted dataset write access)"
}
