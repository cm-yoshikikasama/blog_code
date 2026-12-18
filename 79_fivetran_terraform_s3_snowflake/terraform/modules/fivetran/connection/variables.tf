variable "group_id" {
  description = "ID of the Fivetran group whose destination receives the data"
  type        = string
}

variable "service" {
  description = "Connector service ID (e.g. s3)"
  type        = string
}

variable "config" {
  description = "Service-specific connection settings. The provider validates field names against the Connector Metadata API at plan time"
  type        = any
}

variable "sync_interval_minutes" {
  description = "Minutes between syncs"
  type        = number
}
