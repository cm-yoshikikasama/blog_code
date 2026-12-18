# ユーザー単位のネットワークポリシーはアカウント単位のポリシーより優先される
resource "snowflake_network_policy" "this" {
  name            = var.network_policy_name
  allowed_ip_list = var.allowed_ip_list
}

resource "snowflake_service_user" "this" {
  name              = var.user_name
  default_role      = var.role_name
  default_warehouse = var.default_warehouse
  network_policy    = snowflake_network_policy.this.name
  # write-onlyの属性なので公開鍵はstateに保存されない。versionを変えたときだけSnowflakeへ送る
  # Snowflakeに登録する公開鍵はPEMのヘッダー・フッター・改行を除いた本文だけ
  rsa_public_key_wo         = replace(var.rsa_public_key_pem, "/-----[A-Z ]+-----|\n/", "")
  rsa_public_key_wo_version = var.rsa_public_key_version

  # FivetranはバイナリをBASE64で送るので入力形式を合わせる。タイムスタンプは形式を自動判定させる
  binary_input_format    = "BASE64"
  timestamp_input_format = "AUTO"
}

resource "snowflake_grant_account_role" "to_user" {
  role_name = var.role_name
  user_name = snowflake_service_user.this.name
}
