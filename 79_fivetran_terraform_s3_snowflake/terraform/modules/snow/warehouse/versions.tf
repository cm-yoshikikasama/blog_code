terraform {
  required_version = ">= 1.11"

  required_providers {
    snowflake = {
      source = "snowflakedb/snowflake"
    }
  }
}
