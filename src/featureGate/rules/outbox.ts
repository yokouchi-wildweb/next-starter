// src/featureGate/rules/outbox.ts
// 送り箱(src/domains/core/outbox): 住所を持たない(表と定期処理だけ)。閉じている間は表を作らず定期処理も閉じる。
// 上流の既定は開(D58 (5)): 鍵を保存する用途の取り消しと、Firebase の鍵がある時の物理削除(カスタムトークンと以前の Firebase のアカウントの削除)を積む。
// どちらも使わない fork は src/config/featureGate/switches.config.ts で閉じてよい。送り箱を使う口の機能の規則はこの規則を dependsOn する(か同じドメインを挙げる)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "外部連携の送信キュー",
  pathPatterns: [],
  domains: [
    "core/outbox",
  ],
  defaultEnabled: true,
};
