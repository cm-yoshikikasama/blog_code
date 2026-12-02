# 76_snowflake_share_quoted_identifiers

Sample that reproduces an error on a secure view shared with Secure Data Sharing, when the consumer session sets `QUOTED_IDENTIFIERS_IGNORE_CASE = TRUE`, and avoids it by setting the parameter on the provider schema.

The view body refers to a table with a double-quoted lowercase name (`"raw_app"."orders"`). The provider keeps the default `FALSE`, so the table is stored in lowercase. When the consumer session is `TRUE`, the name is read as `RAW_APP.ORDERS` and the SELECT fails. Setting `QUOTED_IDENTIFIERS_IGNORE_CASE = FALSE` on the provider schema `SHARE_LAYER` makes the SELECT return the row while the consumer session stays `TRUE`.

You need two Snowflake accounts in the same organization (provider and consumer) and a role that can create databases and shares on each. The SQL uses ACCOUNTADMIN.

## Layout

| File | Account | Purpose |
| --- | --- | --- |
| `sql/01_provider_create_share.sql` | Provider | Creates the lowercase table, the secure view `SHARE_LAYER.ORDERS`, and the share, and adds the consumer account |
| `sql/02_consumer_select_error.sql` | Consumer | Creates a database from the share and runs the SELECT with the session set to `FALSE`, then `TRUE` (the second one fails) |
| `sql/03_provider_alter_view_error.sql` | Provider | Tries to set the parameter on the view with `ALTER VIEW` (fails with an insufficient privileges error) |
| `sql/04_provider_set_schema_false.sql` | Provider | Sets `QUOTED_IDENTIFIERS_IGNORE_CASE = FALSE` on the schema `SHARE_LAYER` |
| `sql/05_consumer_select_success.sql` | Consumer | Runs the SELECT again with the session set to `TRUE` (succeeds) |
| `sql/06_consumer_cleanup.sql` | Consumer | Unsets the session parameter and drops the shared database |
| `sql/07_provider_cleanup.sql` | Provider | Drops the share and the database |

## Steps

Run the files in number order, each in the account shown in the table. Before you run them, replace the placeholders.

- In `01_provider_create_share.sql`, replace `<org_name>.<consumer_account_name>` with the consumer account identifier.
- In `02_consumer_select_error.sql`, replace `<org_name>.<provider_account_name>` with the provider account identifier.

You can find the identifiers with `SELECT CURRENT_ORGANIZATION_NAME(), CURRENT_ACCOUNT_NAME();` in each account.

The objects that this sample creates are prefixed with `CM_KASAMA_QI_`.

## Clean up

Run `06_consumer_cleanup.sql` in the consumer account first, then `07_provider_cleanup.sql` in the provider account.
