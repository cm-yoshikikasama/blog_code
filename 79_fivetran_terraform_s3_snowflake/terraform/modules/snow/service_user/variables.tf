variable "user_name" {
  description = "Name of the service user"
  type        = string
}

variable "role_name" {
  description = "Functional role granted to the user and set as its default role"
  type        = string
}

variable "default_warehouse" {
  description = "Default warehouse of the user"
  type        = string
}

variable "network_policy_name" {
  description = "Name of the user-level network policy"
  type        = string
}

variable "allowed_ip_list" {
  description = "Source IP ranges allowed to log in as the user"
  type        = list(string)
}

variable "rsa_public_key_pem" {
  description = "RSA public key of the user in PEM format"
  type        = string
  ephemeral   = true
}

variable "rsa_public_key_version" {
  description = "Version of rsa_public_key_pem. Change it to send a new key to Snowflake"
  type        = number
}
