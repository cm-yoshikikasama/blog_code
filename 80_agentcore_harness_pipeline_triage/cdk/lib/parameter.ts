import type { Environment } from 'aws-cdk-lib';

export interface AppParameter {
  env?: Environment;
  projectName: string;
  // ハーネスの名前は英数字とアンダースコアだけを使える
  harnessName: string;
  // Bedrockの推論プロファイルID。global.で始まるIDは国外のリージョンでも処理される
  modelId: string;
  // 100万トークンあたりの料金（USD）。モデルかリージョンを変えたら直す
  tokenPrices: { input: number; output: number; cacheWrite: number };
  // 調査が途中で失敗して使用量が分からないときに、1回分の料金として記録する額（USD）
  costUsdWithoutUsage: number;
  // アラームのしきい値
  maxInvestigationsPerHour: number;
  maxModelCostUsdPerDay: number;
}

export const devParameter: AppParameter = {
  projectName: 'cm-kasama-harness-triage',
  harnessName: 'cm_kasama_triage',
  modelId: 'global.anthropic.claude-sonnet-5-6',
  tokenPrices: { input: 2, output: 10, cacheWrite: 2.5 },
  costUsdWithoutUsage: 0.6,
  maxInvestigationsPerHour: 5,
  maxModelCostUsdPerDay: 1,
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
};
