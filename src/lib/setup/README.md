# setup — 外部サービスのセットアップ定義

## Overview

- 外部サービス 1 つの準備(アカウント・環境変数・確かめ方)を 1 つのセットアップ定義 `SetupService` に書くための型と増設点。入口は 2 つ
  - `@/lib/setup`: セットアップ定義とその部品の型
  - `@/lib/setup/points`: 増設点 `setupServices` の項目の型だけ
- セットアップ定義は字面だけの値で、道具が構文木で読む。実行時に定義を読む所は無い
- 定義の名前 = 項目のファイル名(`<持ち主>/plugs/setupServices/<サービス>.ts`)。欄には書かない
- 使う時の決まりは札 .claude/rules/items/lib/setup.md にある

## Usage

- 例(メールのサービスのセットアップ定義、`src/lib/mail/plugs/setupServices/resend.ts`):

```ts
import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Resend(メールの送信)",
  need: { backend: ["mail.resend"] },
  env: {
    RESEND_API_KEY: { how: "console", secret: true },
  },
  console: "https://resend.com/api-keys",
  humanOnly: ["login"],
  guide: "docs/setup/services/resend.md",
};
```

## API

- `SetupService`
  - `title`: 見出し(1 行)
  - `need`: 出る条件 `SetupNeed`
  - `after?`: 先に済ませる定義の名前の配列
  - `env`: 環境変数の名前 → `SetupEnvEntry`
  - `run?`: 値を取ってくる命令 / `check?`: 済んだかを確かめる命令 / `console?`: 管理画面の URL
  - `humanOnly`: 人にしかできない場面 `HumanOnlyScene` の配列(無ければ空)
  - `guide`: 手順の文書 `docs/setup/services/<サービス>.md`(`#見出し` 可)
- `SetupNeed` = `{ backend?: "<口>.<実装>"[], feature?: <機能の規則の名前>[], always?: true }`。どれにも当たらない定義は「使っていない」として出す(誤りではない)
- `SetupEnvEntry` = `{ how: SetupEnvHow, secret: boolean, optionalIn?: SetupEnvStage[], publicUrlIn?: SetupEnvStage[], fallback?: string }`
  - `SetupEnvHow`: `"generated"`(手元で作る)・`"run"`(`run` の命令で取る)・`"console"`(管理画面から人が写す)
  - `optionalIn?`: この段の env ファイルでは値が無くても足りないとしない(無ければ別の値に落ちる物)。`fallback?` = その時に出す注意 1 行(何に落ちるか。`optionalIn` がある時だけ)
  - `publicUrlIn?`: この段の env ファイルで手元の URL(localhost など)を指す値は足りないとする(公開の URL が要る物)
  - 例: `APP_BASE_URL`(定義 appBaseUrl)は本番で `optionalIn`・`publicUrlIn`(無ければ `VERCEL_URL` → 設定の baseUrl に落ちる、localhost は不可)
- `SetupEnvStage`: `"development"`(`.env.development`)・`"production"`(`.env.production`)
- `HumanOnlyScene`: `"login"`・`"identity"`(本人確認)・`"payment"`・`"consent"`(同意)

## Extension

- 増設点 `setupServices`(change add): 差す側の `<ドメイン か lib>/plugs/setupServices/<サービス>.ts` に `export const service`(字面だけ、値の import をしない)
  - 上流のサービスの定義は上流の項目、フォークが足すサービスの定義はフォークの自分のドメインか lib の項目
  - 一覧は生成物 `src/wiring/setup.ts`(`pnpm generate extensions`)。実行時に読む所は無い
- 検査(`pnpm check extensions`、`scripts/structure/extensions/setupServices.mjs`): 選ぶ点の実装の宣言の `env.required` の名前は、出るセットアップ定義(`need.backend` に `"<口>.<実装>"`、か `need.always`)の `env` のどれかが持つ
  - 欠けは上流(Tier1)の実装なら失敗、fork が足した実装なら警告だけ
  - 定義の形も見る: `after` は在る定義の名前、`guide` は `docs/setup/services/<定義の名前>.md`(`#見出し` 可)、`need.backend` は在る実装の名前、env の項目の印(段の配列・`optionalIn` の無い `fallback` は誤り)

## Related

- `pnpm ops setup status` — セットアップ定義ごと・env ファイルごとに 済 / 足りない / 使わない / 選択表に無い を出す(読むだけ)。`pnpm ops setup env` と合わせて [scripts/operations/setup/README.md](../../../scripts/operations/setup/README.md)
- `/splice`(`.claude/skills/splice/SKILL.md`) — status を出し、足りないセットアップ定義を after の順に 1 つずつ進める。`/splice select` = 選択表を選び直してから、`/splice <定義の名前>` = その定義だけ。進め方「エージェントがやる」は定義の `run` → 管理画面の代行 → `humanOnly` の場面を人に渡す → `check` の順に使う
- [docs/setup/README.md](../../../docs/setup/README.md) — セットアップ定義ごとの手順のページ(`guide` の先)の一覧
