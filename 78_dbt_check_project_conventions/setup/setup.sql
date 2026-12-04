-- Snowsight の SQL ファイルで実行する。CREATE DATABASE の権限があるロールを使う
use role sysadmin;
use warehouse dev_cm_kasama_snf_wh;

create database if not exists cm_kasama_dbt_check_sample;
create schema if not exists cm_kasama_dbt_check_sample.tpch;

-- ここで snow dbt deploy を実行し、dbt project オブジェクトを登録してから続きを実行する
execute dbt project cm_kasama_dbt_check_sample.public.medallion args = 'seed';
execute dbt project cm_kasama_dbt_check_sample.public.medallion args = 'build';
