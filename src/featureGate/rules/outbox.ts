// src/featureGate/rules/outbox.ts
// 送り箱(src/domains/core/outbox): 住所を持たない(表と定期処理だけ)。閉じている間は表を作らず定期処理も閉じる。
// 上流の既定は開(D58 (5)): 外部の提供元を土台に選んだ repo は送り箱が要る(Tier1 は認証の口 auth に firebase を選ぶ。
// firebase の宣言 requiresFeatures ["outbox"] が、閉じたまま選ぶと生成と検査を止める)。自前の local だけの fork は
// src/config/featureGate/switches.config.ts で閉じてよい。送り箱を使う口の機能の規則はこの規則を dependsOn する(か同じドメインを挙げる)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "外部連携の送信キュー",
  pathPatterns: [],
  domains: [
    "core/outbox",
  ],
  defaultEnabled: true,
};
