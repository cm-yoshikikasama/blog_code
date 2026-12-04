select e.child_unique_id, e.parent_unique_id
from {{ info_schema('edges') }} as e
inner join {{ info_schema('models') }} as m
    on e.child_unique_id = m.unique_id
where
    m.package_name = (select project_name from {{ info_schema('project') }})
    and m.original_file_path like 'models/silver/staging/%'
    and e.parent_unique_id like 'model.%'
