output "bucket_name" {
  description = "Name of the S3 bucket"
  value       = aws_s3_bucket.this.id
}

output "iam_role_arn" {
  description = "ARN of the IAM role that Fivetran assumes"
  value       = aws_iam_role.fivetran.arn
  # ポリシーを付けたあとに値を返す
  depends_on = [aws_iam_role_policy.fivetran]
}
