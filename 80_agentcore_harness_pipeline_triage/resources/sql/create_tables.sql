-- noqa: disable=all
-- cdk deployのあとに、Athenaで上から順に1文ずつ実行する
-- <DATA_BUCKET_NAME>は、スタックの出力のDataBucketNameに置き換える

-- ========================================
-- 1. データベース
-- ========================================
CREATE DATABASE IF NOT EXISTS cm_kasama_harness_triage
COMMENT 'Database for the AgentCore harness pipeline triage sample';

-- ========================================
-- 2. 連携元が置くCSVを読むテーブル
-- ========================================
-- 列はすべてSTRINGで読み、型はMERGE INTOの中で変換する
-- NOWはUTCなので、日本時間の当日の日付も読めるように上限を1日延ばす
CREATE EXTERNAL TABLE IF NOT EXISTS cm_kasama_harness_triage.sample_sales_csv (
    sales_date STRING,
    store_code STRING,
    product_code STRING,
    quantity STRING,
    amount STRING,
    customer_id STRING
)
PARTITIONED BY (dt STRING)
ROW FORMAT SERDE 'org.apache.hadoop.hive.serde2.OpenCSVSerde'
STORED AS TEXTFILE
LOCATION 's3://<DATA_BUCKET_NAME>/raw/sales/'
TBLPROPERTIES (
    'skip.header.line.count' = '1',
    'projection.enabled' = 'true',
    'projection.dt.type' = 'date',
    'projection.dt.format' = 'yyyy-MM-dd',
    'projection.dt.range' = '2026-01-01,NOW+1DAYS',
    'storage.location.template' = 's3://<DATA_BUCKET_NAME>/raw/sales/dt=${dt}/'
);

-- ========================================
-- 3. 取り込み先のIcebergテーブル
-- ========================================
CREATE TABLE IF NOT EXISTS cm_kasama_harness_triage.sample_sales (
    sales_date DATE,
    store_code STRING,
    product_code STRING,
    quantity INT,
    amount BIGINT,
    customer_id STRING
)
LOCATION 's3://<DATA_BUCKET_NAME>/iceberg/sales/'
TBLPROPERTIES (
    'table_type' = 'ICEBERG',
    'format' = 'parquet',
    'write_compression' = 'snappy'
);

-- ========================================
-- 4. 片付け（cdk destroyの前にだけ実行する）
-- ========================================
-- 先にスタックを削除すると、ファイルのないテーブルがGlueに残り、作り直したあとの取り込みが失敗する
-- DROP TABLE cm_kasama_harness_triage.sample_sales;
-- DROP TABLE cm_kasama_harness_triage.sample_sales_csv;
-- DROP DATABASE cm_kasama_harness_triage;
