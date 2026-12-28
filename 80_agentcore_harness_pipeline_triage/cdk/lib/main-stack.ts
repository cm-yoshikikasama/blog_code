import * as cdk from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { RAW_PREFIX, SalesPipeline } from './constructs/sales-pipeline';
import { INCIDENT_PREFIX, TriageHarness } from './constructs/triage-harness';
import { TriageWorkflow } from './constructs/triage-workflow';
import type { AppParameter } from './parameter';

export interface MainStackProps extends cdk.StackProps {
  parameter: AppParameter;
}

export class MainStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MainStackProps) {
    super(scope, id, props);
    const { parameter } = props;

    // S3に届いた売上のCSVを、IcebergテーブルにMERGE INTOで取り込むパイプライン
    const pipeline = new SalesPipeline(this, 'SalesPipeline', { parameter });

    // 失敗の原因を調べるハーネス
    const triage = new TriageHarness(this, 'TriageHarness', { parameter, pipeline });

    // パイプラインの失敗を検知してハーネスを呼び、結果をメールで送るステートマシン
    const workflow = new TriageWorkflow(this, 'TriageWorkflow', {
      parameter,
      pipelineStateMachine: pipeline.stateMachine,
      harness: triage.harness,
    });

    new cdk.CfnOutput(this, 'StateMachineArn', { value: pipeline.stateMachine.stateMachineArn });
    new cdk.CfnOutput(this, 'DataBucketName', { value: pipeline.dataBucket.bucketName });
    new cdk.CfnOutput(this, 'RawPrefix', { value: RAW_PREFIX });
    new cdk.CfnOutput(this, 'DatabaseName', { value: pipeline.databaseName });
    new cdk.CfnOutput(this, 'WorkGroupName', { value: pipeline.workGroup.name });
    new cdk.CfnOutput(this, 'TriageStateMachineArn', { value: workflow.stateMachine.stateMachineArn });
    new cdk.CfnOutput(this, 'IncidentBucketName', { value: triage.incidentBucket.bucketName });
    new cdk.CfnOutput(this, 'IncidentPrefix', { value: INCIDENT_PREFIX });
  }
}
