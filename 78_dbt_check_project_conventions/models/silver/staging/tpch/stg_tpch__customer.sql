select
    c_custkey    as customer_id,
    c_name       as customer_name,
    c_mktsegment as customer_mktsegment
from {{ source('tpch', 'src_customer') }}
