// src/domains/core/userProfile/extensionPoints.ts
// userProfile の拡張点の宣言(リテラルだけ)。一覧はプロフィールの登録 entities/<ロール ID>Profile/entity.json から pnpm generate role が ./extensions/<点>.ts を書く。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  profileBases: { change: "add", writer: "role:generate", side: "server" },
  profileConfigs: { change: "add", writer: "role:generate", side: "shared" },
  profileSchemas: { change: "add", writer: "role:generate", side: "shared" },
  profileTables: { change: "add", writer: "role:generate", side: "server" },
  // 上書きの対象: ロールごとのプロフィールの登録の宣言 entities/<ロール ID>Profile/entity.json(D376)。隣の entity.override.ts
  // (export const entityOverride = { … } satisfies ProfileOverride)が書いてよい鍵。表の形を変える fields と、汎用の口を開ける apiAccess は無い。
  // fork は自分のロールのプロフィールの登録をここに足してよい(addable)。登録の上書きの点 src/lib/domain の entities より狭い対象なので、この点が受ける
  profileRegistrations: {
    change: "override",
    overrides: "src/domains/core/userProfile/entities/*/entity.json",
    addable: true,
    export: "entityOverride",
    side: "server",
    overrideOf: ["tags", "searchFields", "audit", "cache"],
  },
} as const;

// 常設(どの機能の規則にも載らず常に開く、明示の宣言 D22・D53)。規則の domains に載せると地区の地図の生成で止まる
export const alwaysOpen = true;
