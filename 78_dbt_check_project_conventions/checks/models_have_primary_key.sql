{#
  主キーのテスト(同じ列の unique と not_null、または unique_combination_of_columns)がないモデルを返す。
  models.primary_key は config の unique_key からも埋まるため、テストの有無は data_tests で見る
#}
select m.unique_id
from {{ info_schema('models') }} as m
where
    m.package_name = (select project_name from {{ info_schema('project') }})
    and not exists (
        select 1
        from {{ info_schema('data_tests') }} as u
        inner join {{ info_schema('data_tests') }} as n
            on u.node_unique_id = n.node_unique_id and u.column_name = n.column_name
        where
            u.node_unique_id = m.unique_id
            and u.test_name = 'unique'
            and n.test_name = 'not_null'
    )
    and not exists (
        select 1
        from {{ info_schema('data_tests') }} as c
        where
            c.node_unique_id = m.unique_id
            and c.test_name = 'unique_combination_of_columns'
    )
