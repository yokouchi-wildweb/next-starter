// src/lib/webTracking/extensionPoints.ts
// ブラウザの解析の入口(lib)の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md
// 一覧と結び目は生成物 src/wiring/webTracking.ts(pnpm generate extensions)。lib は一覧を読まない

export const extensionPoints = {
  // 送り先: 差す側の <ドメイン か lib>/plugs/webTrackers/<名前>.ts の export const tracker(区分 1 つと、始める・止める・届ける関数)。
  // 許可の判定は中心(./hub.ts)だけがするので、項目は関門を読まない。上流は lib/googleTag の googleAds・ga4 と lib/clarity の clarity
  webTrackers: {
    change: "add",
    plugs: true,
    export: "tracker",
    type: { from: "@/lib/webTracking/points", name: "WebTracker" },
    side: "client",
    target: "wiring",
  },
};

// 結び目: src/wiring/webTracking.ts の WebTrackingRoot(client の部品)が useGate().plugs で絞った一覧を WebTrackingProvider に渡す。根の layout が 1 度だけ描く
export const wire = { name: "WebTrackingProvider", export: "WebTrackingRoot", side: "client" };
