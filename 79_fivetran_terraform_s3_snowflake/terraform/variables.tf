variable "aws_region" {
  description = "AWS region of the S3 bucket"
  type        = string
  default     = "ap-northeast-1"
}

variable "snowflake_account_identifier" {
  description = "Snowflake account identifier that Fivetran connects to (<organization>-<account>)"
  type        = string
}
