# 78_dbt_check_project_conventions

Sample dbt v2 project that checks project conventions with `dbt check`.

The models follow a medallion layout (bronze sources, silver staging and intermediate, gold marts). The `checks/` directory has one SQL file per convention. Each check queries the dbt Information Schema with `{{ info_schema() }}` and fails when it returns at least one row. dbt runs the checks on DuckDB inside dbt, so `dbt check` does not connect to Snowflake.

## Layout

| Path                          | Purpose                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checks/`                     | One check per convention (4 checks) and their descriptions in `_checks.yml`                                                                                   |
| `models/bronze/tpch/`         | Source definitions                                                                                                                                            |
| `models/silver/staging/tpch/` | Staging models                                                                                                                                                |
| `models/silver/intermediate/` | Intermediate model                                                                                                                                            |
| `models/gold/marts/`          | Mart model                                                                                                                                                    |
| `seeds/`                      | CSV files that `dbt seed` loads as the source tables                                                                                                          |
| `setup/`                      | SQL that creates and drops the `CM_KASAMA_DBT_CHECK_SAMPLE` database                                                                                          |
| `profiles.yml`                | `sf` target for dbt Projects on Snowflake. `account` and `user` are dummy values: dbt requires them at startup, and `dbt check` does not connect to Snowflake |
| `.mise.toml`                  | Pins the dbt version (2.0.0)                                                                                                                                  |

## Checks

| Check                             | Convention                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `model_naming_conventions`        | Staging models are `stg_<source>__<entity>`, intermediate models start with `int_`, marts start with `fct_` or `dim_` |
| `staging_depends_only_on_sources` | Staging models refer only to sources                                                                                  |
| `models_have_primary_key`         | Every model has a primary key test (`unique` and `not_null` on one column, or `unique_combination_of_columns`)        |
| `resources_have_descriptions`     | Models, sources and source tables have a description                                                                  |

## Steps

Install dbt 2.0.0 and run the checks.

```bash
mise install
mise run install-dbt
dbt check
```

The steps below build the models with dbt Projects on Snowflake.

1. Run the first part of `setup/setup.sql` in a Snowsight SQL file. It creates the `CM_KASAMA_DBT_CHECK_SAMPLE` database and its `TPCH` schema.
2. Register the project as a dbt project object with the `sf` target in `profiles.yml`.

```bash
snow dbt deploy CM_KASAMA_DBT_CHECK_SAMPLE.PUBLIC.MEDALLION --source . --default-target sf --dbt-version 2.0.0 --role SYSADMIN
```

3. Run the rest of `setup/setup.sql`. `seed` loads the CSV files in `seeds/` as the source tables, and `build` runs the checks before it builds the models. The models read the seed tables with `source()`, so `build` does not load them first.

`setup/teardown.sql` drops the database.
