import * as cdk from 'aws-cdk-lib';
import type * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import { Construct } from 'constructs';
import type { AppParameter } from '../parameter';

const METRIC_NAMESPACE = 'cm-kasama/PipelineTriage';
const COST_METRIC_NAME = 'MaxModelCostUsd';

export interface TriageWorkflowProps {
  parameter: AppParameter;
  pipelineStateMachine: sfn.StateMachine;
  harness: agentcore.CfnHarness;
}

export class TriageWorkflow extends Construct {
  readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: TriageWorkflowProps) {
    super(scope, id);
    const { pipelineStateMachine, harness } = props;
    const { projectName, tokenPrices, costUsdWithoutUsage } = props.parameter;
    const { account, partition } = cdk.Stack.of(this);

    // 調査の結果と費用のアラームをメールで送る。宛先はリポジトリに書かず、デプロイのときに渡す
    const topic = new sns.Topic(this, 'NotificationTopic', {
      topicName: `${projectName}-notification`,
      enforceSSL: true,
    });
    // enforceSSLを有効にすると既定のポリシーが置き換わるので、アラームからの発行を許可する文を足す
    topic.grantPublish(
      new iam.ServicePrincipal('cloudwatch.amazonaws.com', {
        conditions: { StringEquals: { 'aws:SourceAccount': account } },
      }),
    );
    const email = this.node.tryGetContext('notifyEmail');
    if (email) topic.addSubscription(new subscriptions.EmailSubscription(email));
    // 宛先を渡さずに再デプロイすると購読が削除され、通知が誰にも届かなくなるので、デプロイを止める
    else cdk.Annotations.of(this).addError('通知先を -c notifyEmail=<メールアドレス> で渡してください');

    // パイプラインの失敗イベントを受け取り、ハーネスに調査させ、結果をメールで送る
    // ハーネスはキャッシュの読み取りと書き込みの内訳を返さない
    // 料金は、高いほうの書き込みの単価で計算した上限にする
    const maxCostUsd = `(
      $usage := $states.result.Usage;
      $cached := $usage.TotalTokens - $usage.InputTokens - $usage.OutputTokens;
      (
        $usage.InputTokens * ${tokenPrices.input}
        + $usage.OutputTokens * ${tokenPrices.output}
        + $cached * ${tokenPrices.cacheWrite}
      ) / 1000000
    )`;
    const investigate = new sfn.CustomState(this, 'Investigate', {
      stateJson: {
        Type: 'Task',
        Resource: `arn:${partition}:states:::bedrockagentcore:invokeHarness`,
        TimeoutSeconds: 900,
        Arguments: {
          HarnessArn: harness.attrArn,
          RuntimeSessionId: '{% $uuid() %}',
          // 指示はシステムプロンプトとskillに書いてあるので、失敗の情報だけを渡す
          Messages: [{ Role: 'user', Content: [{ Text: '{% $string($states.input.detail) %}' }] }],
        },
        // ハーネスの呼び出しは毎回新しい調査になるので、再試行はしない
        Output: `{% {
          'execution': $states.input.detail.name,
          'stopReason': $states.result.StopReason,
          'usage': $states.result.Usage,
          'maxCostUsd': ${maxCostUsd},
          'reply': $join($states.result.Output.Message.Content.Text, '')
        } %}`,
        // CustomStateのaddCatchはOutputを出力しないので、ここに書く
        Catch: [
          {
            ErrorEquals: ['States.ALL'],
            Output: `{% {
              'execution': $states.input.detail.name,
              'error': $states.errorOutput,
              'maxCostUsd': ${costUsdWithoutUsage}
            } %}`,
            Next: 'NotifyUnreadable',
          },
        ],
      },
    });
    // 回答の最後のJSONを判定として読み取る。JSONがないか、重大度がwarningとerror以外のときは式を失敗させる
    const verdict = `(
      $blocks := $match($states.input.reply, /\`\`\`json\\s*(\\{[\\s\\S]*?\\})\\s*\`\`\`/);
      $assert($count($blocks) > 0, 'no verdict');
      $verdict := $parse($blocks[-1].groups[0]);
      $assert($verdict.severity in ['warning', 'error'], 'unknown severity');
      $verdict
    )`;
    const notify = tasks.SnsPublish.jsonata(this, 'Notify', {
      topic,
      // SNSのメールの件名はASCIIで100文字まで
      subject: `{% $substring('[' & $uppercase(${verdict}.severity) & '] ' & $states.input.execution, 0, 100) %}`,
      message: sfn.TaskInput.fromText(`{% (
        $v := ${verdict};
        $recovers := $v.next_run_recovers = true ? 'する' : $v.next_run_recovers = false ? 'しない' : '不明';
        $join([
          '[' & $uppercase($v.severity) & '] ' & $v.title,
          '',
          '原因: ' & $v.cause,
          '次回の定期実行で回復: ' & $recovers,
          '対応: ' & $v.action,
          '過去の類似事例: ' & ($v.similar_incident ? $v.similar_incident : 'なし'),
          '実行: ' & $states.input.execution,
          'モデルの料金: 最大' & $formatNumber($states.input.maxCostUsd, '0.00') & 'ドル'
        ], '\n')
      ) %}`),
      outputs: `{% $merge([$states.input, {'verdict': ${verdict}}]) %}`,
    });
    const notifyUnreadable = tasks.SnsPublish.jsonata(this, 'NotifyUnreadable', {
      topic,
      subject: "{% $substring('[UNKNOWN] ' & $states.input.execution, 0, 100) %}",
      message: sfn.TaskInput.fromText(`{% $join([
        '調査結果を読み取れませんでした',
        '実行: ' & $states.input.execution,
        '',
        $exists($states.input.error) ? $string($states.input.error) : $states.input.reply
      ], '\n') %}`),
      outputs: '{% $states.input %}',
    });
    // 判定を読み取れないときは、再試行せずに回答をそのまま送る
    const unreadable = 'States.QueryEvaluationError';
    notify.addRetry({ errors: [unreadable], maxAttempts: 0 });
    notify.addCatch(notifyUnreadable, { errors: [unreadable], outputs: '{% $states.input %}' });
    // 通知に失敗すると調査の結果が誰にも届かないので、再試行する
    for (const state of [notify, notifyUnreadable]) {
      state.addRetry({ errors: [sfn.Errors.ALL], interval: cdk.Duration.seconds(5), maxAttempts: 2 });
    }
    const recordCost = tasks.CallAwsService.jsonata(this, 'RecordCost', {
      service: 'cloudwatch',
      action: 'putMetricData',
      parameters: {
        Namespace: METRIC_NAMESPACE,
        MetricData: [{ MetricName: COST_METRIC_NAME, Value: '{% $states.input.maxCostUsd %}' }],
      },
      iamResources: ['*'],
      outputs: '{% $states.input %}',
    });
    notifyUnreadable.next(recordCost);
    this.stateMachine = new sfn.StateMachine(this, 'TriageStateMachine', {
      stateMachineName: `${projectName}-triage`,
      queryLanguage: sfn.QueryLanguage.JSONATA,
      definitionBody: sfn.DefinitionBody.fromChainable(investigate.next(notify).next(recordCost)),
      timeout: cdk.Duration.minutes(20),
    });
    this.stateMachine.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock-agentcore:InvokeHarness', 'bedrock-agentcore:InvokeAgentRuntime'],
        resources: [harness.attrArn],
      }),
    );

    // 取り込みが失敗・タイムアウト・中断で終わったら、調査を始める
    new events.Rule(this, 'FailureRule', {
      ruleName: `${projectName}-pipeline-failed`,
      eventPattern: {
        source: ['aws.states'],
        detailType: ['Step Functions Execution Status Change'],
        detail: {
          status: ['FAILED', 'TIMED_OUT', 'ABORTED'],
          stateMachineArn: [pipelineStateMachine.stateMachineArn],
        },
      },
      targets: [
        new targets.SfnStateMachine(this.stateMachine, { retryAttempts: 2, maxEventAge: cdk.Duration.hours(1) }),
      ],
    });

    // 料金の請求データは反映が遅いので、調査の回数と、使用量から計算した料金で異常に気づく
    const alarmDefaults = {
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    };
    const alarms = [
      new cloudwatch.Alarm(this, 'InvestigationCountAlarm', {
        alarmName: `${projectName}-investigations-per-hour`,
        alarmDescription: '1時間の調査の回数が想定を超えた。同じ失敗を繰り返し調べていないかを確かめる',
        metric: this.stateMachine.metricStarted({ period: cdk.Duration.hours(1) }),
        threshold: props.parameter.maxInvestigationsPerHour,
        ...alarmDefaults,
      }),
      new cloudwatch.Alarm(this, 'DailyCostAlarm', {
        alarmName: `${projectName}-model-cost-per-day`,
        alarmDescription: '1日のモデルの料金（トークン数から計算した上限、USD）が想定を超えた',
        metric: new cloudwatch.Metric({
          namespace: METRIC_NAMESPACE,
          metricName: COST_METRIC_NAME,
          statistic: 'Sum',
          period: cdk.Duration.days(1),
        }),
        threshold: props.parameter.maxModelCostUsdPerDay,
        ...alarmDefaults,
      }),
    ];
    for (const alarm of alarms) alarm.addAlarmAction(new cloudwatchActions.SnsAction(topic));
  }
}
