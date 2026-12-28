# 80_agentcore_harness_pipeline_triage

Sample AWS CDK project in which an AI agent on Amazon Bedrock AgentCore harness does the first investigation when a data ingestion pipeline fails.

The pipeline is a Step Functions state machine that loads a sales CSV from Amazon S3 into an Iceberg table with `MERGE INTO` on Athena. When it fails, an EventBridge rule starts a second state machine, which invokes the harness and sends the result by email through Amazon SNS. The agent reads the execution history, the state of the Athena queries and the list of CSV files. It then reports the cause, the action to take and a severity: `warning` when the next scheduled run recovers the data, `error` when someone has to act. The agent has no permission to read the CSV files or the table.

The prompt, the skill, the notification emails and the code comments are in Japanese.

## Layout

| Path | Purpose |
| --- | --- |
| `cdk/lib/parameter.ts` | Resource names, model, token prices and alarm thresholds |
| `cdk/lib/constructs/sales-pipeline.ts` | Data bucket, Athena workgroup and the ingestion state machine |
| `cdk/lib/constructs/triage-harness.ts` | Harness, its execution role and the bucket for the skill and incident files |
| `cdk/lib/constructs/triage-workflow.ts` | EventBridge rule, the investigation state machine, SNS topic and alarms |
| `cdk/test/permissions.test.ts` | Tests that check what the harness role is allowed to do |
| `resources/harness-env/Dockerfile` | Container image of the harness (Python and the AWS CLI) |
| `resources/prompts/system-prompt.md` | System prompt |
| `resources/skills/pipeline-triage/` | Skill with the investigation steps, severity rules and incident file format |
| `resources/sql/` | Table definitions and the `MERGE INTO` statement |
| `eval/` | Script that makes the pipeline fail in 9 ways and compares each severity with the expected one |

## Prerequisites

- Node.js, the AWS CLI and uv
- Docker or a compatible CLI that can build `linux/arm64` images
- An AWS account that is bootstrapped for CDK and can use Claude Sonnet 5.6 on Amazon Bedrock

The model ID is a `global.` inference profile, so requests can be processed in other regions. If you change the model or the region, also update `tokenPrices` in `cdk/lib/parameter.ts`.

## Steps

Deploy the stack. Pass `notifyEmail` on every deployment, because the address is not stored in the repository.

```bash
cd cdk
npm install
npm test
npx cdk deploy --profile <your-profile> -c notifyEmail=<your-email>
```

SNS sends a confirmation email. Open its link to receive the results.

Then run the statements in `resources/sql/create_tables.sql` one by one in Athena, except the `DROP` statements at the end. Replace `<DATA_BUCKET_NAME>` with the `DataBucketName` output of the stack.

To try an investigation, start the pipeline for a date that has no CSV. `<StateMachineArn>` is an output of the stack.

```bash
aws stepfunctions start-execution --profile <your-profile> \
  --state-machine-arn <StateMachineArn> \
  --input '{"target_date": "2026-11-30"}'
```

The execution fails with `RawDataNotFoundError`, and the result of the investigation arrives by email. The sample has no schedule, so the pipeline runs only when you start it.

## Evaluation

Run the evaluation from this directory after you change the prompt, the skill or the model.

```bash
uv run eval/run_eval.py --profile <your-profile>
```

The script takes about 25 minutes, writes test data to the `sample_sales` table and invokes the model for each case. It also drops the `sample_sales_csv` table and disables the Athena workgroup for a short time, and restores both. Use an environment that is separate from production, and AWS credentials that stay valid for the whole run. If the run stops in the middle, run `resources/sql/create_tables.sql` again and enable the workgroup. Each date can be used only once. Pass an unused `--base-date` to run it again.

## Clean up

Run the `DROP` statements at the end of `resources/sql/create_tables.sql` in Athena first, then delete the stack.

```bash
cd cdk
npx cdk destroy --profile <your-profile> -c notifyEmail=<your-email>
```

The bucket for the skill and incident files remains after the stack is deleted, so delete it separately.
