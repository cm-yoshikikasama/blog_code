resource "fivetran_connection_v2" "this" {
  group_id                 = var.group_id
  service                  = var.service
  destination_schema_names = "FIVETRAN_NAMING"
  run_setup_tests          = true
  config                   = var.config

  schedule = {
    schedule_type = "INTERVAL"
    interval      = var.sync_interval_minutes
  }
}

# fivetran_connection_v2は一時停止の状態で作られるため、同期を始めるには別リソースで再開する
resource "fivetran_connection_v2_pause_state" "this" {
  connection_id = fivetran_connection_v2.this.id
  paused        = false
}
