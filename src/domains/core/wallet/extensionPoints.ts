// src/domains/core/wallet/extensionPoints.ts
// wallet の拡張点の宣言(リテラルだけ。pnpm generate extensions が読み ./extensions/<点>.ts を生成する)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 購入の特典の表示: <ドメイン>/plugs/walletPurchaseBonuses/<key>.ts の export const provider(上流の項目は 0)。
  // 表示だけ(付与は purchaseRequest の completeHooks)。上の Tier の提供元は隣の <key>.override.ts で enabled・order を変える
  // (書き方: Extension.md「購入の特典の表示（拡張点 walletPurchaseBonuses）」)
  walletPurchaseBonuses: {
    change: "add",
    plugs: true,
    export: "provider",
    type: { from: "@/domains/core/wallet/types/purchaseBonus", name: "PurchaseBonusProvider" },
    side: "client",
    key: "key",
    overrideOf: ["enabled", "order"],
  },
  // 場面『残高の変更』(lib/scenes、wallet.balanceChanged、段 tx だけ): <ドメイン>/plugs/walletBalanceChanged/<名前>.ts の export const item(上流の項目は 0)。
  // 調整の履歴を書いた所(adjustBalance・bulkAdjustByUsers・bulkAdjustByType)が同じ tx で 1 回起こす。出来事 = 1 回の調整で変わった全員の並び。
  // 例 fork の知らせ: 項目の tx の段で sendMessageToMany({ …, tx })(書き方: Extension.md「残高の変更の場面（拡張点 walletBalanceChanged）」)
  walletBalanceChanged: {
    change: "add",
    plugs: true,
    export: "item",
    type: { from: "@/domains/core/wallet/types/balanceChanged", name: "WalletBalanceChangedItem" },
    side: "server",
  },
} as const;
