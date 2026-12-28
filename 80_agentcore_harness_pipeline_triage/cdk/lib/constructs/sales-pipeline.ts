import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as athena from 'aws-cdk-lib/aws-athena';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import { Construct } from 'constructs';
import type { AppParameter } from '../parameter';

export const RESOURCES = path.join(__dirname, '../../../resources');
export const RAW_PREFIX = 'raw/sales';

export interface SalesPipelineProps {
  parameter: AppParameter;
}

export class SalesPipeline extends Construct {
  readonly dataBucket: s3.Bucket;
  readonly databaseName: string;
  readonly workGroup: athena.CfnWorkGroup;
  readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: SalesPipelineProps) {
    super(scope, id);
    const { projectName } = props.parameter;
    const { account, region, partition } = cdk.Stack.of(this);
    // データベースとテーブルは、デプロイのあとにresources/sql/create_tables.sqlで作る
    this.databaseName = projectName.replace(/-/g, '_');

    // raw/は連携元が置くCSV、iceberg/は取り込み先のテーブル、athena-results/はクエリの結果
    // エージェントには、どのファイルの中身も読ませない
    this.dataBucket = new s3.Bucket(this, 'DataBucket', {
      bucketName: `${projectName}-data-${account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    this.workGroup = new athena.CfnWorkGroup(this, 'WorkGroup', {
      name: projectName,
      recursiveDeleteOption: true,
      workGroupConfiguration: {
        enforceWorkGroupConfiguration: true,
        resultConfiguration: { outputLocation: this.dataBucket.s3UrlForObject('athena-results/') },
      },
    });

    // MERGE INTOはファイルがなくても0件で成功するので、先にS3の一覧を見て、なければ失敗にする
    const targetDate = sfn.JsonPath.stringAt('$.target_date');
    const rawPrefix = sfn.JsonPath.format(`${RAW_PREFIX}/dt={}/`, targetDate);
    const listRawFiles = new tasks.CallAwsService(this, 'ListRawFiles', {
      service: 's3',
      action: 'listObjectsV2',
      parameters: { Bucket: this.dataBucket.bucketName, Prefix: rawPrefix, MaxKeys: 1 },
      iamAction: 's3:ListBucket',
      iamResources: [this.dataBucket.bucketArn],
      resultSelector: { 'count.$': '$.KeyCount' },
      resultPath: '$.raw',
    });
    const rawDataNotFound = new sfn.Fail(this, 'RawDataNotFound', {
      error: 'RawDataNotFoundError',
      causePath: sfn.JsonPath.format(`no raw file under ${RAW_PREFIX}/dt={}/`, targetDate),
    });
    const mergeSql = fs.readFileSync(path.join(RESOURCES, 'sql/merge_sales.sql'), 'utf8').replace(/\s+/g, ' ').trim();
    // tasks.AthenaStartQueryExecutionは全バケットへのS3の権限を付けるので、定義と権限を自分で書く
    const merge = new sfn.CustomState(this, 'Merge', {
      stateJson: {
        Type: 'Task',
        Resource: `arn:${partition}:states:::athena:startQueryExecution.sync`,
        Parameters: {
          'QueryString.$': sfn.JsonPath.format(mergeSql, targetDate),
          QueryExecutionContext: { Database: this.databaseName },
          WorkGroup: projectName,
        },
        Retry: [{ ErrorEquals: ['States.TaskFailed'], IntervalSeconds: 2, MaxAttempts: 2, BackoffRate: 2 }],
      },
    });
    this.stateMachine = new sfn.StateMachine(this, 'StateMachine', {
      stateMachineName: `${projectName}-pipeline`,
      definitionBody: sfn.DefinitionBody.fromChainable(
        listRawFiles.next(
          new sfn.Choice(this, 'RawFileExists').when(sfn.Condition.numberGreaterThan('$.raw.count', 0), merge).otherwise(rawDataNotFound),
        ),
      ),
      timeout: cdk.Duration.minutes(5),
    });
    this.stateMachine.node.addDependency(this.workGroup);
    this.stateMachine.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['athena:StartQueryExecution', 'athena:StopQueryExecution', 'athena:GetQueryExecution'],
        resources: [`arn:${partition}:athena:${region}:${account}:workgroup/${projectName}`],
      }),
    );
    this.stateMachine.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['glue:GetDatabase', 'glue:GetTable', 'glue:GetTables', 'glue:GetPartitions', 'glue:UpdateTable'],
        resources: [
          `arn:${partition}:glue:${region}:${account}:catalog`,
          `arn:${partition}:glue:${region}:${account}:database/${this.databaseName}`,
          `arn:${partition}:glue:${region}:${account}:table/${this.databaseName}/*`,
        ],
      }),
    );
    this.dataBucket.grantRead(this.stateMachine);
    this.dataBucket.grantPut(this.stateMachine, 'iceberg/*');
    this.dataBucket.grantPut(this.stateMachine, 'athena-results/*');
    this.dataBucket.grantDelete(this.stateMachine, 'iceberg/*');
  }
}
