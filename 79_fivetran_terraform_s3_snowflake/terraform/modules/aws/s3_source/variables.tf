variable "bucket_name" {
  description = "Name of the S3 bucket that Fivetran reads files from"
  type        = string
}

variable "iam_role_name" {
  description = "Name of the IAM role that Fivetran assumes to read the bucket"
  type        = string
}

variable "fivetran_external_id" {
  description = "External ID that the trust policy requires in AssumeRole"
  type        = string
}
