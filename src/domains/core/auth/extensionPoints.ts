// src/domains/core/auth/extensionPoints.ts
// src/domains/core/auth の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 差替点: 1 行スイッチ RateLimitWarningContent(fork は隣に <名前>.replace を作りスイッチを向け替える)
  rateLimitWarningContent: {
    change: "replace",
    default: "src/domains/core/auth/components/Registration/RateLimitWarningContent.default.tsx",
    type: { from: "@/domains/core/auth/components/Registration/RateLimitWarningContent.default", name: "RateLimitWarningContentProps" },
    side: "client",
  },
  // 差替点: API ルートの Factory の利用者の解き方(点 routeFactoryUser の上流の項目、1 行スイッチ plugs/routeFactoryUser/session.ts。
  // ちょうど 1 つの点なので fork は 2 つ目を足さず、隣に session.replace.ts を作りスイッチを向け替える、D53)
  authRouteFactoryUser: {
    change: "replace",
    default: "src/domains/core/auth/plugs/routeFactoryUser/session.default.ts",
    type: { from: "@/lib/routeFactory/points", name: "RouteUserPlug" },
    side: "server",
  },
  // 差替点: proxy の利用者の解き方(点 proxyUser の上流の項目、1 行スイッチ plugs/proxyUser/session.ts。
  // ちょうど 1 つの点なので fork は 2 つ目を足さず、隣に session.replace.ts を作りスイッチを向け替える、D53)
  authProxyUser: {
    change: "replace",
    default: "src/domains/core/auth/plugs/proxyUser/session.default.ts",
    type: { from: "@/proxies/points", name: "ProxyUserPlug" },
    side: "server",
  },
  // 差替点: ページの守りの利用者の束(点 pageGuardUser の上流の項目、1 行スイッチ plugs/pageGuardUser/session.ts。
  // ちょうど 1 つの点なので fork は 2 つ目を足さず、隣に session.replace.ts を作りスイッチを向け替える、D53)
  authPageGuardUser: {
    change: "replace",
    default: "src/domains/core/auth/plugs/pageGuardUser/session.default.ts",
    type: { from: "@/lib/pageGuard/points", name: "PageGuardUserPlug" },
    side: "server",
  },
  // 差替点: 枠のログインの状態とログアウト(点 frameSession の上流の項目、1 行スイッチ plugs/frameSession/session.ts。
  // ちょうど 1 つの点なので fork は 2 つ目を足さず、隣に session.replace.tsx を作りスイッチを向け替える、D53)
  authFrameSession: {
    change: "replace",
    default: "src/domains/core/auth/plugs/frameSession/session.default.tsx",
    type: { from: "@/app/_layout/points", name: "FrameSessionPlug" },
    side: "client",
  },
  // 外部の id の持ち主(auth.externalIdOwner): <ドメイン>/plugs/externalIdOwners/<名前>.ts の export const owner(0 個以上)。
  // 外部ログインの戻りで新しい利用者を作る前に、その外部の id を別の利用者が持つかを聞く(読むだけ)。持っていれば作らず、その利用者でのログインへ案内する(linked_account)。
  // 使う時に門番で閉じたドメインの項目を外す(閉じた userLineProfile は答えない)。読み手 services/server/connections/externalIdOwner.ts
  externalIdOwners: {
    change: "add",
    plugs: true,
    export: "owner",
    type: { from: "@/domains/core/auth/types", name: "ExternalIdOwner" },
    side: "server",
  },
  // 用途(auth.connectionUses、D54 (2)(3)): <ドメイン>/plugs/connectionUses/<名前>.ts の export const use(0 個以上、名前 = ファイル名 = 項目の name)。
  // 外部の提供元とのつながりを何に使うか(上流: login = auth、notify = messaging、api = userXProfile)。求める情報・鍵の枠・1 人の上限・
  // 許可を出した / 外した時の処理(本体の取引の中、外への副作用は送り箱だけ)を宣言する。提供元 × 用途の要求は提供元の項目か用途の requests の片方だけ
  // (読み手 services/server/connections/catalog.ts が投げる)。使う時に門番で閉じたドメインの項目を外す
  connectionUses: {
    change: "add",
    plugs: true,
    export: "use",
    type: { from: "@/domains/core/auth/types", name: "ConnectionUseItem" },
    side: "server",
    key: "name",
  },
  // 提供元の出来事(auth.connectionEvents、D54 (6) D55 D61 (4)): <ドメイン>/plugs/connectionEvents/<名前>.ts の export const item(0 個以上)。
  // 受け口 /api/webhook/[provider] が署名を確かめ受け取りを記録した出来事を、提供元 × 種類が合う項目へ並びの順に渡す(1 つの出来事 = 1 つの取引、
  // 外への副作用は送り箱だけ)。上流: auth の lineFriendStatus(LINE の友だちの状態 → 通知の許可の provider_state)。
  // 使う時に門番で閉じたドメインの項目を外す。読み手 services/server/connections/events/
  connectionEvents: {
    change: "add",
    plugs: true,
    export: "item",
    type: { from: "@/domains/core/auth/types", name: "ConnectionEventHandler" },
    side: "server",
  },
  // 本登録フォームの同意の差し込み(auth.signupFlow、D48 D110): <ドメイン>/plugs/signupConsents/<名前>.ts の export const item(0 個以上、
  // name = フォームの値 consents の鍵)。記録の持ち主のドメインに置く(上流: messaging の marketingConsent)。本登録の送信の取引の中で、
  // 値を送った項目だけを呼ぶ(上流のフォームに欄は無く値は形を決めずに渡す)。使う時に門番で閉じたドメインの項目を外す。読み手 services/server/signup/submit.ts
  signupConsents: {
    change: "add",
    plugs: true,
    export: "item",
    type: { from: "@/domains/core/auth/types", name: "SignupConsentItem" },
    side: "server",
    key: "name",
  },
};

// 常設(どの機能の規則にも載らず常に開く、明示の宣言 D22・D53)。規則の domains に載せると地区の地図の生成で止まる
export const alwaysOpen = true;
