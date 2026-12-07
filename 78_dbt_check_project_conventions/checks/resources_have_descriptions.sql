select unique_id
from {{ info_schema('models') }}
where
    package_name = (select project_name from {{ info_schema('project') }})
    and description = ''

union all

select unique_id
from {{ info_schema('sources') }}
where
    package_name = (select project_name from {{ info_schema('project') }})
    and (description = '' or source_description = '')
