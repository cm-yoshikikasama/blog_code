select unique_id, original_file_path
from {{ info_schema('models') }}
where
    package_name = (select project_name from {{ info_schema('project') }})
    and (
        (original_file_path like 'models/silver/staging/%' and not regexp_matches(name, '^stg_[a-z0-9]+__[a-z0-9_]+$'))
        or (original_file_path like 'models/silver/intermediate/%' and not starts_with(name, 'int_'))
        or (original_file_path like 'models/gold/marts/%' and not regexp_matches(name, '^(fct|dim)_'))
    )
