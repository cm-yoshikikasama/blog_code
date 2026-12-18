resource "fivetran_group" "this" {
  name = var.group_name
}

resource "fivetran_destination_v2" "this" {
  group_id         = fivetran_group.this.id
  service          = "snowflake"
  region           = var.region
  time_zone_offset = var.time_zone_offset
  run_setup_tests  = true

  config = {
    host     = var.host
    port     = 443
    database = var.database
    user     = var.user
    role     = var.role
    auth     = "KEY_PAIR"
  }

  # write-onlyの属性なので秘密鍵はstateに保存されない。versionを変えたときだけFivetranへ送る
  config_secrets = {
    private_key = var.private_key
  }
  config_secrets_version = var.private_key_version
}
