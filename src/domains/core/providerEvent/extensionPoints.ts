// src/domains/core/providerEvent/extensionPoints.ts
// 提供元の出来事の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

// 常設(どの機能の規則にも載らず常に開く、明示の宣言): 連絡の webhook は門を持たず(連絡は常設)、決済・LINE の webhook も
// 受け取りの記録をこの表に書くので、どれか 1 つでも開いている間は表が要る。規則の domains に載せると地区の地図の生成で止まる
export const alwaysOpen = true;

export const extensionPoints = {
  // 受け取りの記録を処理する項目(providerEvent.processors、D61 (4)): <ドメイン>/plugs/providerEventProcessors/<名前>.ts の export const processor(0 個以上)。
  // 記録の provider の頭(prefix)ごとに 1 つ。後で流す側(cron provider-event-replay)が未処理の行を項目へ渡す(1 行 = 1 つの取引、失敗の上限で隔離)。
  // 上流: auth の connectionEvents("connection:")・messaging の channelWebhook("messaging:")。決済("payment:")は項目を持たない(厳しい段でも受け口で処理する)。
  // 使う時に門番で閉じたドメインの項目を外す。読み手 services/server/replay.ts。
  // 遅れて読む(load: "lazy"): 項目は自分のドメインの受け口の service を読み、その service がこの domain を読むので、一覧を先に読むと輪になる
  providerEventProcessors: {
    change: "add",
    plugs: true,
    load: "lazy",
    export: "processor",
    type: { from: "@/domains/core/providerEvent/types", name: "ProviderEventProcessor" },
    side: "server",
  },
};
