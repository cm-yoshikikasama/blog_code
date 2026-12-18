output "name" {
  description = "Name of the warehouse"
  value       = snowflake_warehouse.this.name
  depends_on  = [snowflake_grant_privileges_to_account_role.usage]
}
