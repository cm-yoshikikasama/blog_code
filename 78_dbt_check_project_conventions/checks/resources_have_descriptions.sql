select unique_id
from {{ info_schema('models') }}
where
    package_name = (select project_name from {{ info_schema('project') }})
    and coalesce(description, '') = ''

union all

select unique_id
from {{ info_schema('sources') }}
where
    package_name = (select project_name from {{ info_schema('project') }})
    and (coalesce(description, '') = '' or coalesce(source_description, '') = '')
