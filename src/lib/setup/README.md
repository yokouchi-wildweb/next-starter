# setup — 外部サービスのセットアップ定義

## Overview

- 外部サービス 1 つの準備(アカウント・環境変数・確かめ方)を 1 つのセットアップ定義 `SetupService` に書くための型と増設点、定義の区分の語彙。入口は 3 つ
  - `@/lib/setup`: セットアップ定義とその部品の型
  - `@/lib/setup/points`: 増設点 `setupServices` の項目の型だけ
  - `@/lib/setup/node.mjs`(scripts からは相対): 区分の語彙 `SETUP_CATEGORIES`・`SETUP_CATEGORY_IDS`(素の node で読める JS)
- セットアップ定義は字面だけの値で、道具が構文木で読む。実行時に定義を読む所は無い
- 定義の名前 = 項目のファイル名(`<持ち主>/plugs/setupServices/<サービス>.ts`)。欄には書かない
- 使う時の決まりは札 .claude/rules/items/lib/setup.md にある

## Usage

- 例(メールのサービスのセットアップ定義、`src/lib/mail/plugs/setupServices/resend.ts`):

```ts
import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Resend(メールの送信)",
  label: "Resend",
  category: "mail",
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
  - `label`: 短い名前(状況の表の採用サービスに出す。例 `"Resend"`)。`title` は長い見出しで未設定の内訳に出す
  - `category`: 区分 `SetupCategory`(状況の表の行。下の区分の表のどれか)
  - `need`: 出る条件 `SetupNeed`
  - `after?`: 先に済ませる定義の名前の配列
  - `env`: 環境変数の名前 → `SetupEnvEntry`
  - `run?`: 値を取ってくる命令 / `check?`: 済んだかを確かめる命令 / `console?`: 管理画面の URL
  - `humanOnly`: 人にしかできない場面 `HumanOnlyScene` の配列(無ければ空)
  - `guide`: 手順の文書 `docs/setup/services/<サービス>.md`(`#見出し` 可)
- `SetupNeed` = `{ backend?: "<口>.<実装>"[], feature?: <機能の規則の名前>[], always?: true, connection?: <外部の提供元の名前>[], messagingChannel?: ("<送信チャンネル>" | "<送信チャンネル>.<業者>")[] }`。どれにも当たらない定義は「使っていない」として出す(誤りではない)
  - `connection`: その提供元(lib authBackend の増設点 `connectionProviders` の項目の名前、例 `"google"`)の用途が 1 つでも開いていれば出る。開いた用途の判定は auth の持ち物(`openConnectionUses`)で、lib は名前だけ持つ(上流のログインの定義 google・line・x が使う)
  - `messagingChannel`: messaging の送信チャンネル(増設点 `messagingChannels` の項目の名前 = 鍵)が入っていれば出る。業者まで書くと、送信チャンネルの項目の `provider` が同じ時だけ出る(例 twilio の定義の `"sms.twilio"`。業者を替えたリポでは出ない)。入っているかは `pnpm ops setup status` が messaging の一覧から集めて渡す
    - 任意の欄。書かない定義は今までと同じに出る。fork の定義も同じに使える(CHANGE_TYPES の 3 add = 自分の `plugs/setupServices/<サービス>.ts` に書く。例 自分のプッシュの定義に `["push"]`、自分の SMS の業者の定義に `["sms.acme"]`)
- `SetupEnvEntry` = `{ how: SetupEnvHow, secret: boolean, optionalIn?: SetupEnvStage[], publicUrlIn?: SetupEnvStage[], fallback?: string }`
  - `SetupEnvHow`: `"generated"`(手元で作る)・`"run"`(`run` の命令で取る)・`"console"`(管理画面から人が写す)
  - `optionalIn?`: この段の env ファイルでは値が無くても足りないとしない(無ければ別の値に落ちる物)。`fallback?` = その時に出す注意 1 行(何に落ちるか。`optionalIn` がある時だけ)
  - `publicUrlIn?`: この段の env ファイルで手元の URL(localhost など)を指す値は足りないとする(公開の URL が要る物)
  - 例: `APP_BASE_URL`(定義 appBaseUrl)は本番で `optionalIn`・`publicUrlIn`(無ければ `VERCEL_URL` → 設定の baseUrl に落ちる、localhost は不可)
