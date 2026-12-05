# setup — 外部サービスの準備の札

## Overview

- 外部サービス 1 つの準備(アカウント・環境変数・確かめ方)を 1 枚の札 `SetupCard` に書くための型と増設点。入口は 2 つ
  - `@/lib/setup`: 札とその部品の型
  - `@/lib/setup/points`: 増設点 `setupCards` の項目の型だけ
- 札は字面だけの値で、道具が構文木で読む。実行時に札を読む所は無い
- 札の名前 = 項目のファイル名(`<持ち主>/plugs/setupCards/<サービス>.ts`)。欄には書かない
- 使う時の決まりは札 .claude/rules/items/lib/setup.md にある

## Usage

- 例(メールのサービスの札、`src/lib/mail/plugs/setupCards/resend.ts`):

```ts
import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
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

- `SetupCard`
  - `title`: 見出し(1 行)
  - `need`: 出る条件 `SetupNeed`
  - `after?`: 先に済ませる札の名前の配列
  - `env`: 環境変数の名前 → `SetupEnvEntry`
  - `run?`: 値を取ってくる命令 / `check?`: 済んだかを確かめる命令 / `console?`: 管理画面の URL
  - `humanOnly`: 人にしかできない場面 `HumanOnlyScene` の配列(無ければ空)
  - `guide`: 手順の文書 `docs/setup/services/<サービス>.md`(`#見出し` 可)
- `SetupNeed` = `{ backend?: "<口>.<実装>"[], feature?: <機能の規則の名前>[], always?: true }`。どれにも当たらない札は「使っていない」として出す(誤りではない)
- `SetupEnvEntry` = `{ how: SetupEnvHow, secret: boolean }`
  - `SetupEnvHow`: `"generated"`(手元で作る)・`"run"`(`run` の命令で取る)・`"console"`(管理画面から人が写す)
- `HumanOnlyScene`: `"login"`・`"identity"`(本人確認)・`"payment"`・`"consent"`(同意)

## Extension

- 増設点 `setupCards`(change add): 差す側の `<ドメイン か lib>/plugs/setupCards/<サービス>.ts` に `export const card`(字面だけ、値の import をしない)
  - 上流のサービスの札は上流の項目、フォークが足すサービスの札はフォークの自分のドメインか lib の項目
  - 一覧は生成物 `src/wiring/setup.ts`(`pnpm generate extensions`)。実行時に読む所は無い
- 検査(`pnpm check extensions`、`scripts/structure/extensions/setupCards.mjs`): 選ぶ点の実装の宣言の `env.required` の名前は、出る札(`need.backend` に `"<口>.<実装>"`、か `need.always`)の `env` のどれかが持つ
  - 欠けは上流(Tier1)の実装なら失敗、fork が足した実装なら警告だけ
  - 札の形も見る: `after` は在る札の名前、`guide` は `docs/setup/services/<札の名前>.md`(`#見出し` 可)、`need.backend` は在る実装の名前

## Related

- `pnpm ops setup status` — 札ごと・env ファイルごとに 済 / 足りない / 使わない を出す(読むだけ)。`pnpm ops setup env` と合わせて [scripts/operations/setup/README.md](../../../scripts/operations/setup/README.md)
- `/setup`(`.claude/skills/setup/SKILL.md`、仮の名前) — status を出し、足りない札を after の順に 1 枚ずつ進める
- [docs/setup/README.md](../../../docs/setup/README.md) — 札ごとの手順のページ(`guide` の先)の一覧
