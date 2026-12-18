output "name" {
  description = "Name of the service user"
  value       = snowflake_service_user.this.name
  depends_on  = [snowflake_grant_account_role.to_user]
}
