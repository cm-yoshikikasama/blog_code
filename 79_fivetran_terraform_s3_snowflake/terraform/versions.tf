terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    snowflake = {
      source  = "snowflakedb/snowflake"
      version = "~> 2.18"
    }
    fivetran = {
      source  = "fivetran/fivetran"
      version = "~> 1.9.58"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }
  # stateはこのディレクトリのterraform.tfstateに置く(.gitignoreで除外)
}
