MERGE INTO sample_sales AS t
USING (
    SELECT
        CAST(sales_date AS DATE) AS sales_date,
        store_code,
        product_code,
        CAST(quantity AS INT) AS quantity,
        CAST(amount AS BIGINT) AS amount,
        customer_id
    FROM sample_sales_csv
    WHERE dt = '{}'
) AS s
    ON
        t.sales_date = s.sales_date
        AND t.store_code = s.store_code
        AND t.product_code = s.product_code
        AND t.customer_id = s.customer_id
WHEN MATCHED THEN UPDATE SET quantity = s.quantity, amount = s.amount
WHEN NOT MATCHED THEN
    INSERT (sales_date, store_code, product_code, quantity, amount, customer_id)
    VALUES (s.sales_date, s.store_code, s.product_code, s.quantity, s.amount, s.customer_id)
