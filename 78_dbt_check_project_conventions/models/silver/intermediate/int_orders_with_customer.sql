select
    o.order_id,
    o.order_date,
    o.total_price,
    c.customer_id,
    c.customer_name,
    c.customer_mktsegment
from {{ ref('stg_tpch__orders') }} as o
inner join {{ ref('stg_tpch__customer') }} as c
    on o.customer_id = c.customer_id
