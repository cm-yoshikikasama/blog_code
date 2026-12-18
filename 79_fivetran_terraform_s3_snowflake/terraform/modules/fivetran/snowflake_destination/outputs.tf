output "group_id" {
  description = "ID of the Fivetran group"
  # destinationの属性を参照するので、destinationの作成後に値を返す
  value = fivetran_destination_v2.this.group_id
}
