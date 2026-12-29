// src/domains/core/purchaseRequest/extensionPoints.ts
// purchaseRequest の拡張点の宣言(リテラルだけ。pnpm generate extensions が読み ./extensions/<点>.ts を生成する)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 購入完了戦略: <ドメイン>/plugs/purchaseRequestCompletionStrategies/<名前>.ts の export const strategy
  purchaseRequestCompletionStrategies: {
    change: "add",
    plugs: true,
    export: "strategy",
    type: { from: "@/domains/core/purchaseRequest/services/server/completion/types", name: "PurchaseCompletionStrategy" },
    side: "server",
  },
  // 場面『購入の完了』(lib/scenes、purchaseRequest.completed、段 tx だけ): <ドメイン>/plugs/purchaseRequestCompleteHooks/<名前>.ts の export const item(上流の項目は 0)。
  // completePurchase が購入の完了と同じ tx で 1 回起こす(ウォレット・クーポンの後、マイルストーンの評価の前)。並び = 項目の order(書き方: README「購入の完了の場面」)
  purchaseRequestCompleteHooks: {
    change: "add",
    plugs: true,
    export: "item",
    type: { from: "@/domains/core/purchaseRequest/types/completed", name: "PurchaseCompletedItem" },
    side: "server",
  },
  // 差替点: 1 行スイッチ sessionEnricher(fork は隣に <名前>.replace を作りスイッチを向け替える)
  sessionEnricher: {
    change: "replace",
    default: "src/domains/core/purchaseRequest/services/server/payment/sessionEnricher.default.ts",
    type: { from: "@/domains/core/purchaseRequest/services/server/payment/sessionEnricherTypes", name: "PaymentSessionEnricher" },
    side: "server",
  },
};