- `SetupEnvStage`: `"development"`(`.env.development`)・`"production"`(`.env.production`)
- `SetupCategory` = 語彙 `SETUP_CATEGORIES`(`categories.mjs`)の `id` のどれか。型は語彙から導くので手で並べない
- `SETUP_CATEGORIES`: 区分ごとに `{ id, label, rows }`。並び = 状況の表の行の順。`label` = 表の「区分」の列の言葉、`rows` = `"one"`(区分で 1 行)| `"each"`(定義ごとに 1 行)、`summary?` = `"generated"`(rows one の採用サービスの列を「自動生成(N 件)」にし、名前は表の下に出す。今は `secret`)

| id | label | rows | 今の定義 |
| --- | --- | --- | --- |
| `database` | データベース | one | neon |
| `auth` | 認証 | one | firebase |
| `cloudKey` | クラウドの鍵 | one | gcpServiceAccount(認証とファイル保管の両方の前提) |
| `storage` | ファイル保管 | one | gcs |
| `mail` | メール配信 | one | resend・sendgrid・smtp(採用は選択表で決まる 1 つ) |
| `sms` | SMS 送信 | one | twilio |
| `login` | ログイン | each | firebasePasswordHash・google・line・x |
| `tracking` | アクセス解析 | one | googleTag・clarity(どちらも任意。ID を入れた物だけが採用サービスに出る) |
| `url` | 公開 URL | one | appBaseUrl |
| `secret` | 秘密鍵 | one(自動生成) | jwt・encryption・cron・unsubscribe(手元で作る値) |

- `HumanOnlyScene`: `"login"`・`"identity"`(本人確認)・`"payment"`・`"consent"`(同意)

## Extension

- 増設点 `setupServices`(change add): 差す側の `<ドメイン か lib>/plugs/setupServices/<サービス>.ts` に `export const service`(字面だけ、値の import をしない)
  - 上流のサービスの定義は上流の項目、フォークが足すサービスの定義はフォークの自分のドメインか lib の項目
  - 一覧は生成物 `src/wiring/setup.ts`(`pnpm generate extensions`)。実行時に読む所は無い
- 検査(`pnpm check extensions`、`scripts/structure/extensions/setupServices.mjs`): 選ぶ点の実装の宣言の `env.required` の名前は、出るセットアップ定義(`need.backend` に `"<口>.<実装>"`、か `need.always`)の `env` のどれかが持つ
  - 欠けは上流(Tier1)の実装なら失敗、fork が足した実装なら警告だけ
  - 定義の形も見る: `after` は在る定義の名前、`guide` は `docs/setup/services/<定義の名前>.md`(`#見出し` 可)、`need.backend` は在る実装の名前、`need.connection` は在る外部の提供元の名前、`need.messagingChannel` の鍵は在る送信チャンネルの名前(業者は照らさない)、env の項目の印(段の配列・`optionalIn` の無い `fallback` は誤り)、`label` が空でない、`category` が語彙のどれか(無い・語彙に無いは fork の定義も失敗)
- 区分を足せるのは Tier1 だけ(語彙は `categories.mjs` の 1 か所)。fork が要る区分は `/order next-starter`

## Related

- `pnpm ops setup status` — セットアップ定義ごと・env ファイルごとに 済 / 足りない / 使わない / 選択表に無い を出す(読むだけ)。`pnpm ops setup env` と合わせて [scripts/operations/setup/README.md](../../../scripts/operations/setup/README.md)
- `/splice`(`.claude/skills/splice/SKILL.md`) — status を出し、足りないセットアップ定義を after の順に 1 つずつ進める。`/splice select` = 選択表を選び直してから、`/splice <定義の名前>` = その定義だけ。進め方「エージェントがやる」は定義の `run` → 管理画面の代行 → `humanOnly` の場面を人に渡す → `check` の順に使う
- [docs/setup/README.md](../../../docs/setup/README.md) — セットアップ定義ごとの手順のページ(`guide` の先)の一覧
