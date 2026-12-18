output "name" {
  description = "Name of the database"
  value       = snowflake_database.this.name
  depends_on  = [snowflake_grant_privileges_to_account_role.loader]
}
