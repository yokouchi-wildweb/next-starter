// src/lib/phoneVerificationBackend/extensionPoints.ts
// src/lib/phoneVerificationBackend の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 選ぶ点: 電話番号の確認の口のサーバーの側。実装 = plugs/phoneVerification/<名前>.ts の declaration + adapter、選ぶのは選択表 backend-selection.json の phoneVerification。
  // 任意の口(none = 電話番号の確認を使わない)。生成物 ./extensions/phoneVerification.ts が選んだ 1 つの adapter だけを読む
  phoneVerification: {
    change: "add",
    plugs: true,
    export: "adapter",
    type: { from: "@/lib/phoneVerificationBackend/points", name: "PhoneVerificationAdapter" },
    side: "server",
    select: {
      port: "phoneVerification",
      optional: true,
      noneAbout: "電話番号の確認を使わない",
      words: ["start", "confirm"],
      compat: { from: "fixed", value: "firebase" },
    },
  },
  // 選ぶ点: 画面の側。同じ口の点なので、選択表の phoneVerification が server の点と同じ名前の項目を選ぶ。
  // 生成物 ./extensions/phoneVerificationClient.ts が選んだ 1 つの adapter だけを読む
  phoneVerificationClient: {
    change: "add",
    plugs: true,
    export: "adapter",
    type: { from: "@/lib/phoneVerificationBackend/points", name: "PhoneVerificationClientAdapter" },
    side: "client",
    select: {
      port: "phoneVerification",
      optional: true,
      words: ["start", "confirm"],
      compat: { from: "fixed", value: "firebase" },
    },
  },
};
