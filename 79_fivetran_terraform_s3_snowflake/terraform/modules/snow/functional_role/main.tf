resource "snowflake_account_role" "this" {
  name = var.role_name
}

resource "snowflake_grant_account_role" "to_sysadmin" {
  role_name        = snowflake_account_role.this.name
  parent_role_name = "SYSADMIN"
}
