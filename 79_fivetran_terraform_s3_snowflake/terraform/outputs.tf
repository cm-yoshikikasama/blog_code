output "bucket_name" {
  value = module.s3_source.bucket_name
}

output "connection_id" {
  value = module.s3_connection.id
}
