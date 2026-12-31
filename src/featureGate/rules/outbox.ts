// src/featureGate/rules/outbox.ts
// 送り箱(src/domains/core/outbox): 住所を持たない(表と定期処理だけ)。閉じている間は表を作らず定期処理も閉じる。
// 上流の既定は開(D58 (5)): 外部の提供元を土台に選んだ repo は送り箱が要る(認証の口 auth に firebase を選ぶと、宣言 requiresFeatures ["outbox"] が
// 閉じたままの生成と検査を止める)。Tier1 は local を選ぶが開けておく: Firebase の鍵があれば物理削除がカスタムトークンのアカウントの削除を積む。
// 自前の local だけで Firebase の鍵も無い fork は src/config/featureGate/switches.config.ts で閉じてよい。送り箱を使う口の機能の規則はこの規則を dependsOn する(か同じドメインを挙げる)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "外部連携の送信キュー",
  pathPatterns: [],
  domains: [
    "core/outbox",
  ],
  defaultEnabled: true,
};
