// src/lib/setup/categories.mjs
// セットアップ定義の区分(SetupService.category)の語彙。区分の名前・表の言葉・行の出し方の正はここ 1 か所で、
// 型 SetupCategory(./types.ts)も道具(scripts/structure/extensions/setupServices.mjs の検査、pnpm ops setup status の表)もここから導く。
// .mjs なのは、tsx を通さない node の道具からも TypeScript からも import できるようにするため(lib domain の fieldTypes.mjs と同じ)。
//
// 並びの順 = 状況の表の行の順。各行:
//   id     区分の名前(定義の category に書く字面)
//   label  表の「区分」の列に出す人の言葉
//   rows   表の行の出し方: "one" = 区分で 1 行(採用が 1 つに決まる物・まとめて扱う物)| "each" = 定義ごとに 1 行
//   summary 採用サービスの列の出し方(rows one の時だけ。無ければ出る定義の label を「・」で): "generated" = 「自動生成(N 件)」(N = 出る定義の数、名前は表の下に出す)
// 区分を足すのは Tier1 だけ(語彙に無い区分は pnpm check extensions が止める)。fork が要る区分は /order next-starter

export const SETUP_CATEGORIES = /** @type {const} */ ([
  { id: "database", label: "データベース", rows: "one" },
  { id: "auth", label: "認証", rows: "one" },
  { id: "cloudKey", label: "クラウドの鍵", rows: "one" },
  { id: "storage", label: "ファイル保管", rows: "one" },
  { id: "mail", label: "メール配信", rows: "one" },
  { id: "sms", label: "SMS 送信", rows: "one" },
  { id: "login", label: "ログイン", rows: "each" },
  { id: "tracking", label: "アクセス解析", rows: "one" },
  { id: "url", label: "公開 URL", rows: "one" },
  { id: "secret", label: "秘密鍵", rows: "one", summary: "generated" },
]);

/** 区分の名前の並び(表の行の順) */
export const SETUP_CATEGORY_IDS = SETUP_CATEGORIES.map((c) => c.id);
