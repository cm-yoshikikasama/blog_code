select
    o_orderkey   as order_id,
    o_custkey    as customer_id,
    o_totalprice as total_price,
    o_orderdate  as order_date
from {{ source('tpch', 'src_orders') }}
