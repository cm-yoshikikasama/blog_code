variable "group_name" {
  description = "Name of the Fivetran group. A group has exactly one destination"
  type        = string
}

variable "host" {
  description = "Snowflake host name (<organization>-<account>.snowflakecomputing.com)"
  type        = string
}

variable "database" {
  description = "Snowflake database that Fivetran loads into"
  type        = string
}

variable "user" {
  description = "Snowflake user that Fivetran connects as"
  type        = string
}

variable "role" {
  description = "Snowflake role that Fivetran uses"
  type        = string
}

variable "private_key" {
  description = "Private key of the Snowflake user in PKCS#8 PEM"
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "private_key_version" {
  description = "Version of private_key. Change it to send a new key to Fivetran"
  type        = number
}

variable "region" {
  description = "Fivetran region that processes the data (e.g. GCP_ASIA_NORTHEAST1)"
  type        = string
}

variable "time_zone_offset" {
  description = "Time zone offset used for the Fivetran sync schedule (e.g. +9)"
  type        = string
}
