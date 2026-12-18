variable "database_name" {
  description = "Name of the database"
  type        = string
}

variable "loader_role_names" {
  description = "Roles that create schemas and load tables in the database"
  type        = set(string)
}
