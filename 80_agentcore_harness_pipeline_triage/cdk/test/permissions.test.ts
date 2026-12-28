import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { MainStack } from '../lib/main-stack';
import { devParameter } from '../lib/parameter';

type Statement = { Effect: string; Action: string | string[]; Resource: unknown; Condition?: unknown };

const app = new cdk.App();
const stack = new MainStack(app, 'TestStack', { env: { account: '111122223333', region: 'ap-northeast-1' }, parameter: devParameter });
const template = Template.fromStack(stack);
const roleName = `${devParameter.projectName}-harness`;

function harnessStatements(): Statement[] {
  const [roleId] = Object.keys(template.findResources('AWS::IAM::Role', { Properties: { RoleName: roleName } }));
  assert.ok(roleId, 'harness role not found');
  const role = template.findResources('AWS::IAM::Role')[roleId];
  assert.equal(role.Properties.ManagedPolicyArns, undefined);
  assert.equal(role.Properties.Policies, undefined);
  return Object.values(template.findResources('AWS::IAM::Policy'))
    .filter((p) => JSON.stringify(p.Properties.Roles).includes(`"${roleId}"`))
    .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[]);
}
const actionsOf = (s: Statement) => ([] as string[]).concat(s.Action);
const statements = harnessStatements();

test('the agent has only the listed actions', () => {
  const allowed = [
    'athena:GetQueryExecution',
    'bedrock-agentcore:GetWorkloadAccessToken',
    'bedrock-agentcore:GetWorkloadAccessTokenForJWT',
    'bedrock:InvokeModel',
    'bedrock:InvokeModelWithResponseStream',
    'cloudwatch:PutMetricData',
    'ecr:BatchCheckLayerAvailability',
    'ecr:BatchGetImage',
    'ecr:GetAuthorizationToken',
    'ecr:GetDownloadUrlForLayer',
    'logs:CreateLogGroup',
    'logs:CreateLogStream',
    'logs:DescribeLogStreams',
    'logs:PutLogEvents',
    's3:GetBucket*',
    's3:GetObject*',
    's3:List*',
    's3:ListBucket',
    's3:PutObject',
    'states:DescribeExecution',
    'states:GetExecutionHistory',
    'states:ListExecutions',
    'xray:GetSamplingRules',
    'xray:GetSamplingTargets',
    'xray:PutTelemetryRecords',
    'xray:PutTraceSegments',
  ];
  const actual = statements.flatMap(actionsOf);
  assert.deepEqual(actual.filter((a) => !allowed.includes(a)), []);
});

test('the agent can only list raw file names outside the incident bucket', () => {
  const idOf = (props: object) => Object.keys(template.findResources('AWS::S3::Bucket', props))[0];
  const dataBucketId = idOf({ Properties: { BucketName: `${devParameter.projectName}-data-111122223333` } });
  const incidentBucketId = idOf({ DeletionPolicy: 'Retain' });
  // 「*」や文字列で書いたARNも見つかるように、事例のバケットだけを指す文を除いた残りを調べる
  const onlyIncidentBucket = (s: Statement) =>
    [s.Resource].flat().every((r) => JSON.stringify(r).includes(`"${incidentBucketId}"`));
  const others = statements.filter((s) => actionsOf(s).some((a) => a.startsWith('s3:')) && !onlyIncidentBucket(s));
  assert.deepEqual(others, [
    {
      Effect: 'Allow',
      Action: 's3:ListBucket',
      Resource: { 'Fn::GetAtt': [dataBucketId, 'Arn'] },
      Condition: { StringLike: { 's3:prefix': ['raw/sales/*'] } },
    },
  ]);
});

test('CloudWatch alarms can publish to the notification topic', () => {
  template.hasResourceProperties('AWS::SNS::TopicPolicy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({ Effect: 'Allow', Action: 'sns:Publish', Principal: { Service: 'cloudwatch.amazonaws.com' } }),
      ]),
    },
  });
});

test('the agent can write only incident files', () => {
  const writes = statements.filter((s) => actionsOf(s).includes('s3:PutObject'));
  assert.equal(writes.length, 1);
  assert.match(JSON.stringify(writes[0].Resource), /\/incidents\/\*"/);
});

test('the agent can call only the configured model', () => {
  const invoke = statements.filter((s) => actionsOf(s).includes('bedrock:InvokeModel'));
  assert.equal(invoke.length, 1);
  for (const resource of invoke[0].Resource as unknown[]) {
    assert.ok(JSON.stringify(resource).includes(devParameter.modelId.replace(/^[a-z]+\./, '')));
  }
});
