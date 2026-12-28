import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import type { AppParameter } from '../parameter';
import { RAW_PREFIX, RESOURCES, type SalesPipeline } from './sales-pipeline';

// 人が書く手順を置く場所。ハーネスはこの下のファイルを信頼して読み込む
const SKILL_PREFIX = 'skills/pipeline-triage';
// エージェントが事例を書く場所。書いた文章が手順として読み込まれないように、skillの外に置く
export const INCIDENT_PREFIX = 'incidents';

export interface TriageHarnessProps {
  parameter: AppParameter;
  pipeline: SalesPipeline;
}

export class TriageHarness extends Construct {
  readonly incidentBucket: s3.Bucket;
  readonly harness: agentcore.CfnHarness;

  constructor(scope: Construct, id: string, props: TriageHarnessProps) {
    super(scope, id);
    const { projectName, harnessName, modelId } = props.parameter;
    const { pipeline } = props;
    const { account, region, partition } = cdk.Stack.of(this);

    // skillと事例ファイルを、別のプレフィックスに置くバケット
    // 事例ファイルを上書きしても前の版が残るように、バージョニングを有効にする
    this.incidentBucket = new s3.Bucket(this, 'IncidentBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: true,
      // 事例は次の調査でも使うので、スタックを消しても残す
      // 作り直したときに名前が重ならないように、バケット名は指定しない
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // 人が書く手順と判定ルールを配置する。リポジトリにないファイルはskillの場所に残さない
    const skillDeployment = new s3deploy.BucketDeployment(this, 'SkillDeployment', {
      sources: [s3deploy.Source.asset(path.join(RESOURCES, 'skills/pipeline-triage'))],
      destinationBucket: this.incidentBucket,
      destinationKeyPrefix: SKILL_PREFIX,
      prune: true,
    });

    const image = new ecrAssets.DockerImageAsset(this, 'EnvironmentImage', {
      directory: path.join(RESOURCES, 'harness-env'),
      platform: ecrAssets.Platform.LINUX_ARM64,
    });

    // ハーネスが引き受けるロール。エージェントがshellで実行するAWS CLIも、このロールの権限で動く
    const role = new iam.Role(this, 'ExecutionRole', {
      roleName: `${projectName}-harness`,
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': account },
          ArnLike: { 'aws:SourceArn': `arn:${partition}:bedrock-agentcore:${region}:${account}:*` },
        },
      }),
    });
    image.repository.grantPull(role);
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          // global.などの接頭辞を除いた名前が、基盤モデルのIDになる
          // 推論プロファイルは複数のリージョンのモデルを呼ぶので、リージョンは限定しない
          `arn:${partition}:bedrock:*::foundation-model/${modelId.replace(/^[a-z]+\./, '')}*`,
          `arn:${partition}:bedrock:${region}:${account}:inference-profile/${modelId}`,
        ],
      }),
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:CreateLogGroup', 'logs:DescribeLogStreams', 'logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`arn:${partition}:logs:${region}:${account}:log-group:/aws/bedrock-agentcore/runtimes/*`],
      }),
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords', 'xray:GetSamplingRules', 'xray:GetSamplingTargets'],
        resources: ['*'],
      }),
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['cloudwatch:PutMetricData'],
        resources: ['*'],
        conditions: { StringEquals: { 'cloudwatch:namespace': 'bedrock-agentcore' } },
      }),
    );
    const workloadIdentityDirectory = `arn:${partition}:bedrock-agentcore:${region}:${account}:workload-identity-directory/default`;
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['bedrock-agentcore:GetWorkloadAccessToken', 'bedrock-agentcore:GetWorkloadAccessTokenForJWT'],
        resources: [
          workloadIdentityDirectory,
          `${workloadIdentityDirectory}/workload-identity/harness_${harnessName}-*`,
        ],
      }),
    );

    // ここから下は調査に使う権限。ファイルの中身とクエリの結果を読む権限は付けない
    pipeline.stateMachine.grantExecution(role, 'states:DescribeExecution', 'states:GetExecutionHistory');
    pipeline.stateMachine.grant(role, 'states:ListExecutions');
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['athena:GetQueryExecution'],
        resources: [`arn:${partition}:athena:${region}:${account}:workgroup/${pipeline.workGroup.name}`],
      }),
    );
    // rawファイルは、名前・届いた時刻・サイズの一覧だけを見せる
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [pipeline.dataBucket.bucketArn],
        conditions: { StringLike: { 's3:prefix': [`${RAW_PREFIX}/*`] } },
      }),
    );
    this.incidentBucket.grantRead(role);
    // 書き込めるのは事例ファイルだけにする。手順と判定ルールはエージェントに書き換えさせない
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:PutObject'],
        resources: [this.incidentBucket.arnForObjects(`${INCIDENT_PREFIX}/*`)],
      }),
    );

    this.harness = new agentcore.CfnHarness(this, 'Harness', {
      harnessName,
      executionRoleArn: role.roleArn,
      model: { bedrockModelConfig: { modelId } },
      systemPrompt: [{ text: fs.readFileSync(path.join(RESOURCES, 'prompts/system-prompt.md'), 'utf8').trim() }],
      // 既定のツールの組は今後増えることがあるので、使うツールを名前で固定する
      allowedTools: ['shell', 'read', 'write'],
      // セッションが始まるたびにS3から取得される
      skills: [{ s3: { uri: this.incidentBucket.s3UrlForObject(`${SKILL_PREFIX}/`) } }],
      environmentArtifact: { containerConfiguration: { containerUri: image.imageUri } },
      environmentVariables: {
        AWS_DEFAULT_REGION: region,
        INCIDENT_BUCKET: this.incidentBucket.bucketName,
        INCIDENT_PREFIX,
        RAW_URI: pipeline.dataBucket.s3UrlForObject(RAW_PREFIX),
        STATE_MACHINE_ARN: pipeline.stateMachine.stateMachineArn,
      },
      // 過去の事例はS3の事例ファイルで残すので、AgentCore Memoryは使わない
      memory: { disabled: {} },
      // 1回の調査で動ける量の上限。maxTokensは出力トークンの合計
      maxIterations: 40,
      maxTokens: 10000,
      // Step FunctionsのInvokeHarnessステートは900秒で打ち切るので、それより短くする
      timeoutSeconds: 840,
      // 調査は1回の呼び出しで終わるので、終わったあとの待機を最短にする
      // 待機中もメモリの料金がかかる
      environment: {
        agentCoreRuntimeEnvironment: {
          lifecycleConfiguration: { idleRuntimeSessionTimeout: 60, maxLifetime: 1800 },
        },
      },
    });
    this.harness.node.addDependency(role, skillDeployment);
  }
}
