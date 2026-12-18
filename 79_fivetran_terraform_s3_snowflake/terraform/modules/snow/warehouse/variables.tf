variable "warehouse_name" {
  description = "Name of the warehouse"
  type        = string
}

variable "usage_role_names" {
  description = "Roles that receive USAGE on the warehouse"
  type        = set(string)
}
