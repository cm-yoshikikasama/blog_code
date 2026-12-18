################################################################################
# 共通の値
################################################################################

locals {
  # S3ではテーブルごとにフォルダを分ける。connectionはこのフォルダの下を読む
  s3_prefix       = "raw/"
  sample_data_dir = "${path.module}/../data/raw"
  # Fivetranの処理リージョンと、そのリージョンの接続元IP。リージョンを変えるときは両方を変える
  fivetran_region    = "GCP_ASIA_NORTHEAST1"
  fivetran_ip_ranges = ["34.146.10.144/29"]
  # 鍵ペアを入れ替えるときに1つ増やす
  fivetran_user_key_version = 1
}

# 鍵ペアはapplyのたびに作り直されるが、stateには保存されない。
# Snowflakeの公開鍵とFivetranの秘密鍵は、key_versionを変えたapplyで同じ鍵ペアから送られる
ephemeral "tls_private_key" "fivetran_user" {
  algorithm = "RSA"
  rsa_bits  = 2048
}

################################################################################
# AWS: Fivetranが読み取るS3バケットとIAMロール
################################################################################

data "aws_caller_identity" "current" {}

# 外部IDはgroup IDを使う。S3 connectionはexternal_idを省略するとgroup IDを外部IDとして送る
module "s3_source" {
  source = "./modules/aws/s3_source"

  bucket_name          = "cm-kasama-fivetran-src-${data.aws_caller_identity.current.account_id}"
  iam_role_name        = "cm-kasama-fivetran-s3-read-role"
  fivetran_external_id = module.snowflake_destination.group_id
}

resource "aws_s3_object" "sample" {
  for_each = fileset(local.sample_data_dir, "**/*.csv")

  bucket = module.s3_source.bucket_name
  key    = "${local.s3_prefix}${each.value}"
  source = "${local.sample_data_dir}/${each.value}"
  etag   = filemd5("${local.sample_data_dir}/${each.value}")
}

################################################################################
# Snowflake: Fivetranが書き込むロール・ウェアハウス・データベース・サービスユーザー
################################################################################

module "fivetran_role" {
  source = "./modules/snow/functional_role"

  role_name = "CM_KASAMA_FIVETRAN_ROLE"
}

module "warehouse" {
  source = "./modules/snow/warehouse"

  warehouse_name   = "CM_KASAMA_FIVETRAN_WH"
  usage_role_names = [module.fivetran_role.name]
}

module "database" {
  source = "./modules/snow/database"

  database_name     = "CM_KASAMA_FIVETRAN_DB"
  loader_role_names = [module.fivetran_role.name]
}

module "fivetran_user" {
  source = "./modules/snow/service_user"

  user_name              = "CM_KASAMA_FIVETRAN_USER"
  role_name              = module.fivetran_role.name
  default_warehouse      = module.warehouse.name
  network_policy_name    = "CM_KASAMA_FIVETRAN_NP"
  allowed_ip_list        = local.fivetran_ip_ranges
  rsa_public_key_pem     = ephemeral.tls_private_key.fivetran_user.public_key_pem
  rsa_public_key_version = local.fivetran_user_key_version
}

################################################################################
# Fivetran: groupとSnowflake destination、S3 connection
################################################################################

module "snowflake_destination" {
  source = "./modules/fivetran/snowflake_destination"

  group_name          = "cm_kasama_s3_to_snowflake"
  host                = "${var.snowflake_account_identifier}.snowflakecomputing.com"
  database            = module.database.name
  user                = module.fivetran_user.name
  role                = module.fivetran_role.name
  private_key         = ephemeral.tls_private_key.fivetran_user.private_key_pem_pkcs8
  private_key_version = local.fivetran_user_key_version
  region              = local.fivetran_region
  time_zone_offset    = "+9"
}

# connectionは作成時にS3の読み取りをテストするので、IAMポリシーとdestinationの作成後に作る
module "s3_connection" {
  source = "./modules/fivetran/connection"

  group_id              = module.snowflake_destination.group_id
  service               = "s3"
  sync_interval_minutes = 1440

  config = {
    schema = "s3_raw"
    # connectionの名前は<schema>.<table>になる。テーブル名はfilesのtable_nameで決まる
    table               = "raw"
    bucket              = module.s3_source.bucket_name
    prefix              = local.s3_prefix
    auth_type           = "IAM_ROLE"
    role_arn            = module.s3_source.iam_role_arn
    file_type           = "csv"
    file_mapping_method = "DEFINE_PER_TABLE"
    files = [
      {
        table_name   = "orders"
        file_pattern = ".*orders/orders_.*\\.csv"
      },
      {
        table_name   = "customers"
        file_pattern = ".*customers/customers_.*\\.csv"
      },
    ]
    on_error = "fail"
  }
}
