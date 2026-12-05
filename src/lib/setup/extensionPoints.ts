// src/lib/setup/extensionPoints.ts
// 外部サービスの準備の部品(lib)の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md
// 一覧は生成物 src/wiring/setup.ts(pnpm generate extensions)。lib は一覧を読まない

export const extensionPoints = {
  // セットアップ定義: 差す側の <ドメイン>/plugs/setupServices/<サービス>.ts(lib は <lib>/plugs/…)の export const service(SetupService、字面だけ)。
  // セットアップ定義 1 つ = 外部サービス 1 つ。定義の名前 = ファイル名。道具が構文木で読み、実行時に読む所は無い
  setupServices: {
    change: "add",
    plugs: true,
    export: "service",
    type: { from: "@/lib/setup/points", name: "SetupService" },
    side: "server",
    pureImports: true,
    target: "wiring",
  },
};
