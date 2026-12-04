select
    customer_mktsegment,
    count(*)         as order_count,
    sum(total_price) as total_sales
from {{ ref('int_orders_with_customer') }}
group by customer_mktsegment
