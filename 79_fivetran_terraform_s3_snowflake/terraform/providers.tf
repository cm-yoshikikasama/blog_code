provider "aws" {
  region = var.aws_region
}

provider "snowflake" {
  # 組織名・アカウント名・ユーザー・認証情報はSNOWFLAKE_*環境変数で渡す
  role = "ACCOUNTADMIN"
  # 公開鍵をwrite-onlyの属性(rsa_public_key_wo)で渡すために必要。実験的な機能で、プレビュー扱い
  experimental_features_enabled = ["WRITE_ONLY_ATTRIBUTES"]
}

provider "fivetran" {
  # APIキーとシークレットはFIVETRAN_APIKEY・FIVETRAN_APISECRET環境変数で渡す
}
