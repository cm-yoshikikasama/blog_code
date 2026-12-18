resource "snowflake_database" "this" {
  name = var.database_name
}

# Fivetranがこのデータベースを参照し、スキーマを作成するための権限
resource "snowflake_grant_privileges_to_account_role" "loader" {
  for_each          = var.loader_role_names
  account_role_name = each.value
  privileges        = ["CREATE SCHEMA", "MONITOR", "USAGE"]

  on_account_object {
    object_type = "DATABASE"
    object_name = snowflake_database.this.name
  }
}
