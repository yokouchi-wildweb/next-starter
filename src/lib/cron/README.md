# cron 基盤

## Overview

- `/api/cron/*` 配下の定期タスク用 API ルートと、CLI からも同じタスクを呼ぶための共通基盤
- 1 タスク = 1 フォルダ `src/app/api/cron/<name>/`。一覧ファイル（レジストリ）は持たない。API ルート・CLI（`pnpm task`）・`vercel.json` の生成は、どれもこのフォルダを走査して同じ定義を読む
- upstream / fork / さらに下流の Tier も、タスクを足すときはフォルダを 1 つ足すだけで、共有ファイルを編集しない
- CLI 側のランナーは `pnpm task <task-name>`（`scripts/runner/task/run.ts`）。定期タスクに加えて、バックフィル・データ移行などのワンショット運用タスクも扱う（置き場は持ち主のドメインの `src/domains/<ドメイン>/scripts/{tasks,migrations}/<名前>.ts`、名前 `<ドメイン>:<名前>`、`src/lib/task/README.md`）
- 決まり（task.ts の役目・動的 import・門番を読まない・enabled・wiring・二重処理・ワンショットの置き場・個人情報の prune・上書き後の再生成）は札 `.claude/rules/items/lib/cron.md`。1 タスク 1 フォルダと vercel.json の生成は CLAUDE.md ITEMS cron_wiring、時間予算付きバッチは budgeted_cron

## Usage

### 新しい定期タスクを追加する

フォルダを 1 つ足し、`vercel.json` を再生成する(全部のリポが自分の `vercel.json` と repo.json の `vercel.plan` を持つ。全部の fork が Vercel にデプロイする)。漏れは `pnpm test scripts/structure/cron/cronWiring.test.mjs` と Vercel 上のビルドが検出する。

#### 1. task.ts

```ts
// src/app/api/cron/my-task/task.ts
import type { CronTaskDefinition } from "@/lib/cron";
import { myDomainConfig } from "@/domains/myDomain/config"; // 値の既定はドメインの config.ts、fork の上書きは src/config/domains/

export const cronTask: CronTaskDefinition = {
  name: "my-task", // フォルダ名と同じ
  description: "何をするタスクか（pnpm task --list に出る）",
  schedule: "0 18 * * *", // UTC。毎日 03:00 JST
  // 任意。機能以外の追加条件だけ（機能の入切は書かない: 機能のフォルダを import すれば門が付く。下の「機能の門（自動）」）。config だけを見る
  enabled: () => myDomainConfig.reminders.length > 0,
  run: async () => {
    const { runMyTask } = await import("@/domains/myDomain/services/server/myTask");
    return await runMyTask();
  },
};
```

- 閉じられる機能のタスクは、機能のフォルダを import すれば門が付く（`pnpm generate extensions` で規則の `cronPaths` に出る）
- 設定のメンテナンスの期間は飛ばされる（下の Internals「メンテナンス」）。飛ばすと取りこぼすタスクだけ `maintenance: "pass"` を書く（API ルートと同じ語。Tier1 のタスクは書いていない: 掃除・集計・期限切れの処理は次の回で追いつく）
  - 厳しい段（`strict`、書き込みの凍結）では `"pass"` のタスクも飛ぶ。凍結の間も止められないタスクだけ `maintenance: "always"` を書く（Tier1 には無い）。`"always"` のタスクは DB の凍結の許し（`allowFrozenWrites("always-route")`、`@/lib/drizzle`）の中で走る
- `run` は動的 import（`pnpm generate cron` や `pnpm task --list` が task.ts を読むだけで DB などの依存を読み込まない）
- ドメイン名からサービスを引く処理に登録表を渡すときは、`run` の中で `src/wiring/domainRegistry.ts` を動的 import して渡す（例: storage-sweep の `lookupService`。wiring を読めるのは task.ts だけ: `pnpm test src/wiring/wiring.test.mjs`）

#### 2. route.ts（1 行）

```ts
// src/app/api/cron/my-task/route.ts
import { createCronTaskRoute } from "@/wiring/cronRoute"; // 門番を結んだ版（@/lib/cron の作り手は lint cron-route-via-wiring で不可）
import { cronTask } from "./task";

export const maxDuration = 300; // 重い処理のときだけ

export const GET = createCronTaskRoute(cronTask);
```

#### 3. vercel.json を再生成（vercel.json を持つリポ）

```bash
pnpm generate cron                       # プラン = repo.json の vercel.plan
pnpm generate cron -- --plan <hobby|pro> # プランを指定して(vercel.plan より先)
```

- プランは repo.json の `vercel.plan` に 1 度だけ書く(`pnpm workflow repo-json set vercel.plan <hobby|pro>`。Vercel の契約どおり: Pro は pro、無料は hobby)
- `vercel.plan` と `vercel.json` は全部のリポに必須(デプロイ前のリポも持つ)。`vercel.plan` が無ければ `pnpm generate cron` は `pnpm workflow repo-json set vercel.plan <hobby|pro>` を名指して止まり、`pnpm check cron` と `pnpm workflow ownership check` も 2 つの命令を名指して止まる

`pnpm task my-task` はフォルダを置いた時点で使える。タスクを消すときもフォルダを消して再生成する。
upstream でタスクを足す・消すときは、fork 向けに `pnpm generate cron` を `required_actions` に書いた notice を同じ commit で出す(`/sluice` で出荷すると判定と起票まで行う)
（CLAUDE.md `cron_wiring`）。

### 時間予算付きバッチ（maxDuration で殺されないために）

serverless では 1 回の実行が maxDuration（Vercel 既定 300s）で途中 kill される。
「毎回全件を舐める」タスクは成長とともに必ずここに当たり、**毎回途中で死んで一度も完走しない**状態になる。
無制限に増えるデータを扱う cron は、最初から次の 2 つで組む:

- `runBudgetedBatches({ deadline, fetchNext, processChunk, onChunkDone, maxItems?, maxChunks? })`
  - 締切をチャンク開始前に判定し、処理中のチャンクは完走させてから抜ける
  - `onChunkDone` で進捗を永続化（チェックポイント前進など）すれば、kill されても次回は続きから
  - 戻り値 `{ processed, chunks, exhausted, budgetExhausted, stopReason }` をそのままレスポンスに載せる
- `createDeadline(budgetMs)` — `budgetMs` は maxDuration そのものではなく
  「maxDuration − 1 チャンクの最大所要時間 − 余裕」（300s なら 240_000 程度）

進捗の永続化先は `@/domains/cronCheckpoint/services/server`（`getCheckpoint` / `advanceCheckpoint`、単調前進）。
「ソースの `updated_at` から read-model を差分更新する」典型パターンは、これらを合成済みの
`@/domains/incrementalRefresh/services/server`（`createIncrementalRefresh`）を使う。

### 期限で行を消す(増設点 expiryRules の項目)

期限を過ぎた行を消す掃除は、定期タスクのフォルダを足さず、持ち主のドメインに項目を 1 つ置く。1 本の定期タスク `expiry-prune`(毎日 03:50 JST)が全部の項目を回す。

```ts
// src/domains/<ドメイン>/plugs/expiryRules/<名前>.ts
import { sql } from "drizzle-orm";
import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "wallet_lots",       // 表の名前(字面)
  key: "id",                  // 行を指す列
  rule: { kind: "age", column: "created_at", days: () => walletConfig.lotPruneRetentionDays },
  where: sql`remaining = 0`,  // 絞るだけ(任意)
  // batchSize: 1000,         // 1 束の行の数(既定 1000)
  // pii: true,               // 個人情報の削除: fork の上書きで止められない
};
```

- `rule` は 3 つ: `{ kind: "expiresAt", column }`(列の時刻が今より前)/ `{ kind: "age", column, days }`(列の時刻から days 日。days は数か設定を読む関数)/ `{ kind: "rowDays", column, daysColumn }`(列の時刻 + 行の日数の列)
- 消し方は 2 つ: 既定は直の DELETE(上の例)。行ごとに監査・ファイルの取り消し・出来事の点などが要る削除は、項目が `remove` を渡し、持ち主のドメインの公開の削除の手順で消す(下)
- 閉じたドメインの項目は門番で外れる(表が作られていないので)
- 置いたら `pnpm generate extensions`(一覧 `src/wiring/cron.ts`)。定期タスクは増えないので `pnpm generate cron` は要らない

消し方を渡す項目(`remove`):

```ts
// src/domains/<ドメイン>/plugs/expiryRules/<名前>.ts
import { sql } from "drizzle-orm";
import type { ExpiryRule } from "@/lib/cron/points";

export const rule: ExpiryRule = {
  table: "users",
  key: "id",
  rule: { kind: "age", column: "created_at", days: 7 },
  where: sql`is_demo`,
  // batchSize: 50,           // remove の項目は既定 50(1〜1000)
  remove: async (keys, { condition }) => {
    // 鍵ごとに持ち主の公開の削除の手順を呼ぶ: 自分の TX で condition を確かめ直し(合わなければ飛ばす)、もう無い行は消せたと数える
    // 1 行の失敗は投げずに failed へ(記録され、次の回にもう一度選ばれる)
    return { removed: keys.length, failed: [] };
  },
};
```

- 選び方: 行の鍵を持たずに `SELECT <key> … WHERE <規則> AND <key> > <この回の続き> ORDER BY <key> LIMIT n`(外への呼び出しの間に行を押さえない)。束ごとに `remove(keys, { now, deadline, condition })`
- 持ち主の務め: 1 行ずつ冪等、`condition` を自分の TX で確かめ直してから消す(選んでから条件が変わる競合を防ぐ)、1 行の失敗は `failed` に返す(束ごと投げると、その束の鍵が全部失敗として記録される)
- 失敗: 実行の結果 `items[].failed`(数と先頭 20 件)に載り、cron の成功の JSON ログに出る。鍵の順で先へ進み、後ろの行・項目を詰まらせない。失敗の行は条件に合うまま残り、次の回にもう一度選ばれる
- 項目ごとの失敗: 投げた項目(SQL の誤りなど)は飛ばして次の項目へ進み、最後に実行全体が失敗で終わる(Internals「期限の削除の 1 本」)
- 別のドメインの表を消す項目は、その持ち主の公開の削除の手順を呼ぶ `remove` を渡す(札 expiry_rules。検査はしない)

### スケジュールのセットアップ

#### Vercel（推奨）

```bash
pnpm generate cron -- --plan hobby   # Vercel Hobby: 全タスクを 1 日 1 回
pnpm generate cron -- --plan pro     # Vercel Pro:   task.ts の schedule どおり
```

`vercel.json` の `crons` だけを書き換える（他のキーと `/api/cron/` の外のエントリは残す）。生成した `vercel.json` をコミットする。
`CRON_SECRET` は `pnpm ops setup env` が `.env.production` に作り、`pnpm live` が Vercel の本番に足す（Vercel Cron は `Authorization: Bearer ${CRON_SECRET}` を自動で付ける）。
新規 fork は `/settle` がこれを済ませる。`vercel.json` は各リポジトリが自分のもの（型 5 self）を自分のフォルダから生成してコミットする（upstream も同じ）。
プランは `--plan` を省けば repo.json の `vercel.plan`（上の「3. vercel.json を再生成」）。

- **再生成が要るとき**: タスクのフォルダが増減したとき・schedule を変えたとき（どちらも upstream からの merge を含む）・`task.override.ts` を置いた・変えたとき・プランを変えたとき
- **検査**: `pnpm check cron` が `vercel.json` と生成結果を突き合わせる（無い・エントリの漏れ・消えたタスクの残骸・時刻の手書き → 失敗）。
  プランは repo.json の `vercel.plan` と照らし、もう一方のプランの生成結果なら失敗する（直し方を 2 通り出す: 宣言どおりに再生成するか、宣言を直す）。
  `vercel.plan` が無ければどちらのプランの生成結果も通し、宣言を促す警告を出す。
  同じ `/api/cron/` のパスが `crons` と `schedules` の両方にあれば二重実行になるので失敗する（cron タスクは `crons` だけに置く）。
  `pnpm build` は Vercel 上（`VERCEL=1`）でだけ冒頭にこれを実行し、`pnpm live` 系もデプロイ前に実行する。
  定期タスクを意図して 1 本も動かさないデプロイ（デモ環境等）だけは環境変数 `SKIP_CRON_CHECK=1` で外す
- **上限**: Vercel の cron は 1 プロジェクト 100 本まで（全プラン共通）。Hobby は 1 日 1 回より細かい式でデプロイが失敗し、
  起動時刻も指定時刻から最大 59 分ずれる。`--plan hobby` は 1 日 1 回より細かいタスクを 19:00 UTC から 5 分ずつずらして 1 日 1 回にし、
  生成時に警告を出す（`expire-pending-purchases` の期限切れ反映や `wallet-expiration-notice` の送信が最大 1 日遅れる）。困るなら Pro にする
- **確認**: デプロイ後、Vercel の Cron Jobs タブにタスクごとのエントリが出ていること（手動実行もそこからできる）

#### Vercel 以外（CLI）

任意のスケジューラから `pnpm task --due` を**毎分 1 本**だけ呼ぶ。今の分（UTC）に `schedule` が一致するタスクを CLI が判定して順に実行する
（API ルートを経由しないので `CRON_SECRET` は不要、DB 等の環境変数は必要）。1 つ失敗しても残りは実行して最後に exit 1。

```cron
# Docker + cron(本番ホスト。向き先は書く入口の共通の守り: 本番は --env production と、非対話なので --confirm=production が要る)
* * * * * cd /app && pnpm task --due --env production --confirm=production
```

env ファイルを置かずホストの環境変数で動かすときは、`APP_ENV=production` が環境変数にあれば `.env.production` が無くても進む(`scripts/runner/guard/README.md`「ホストの env」)。個別の `pnpm task <name>` も同じ旗を付ける。

毎分起動できないスケジューラ（GitHub Actions は最短 5 分）では `--due` は使えない。個別に `pnpm task <name>` を登録する。
登録済みタスクの一覧（schedule・有効/無効・説明つき）は `pnpm task --list`。

### CLI 専用タスク（定期実行しない）

ドメインの `scripts/tasks/` か `scripts/migrations/` にだけあり、`src/app/api/cron/` にフォルダが無いタスク（vercel.json に載らない = 定期実行されない）。

- `user:bulk-change-status -- --to <状態> (--users <id>[,...] | --file <path>) --reason "<理由>" [--from <状態>] [--dry-run]` — 運用コマンド: ユーザーの状態の一括変更(1 人ずつ changeStatus と同じ道、打ち直すと変わった人を飛ばす)。詳細: `src/domains/core/user/README.md` の「状態をまとめて変える」
- `wallet:bulk-grant -- --wallet-type <通貨> --kind grant|compensation (--users <id>[,...] --amount <n> | --file <path>) --reason "<理由>" [--dry-run]` — 運用コマンド: 一括付与と補填(1 transaction、中身から作る止める鍵で二度付けない)。詳細: `src/domains/core/wallet/README.md` の「一括付与と補填」
- `wallet:reverse-history -- --history <id>[,<id>...] | --batch <request_batch_id> --reason "<理由>" [--dry-run]` — 運用コマンド: 間違えた取引を逆向きの調整で打ち消す(行ごとの止める鍵で二度取り消さない)。詳細: `src/domains/core/wallet/README.md` の「取引の取り消し」
- `purchaseQuota:cleanup` — 90 日より古い購入クォータ台帳を物理削除する定期メンテナンス（任意）。定期実行したい fork は `src/app/api/cron/<別名>/` に task.ts と route.ts を足す（定期タスクは平らな名前、ドメインのタスクは `<ドメイン>:<名前>` なので重ならない）。詳細: `src/domains/core/purchaseQuota/README.md` の「cron」
- ワンショット（**定期実行してはいけない**。導入時などに手動で 1 回だけ実行する）:
  - `wallet:lots-init` — ウォレット有効期限の導入時のデータ移行。対象通貨の指定が必須（`-- --wallet-type <通貨>` か `-- --all`）。再実行は対象通貨の全ユーザーの失効カウントをリセットする
  - `wallet:lots-init-from-history` — `wallet:lots-init` の代替（導入時に**どちらか一方だけ**実行）。付与履歴から実際の付与日でロットを復元し、既に期限を過ぎた分は次回の `wallet-expire-lots` で没収される。対象通貨の指定は `wallet:lots-init` と同じく必須。`--dry-run` で対象件数と没収見込み額を事前確認できる。詳細: `src/domains/core/wallet/README.md` の「導入手順（ダウンストリーム）」
  - `user:name-dedup` — 表示名の一意性（`userConfig.name.unique`）有効化時に既存の重複表示名へサフィックスを付けて解消する。冪等。`-- --dry-run` で事前確認。詳細: `src/domains/core/user/README.md` の「表示名 = ユーザー名（バリデーションと一意性）」
  - `user:status-history-backfill` — `user_status_histories` の過去分を retention 内の `audit_logs` から復元する。冪等。詳細: `src/domains/core/user/README.md` の「ステータス遷移履歴」
  - `analytics:rollup-backfill -- <metricKey> [--from YYYY-MM-DD] [--to YYYY-MM-DD]` — 日次ロールアップの過去分を再計算する（遡及修正の再計算経路を兼ねる）。詳細: `src/domains/core/analytics/README.md`

### タスク一覧

`pnpm task --list` が `src/app/api/cron/*/task.ts` から一覧（schedule・有効/無効・説明）を出す。各タスクの詳細と運用上の注意は、
処理本体があるドメイン（task.ts の `run` が import するドメイン）の README を見る。期限の削除は 1 本の `expiry-prune` が増設点 expiryRules の項目を回し、各項目の説明は差したドメインの README にある。

## API

### 公開の口（入口 `.` = `@/lib/cron`・入口 `./node` = `@/lib/cron/node`）

- `types.ts` — タスク定義の型 `CronTaskDefinition`
- `maintenance.ts` — メンテナンスで飛ばすかの判定 `skipsForMaintenance(declaration, level)`（純関数、段の語 `CronMaintenanceLevel`・宣言の語 `CronMaintenanceDeclaration`）。route と `pnpm task --due` が同じ判定を使う
- `cronExpression.ts` — cron 式の検証・照合（`isValidCronExpression` / `isAtMostDailySchedule` / `matchesCronExpression`）
- `auth.ts` — 共通認証（`CRON_SECRET` の Bearer 検証）
- `createCronRoute.ts` — API ルート生成ファクトリ（`createCronRoute`、task.ts の定義から作る `createCronTaskRoute`）。省略可の依存 `gate`（住所 → 閉か）で機能の門を、`maintenance`（`CronRouteMaintenance` = `{ activeLevel }`: 今の段 `normal` | `strict`、期間の外は `null`）でメンテナンスを受ける。route.ts は直接読まず、門番を結んだ `@/wiring/cronRoute` を使う
- `vercelCrons.ts` — `vercel.json` の crons の生成・検査・宣言なしのプランの読み方（純関数。宣言 `vercel.plan` は呼び手が `readVercelPlan` で読んで渡す）
- `extensionPoints.ts` — 上書きの対象の点 `cronTasks` の宣言（`task.override.ts` が書いてよい鍵 = `schedule`・`disabled`。読み手は `discover.ts`、値の検査 = cron 式・真偽はそちら）
- `discover.ts` — task を探す処理（`src/app/api/cron/<name>/` の走査・`task.override.ts` の反映・`listCronTaskDirs` / `loadCronTasks` / `scheduledCronTasks`）。入口 `./node`（`node.ts` が出す。`@/lib/cron/node`。node:fs を使う。画面からは読まない）。門番は読まず、閉じているかは呼ぶ側が `closedBy` で渡す。生成器・検査（`scripts/structure/cron`）と `pnpm task` が共有する
- `runBudgetedBatches.ts` — 時間予算付き・再開可能バッチランナー（下記）
- `expiry.ts` — 期限の削除: 項目の型 `ExpiryRule`・消し方の型 `ExpiryRemove`(`(keys, ExpiryRemoveContext) => ExpiryRemoveResult`、入口 `./points` も)、1 回の実行 `runExpiryRules({ items, store, checkpoint, deadline })` → `{ skipped?: "no-items" | "locked", items: [{ name, deleted, exhausted, failed?, error? }], truncated }`(投げた項目があれば、ほかを回し終えた後に `ExpiryRunFailedError` を投げる。`result`・`notReached` を持つ)、SQL の組み立て `expiryDeleteQuery`・`expirySelectKeysQuery`(remove の項目の鍵の SELECT)・`expiryCondition`、束の数 `expiryBatchSize`、項目の字面の確かめ `expiryRuleProblems`
- `expiryStore.ts` — 期限の削除の本物の表 `drizzleExpiryStore`(1 本の鍵・1 束の DELETE・remove の項目の 1 束の鍵の SELECT `selectKeys`)。DELETE は `executeWrite`(`@/lib/drizzle`)で、項目の表の名前から宣言の表の `tables` で引いた登録を名乗る(外部キーの連鎖の子の印は自動)。入口 `./server`(`server.ts`、`@/lib/cron/server`)
- `index.ts` — 公開エントリ

周辺: `src/app/api/cron/<name>/{task.ts,route.ts}`（各タスク）・`task.override.ts`（fork の上書き、任意）/ `src/wiring/cronRoute.ts`（門番を結んだ `createCronTaskRoute`）/
`scripts/structure/cron/`（`discover.ts` = `@/lib/cron/node` に門番を結ぶ呼び手、`pnpm generate cron` / `pnpm check cron`、`cronWiring.test.mjs` = `pnpm test scripts/structure/cron/cronWiring.test.mjs`）

### 認証

- 本番・preview: `Authorization: Bearer ${CRON_SECRET}` ヘッダ必須
- development: 認証バイパス（ローカル動作確認用）
- `CRON_SECRET` 未設定時は本番で fail-closed（401 を返す）

## Extension

### 期限の削除の項目を変える(fork)

- 上流の項目の隣の `<名前>.override.ts` に `export const override = { enabled?, batchSize? }`(ほかの鍵は `pnpm check extensions` が止める)
- `pii: true` の項目(個人情報の削除)に `enabled: false` は書けない(生成と検査が止める。札の pii_prune_kept)
- 自分の掃除は自分のドメインに項目を足す(`plugs/expiryRules/<名前>.ts`)

### upstream のタスクを外す・時刻を変える（fork）

upstream のタスクのフォルダに `task.override.ts` を置く。upstream は `task.override.ts` を作らない（fork 所有。`_components/` と同じ扱い）ので、
merge で衝突しない。上書きしたいタスクの分だけ置けばよい。

```ts
// src/app/api/cron/messaging-retention/task.override.ts
import type { CronTaskOverride } from "@/lib/cron";

export const cronOverride: CronTaskOverride = {
  schedule: "0 20 * * *", // task.ts の schedule の代わりに使う（UTC）
  // disabled: true,      // 定期実行しない
};
```

- `schedule`: vercel.json と `pnpm task --due` はこちらの時刻を使う
- `disabled: true`: vercel.json に載らず、`pnpm task --due` でも動かない。`pnpm task <name>` の手動実行はできる。
  機能を閉じたいだけなら要らない（閉じた機能のタスクは自動で外れる）。機能以外の理由で外すときに使う
- 置いた・変えたら `pnpm generate cron -- --plan <hobby|pro>` で再生成する（忘れると Vercel のビルドで止まる）
- upstream がそのタスクを消すと `task.override.ts` だけが残り、`pnpm check cron` / `pnpm test scripts/structure/cron/cronWiring.test.mjs` が失敗する → `task.override.ts` も消す
- メンテナンス中も走らせる宣言（`maintenance`）は `task.override.ts` に書けない（上書きは配備・CLI の時にだけ読まれ、route は `task.ts` だけを読む）。upstream のタスクを期間中も走らせたいときは、そのタスクを `disabled: true` で外し、同じ公開のサービスを呼ぶ自分のタスクのフォルダを足して `maintenance: "pass"`（厳しい段でも要るなら `"always"`）を書く
- 名前は `task.ts` の一部の上書き = 他の上書きと同じ `<対象>.override.ts` の形（`scripts/structure/extensions/README.md`「override」）。旧名の `override.ts` が残っていると `pnpm check cron` / `pnpm generate cron` / `pnpm task` が改名を案内して止まる（`git mv <dir>/override.ts <dir>/task.override.ts`、中身はそのまま）
- 個人情報を含むデータの期限の削除は増設点 expiryRules の項目(`pii: true`)で、タスクの上書きでは外せない。項目の上書き `enabled: false` も生成と検査が止める(札 pii_prune_kept)
- `pnpm task --list` に上書きの状態（`(task.override.ts)` / `[off: task.override.ts]`）と、機能が閉じたタスクの `[closed: <規則>]` が出る

### セットアップ定義

- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/cron.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Internals

- 入口の合図(D252): createCronRoute はタスクを `runWithEntryKicks`(`@/lib/drizzle`)で包み、タスクの中で積んだ合図(tx の道の送信・送り箱の行)をタスクの後に出す。`pnpm task` の走らせ手も同じ(`scripts/runner/task/run.ts` の `runInFreeze`)

### 仕組み

```
src/app/api/cron/<name>/
  task.ts   … cronTask = { name, description, schedule, enabled?, maintenance?, run }（run はドメインの関数を動的 import で呼ぶだけ）
  route.ts  … export const GET = createCronTaskRoute(cronTask)（@/wiring/cronRoute から）

pnpm generate cron ── フォルダを走査 ──▶ vercel.json の crons（タスクごとに 1 エントリ）
Vercel Cron ── 時刻どおりに各 /api/cron/<name> を直接呼ぶ
```

- **処理本体はドメインに置く**: task.ts は「どの関数をいつ呼ぶか」の配線だけ（札 task_wiring_only）
- **schedule**: 5 フィールドの cron 式（UTC）を自由に書く（毎分 `* * * * *`、固定時刻 `55 14 * * *` = JST 23:55 など）。
  vercel.json にはそのまま入る。upstream の日次タスクは 18:00 UTC（03:00 JST）から 5 分ずつずらしてある
- **fork による上書き**: upstream のタスクの時刻を変える・外すときは、同じフォルダに fork が `task.override.ts` を置く（下記「upstream のタスクを外す・時刻を変える」）。
  upstream の task.ts は編集しない（merge で衝突する）
- **期限つきのものを片付けるタスク**: `--plan hobby` では 1 日 1 回になる（説明の言い方は札 cleanup_wording。例: `storage-sweep`。ファイルのアップロード権はアプリの期限後も cloud 側でしばらく生きうる。src/domains/core/storageObject/README.md「掃除」）

- **毎分など短い間隔のタスク**: 実行中（最大 maxDuration）に次の回が始まりうる（二重処理を避ける作りは札 no_double_work）。1 分より短い間隔は Vercel Cron では書けない（realtimeRoom 等の領域）

- **機能の門（自動）**: タスクの住所は名前から組んだ `/api/cron/<name>`。task.ts（と fork の task.override.ts）が閉じられる機能のフォルダ
  （規則の `domains`）を値で import すると（静的・動的、型だけは数えない、直に読む物だけ）、`pnpm generate extensions` がその規則に住所を
  `cronPaths` として導いて `pathPatterns` に足す（規則に手書きしない。手書きは生成器が止める）。複数の機能のフォルダを読む
  task はその全部の規則が住所を持つ = 全部が開いているときだけ動く。機能のフォルダを読まない（lib だけの）task は常に開く。規則が閉じていると、route は本体を呼ばずに
  `{ ok: true, skipped: true, reason: "closed" }` を返し（proxy が先に 404 にする。route の判定は proxy を通らない呼び出しの安全網）、
  `pnpm task` は `--due` でも名前指定でも飛ばし、`pnpm generate cron` は vercel.json に載せない（機能を閉じた・開いたら再生成する）。
  判定はどれも門番の `gate.path`（route = `src/wiring/cronRoute.ts`、CLI と生成 = `scripts/structure/cron/discover.ts` の `closedBy`）。
  fork のタスクも同じ（import から導く）。止めたくない task は fork の `required/`・常時の例外・`task.override.ts`
- **enabled**: 機能以外の追加の実行条件（例: 失効を有効にした通貨があるか）。同期関数（札 enabled_config_only）。
  false のときルートは本体を呼ばず `{ ok: true, skipped: true, reason: "disabled" }` を返す。vercel.json には載る（値を変えても再生成は要らない）。
  期限の削除は enabled に載せない(増設点 expiryRules の項目)。門は項目を差したドメインから付く: 閉じられる機能の項目（deviceFingerprint・fingerprintChallenge など）はその機能を閉じると `gate.plugs` が外し（その機能の表は作られない）、常に開くドメインの項目（auditLog・userLoginEvent など）は止まらない
- **メンテナンス**: 認証・門・enabled の後、設定のメンテナンスの期間（今の段 `settingService.getActiveMaintenanceLevel()`、API と同じ判定。点 `cronMaintenance`（0〜1 個、`./extensionPoints.ts`）の項目で、上流は `domains/core/setting` の `plugs/cronMaintenance/maintenance.ts`。生成物 `src/wiring/cron.ts` を `src/wiring/cronRoute.ts` が結ぶ。空なら飛ばさない）なら、route は本体を呼ばず
  `{ ok: true, skipped: true, reason: "maintenance" }` を返す。`pnpm task --due` も同じ項目に聞いて同じに飛ばす（期間は走らせる候補が出た時に 1 回だけ読む）。名前指定の `pnpm task <name>` は運用者の意図なので飛ばさない。
  走るのは、通常の段なら `maintenance: "pass"` / `"always"` のタスク、厳しい段なら `"always"` のタスクだけ（`skipsForMaintenance`）。段は閉・無効のタスクでは読まず、ほかは 1 回だけ読む。厳しい段で走る（`"always"` の）タスクは `runWithWriteFreeze({ strict: true })` と `allowFrozenWrites("always-route")`（`@/lib/drizzle`）の中で走る。走り出した後に DB の層が書き込みを断った（`WriteFrozenError`）時は失敗の 500 にせず、`stoppedMidRun: true` のログ行と同じ `{ ok: true, skipped: true, reason: "maintenance" }` を返す。失敗の記録の口（`onServerError`）も同じ範囲の中で呼ぶ。切り替わりは設定の読みのメモ（`readMemoMs`、既定 10 秒）だけ遅れる（`src/domains/core/setting/README.md`「メンテナンスで止まる物と確かめ方」）。
  期間中に飛んだ回は取り戻さない（次の時刻の回が走る）
- **最初の文は connection()**: route の作り手（`createCronRoute`）は認証・門・enabled より前に `await connection()`（next/server）を待つ。
  cacheComponents の build は request を読む前に返す 200（closed / disabled）を静的な応答に焼き付けるため（cacheComponents off では何も変えない）。route.ts の側には書かない
- **入口が包む文脈**: route は本体を監査の system の文脈(`runAsSystem`)と共有の読みのキャッシュタグの範囲(`runWithCacheTags`、`src/lib/cacheTags`)で包む。タスクの書き込みが積んだキャッシュタグは本体の後にまとめて消える。`pnpm task` で走らせた時は Next の外なので消せず、記録の 1 行(寿命で切れる)
- **配線漏れの防止**: `vercel.json` は人が書かない。タスクの増減で生成結果とずれると、Vercel 上のビルド
  （`pnpm build` の冒頭の段階 `pnpm check --phase=build` が cron の検査を `--vercel-build` で回す）と `pnpm live` 系(`pnpm live`・`pnpm live:room`・`pnpm live:all`)が止まる。漏れたまま本番が動き続けることはない

### 期限の削除の 1 本(expiry-prune)

- 結び: `src/wiring/expiryPrune.ts` が一覧を門番で絞り、本物の表と一緒に `runExpiryRules` に渡す。印(`@/domains/cronCheckpoint`)は task.ts が渡す
- 1 本: 外の取引で `pg_try_advisory_xact_lock`(取れなければ待たずに `skipped: "locked"`)。外の取引は行の鍵を持たない
- 順: 項目ごとの印 `expiry-prune:<差した側>/<名前>`(最後に消し切った時、単調)の古い順。予算で切れた項目は印が古いまま = 次の回の先頭(前回の続き)
- 1 束(直の DELETE): `WITH d AS (DELETE FROM <表> WHERE <key> IN (SELECT <key> … WHERE <規則> [AND (<where>)] ORDER BY <列> LIMIT n FOR UPDATE SKIP LOCKED) RETURNING 1) SELECT count(*)`。`runBudgetedBatches` + 締切(240 秒)の内で消し切るまで
- 1 束(remove の項目): `SELECT <key>::text … WHERE (<規則> [AND (<where>)]) [AND <key> > <続き>] ORDER BY <key> LIMIT n`(FOR UPDATE なし)→ `remove`。続き = その束の最後の鍵(この回の中だけ)。失敗の鍵・投げた束の鍵は結果に記録して先へ。選び切れば印を進め(失敗があっても)、締切で切れれば進めない
- 投げた項目: 印を進めずに次の項目へ進む(印を進める書き込みの失敗も同じ)。最後の項目か締切の後に `ExpiryRunFailedError` を投げ、route は 500、`pnpm task` は exit 1 になる。remove の項目の消せなかった鍵だけなら成功のまま
  - 文の 1 行に、失敗した項目(誤り・投げる前に消した数)、ほかの項目の消した数(消せなかった鍵は数だけ)、回れなかった項目を載せる。失敗の記録に残るのは誤りの name・message・stack だけのため
  - 誤りの文に行の値を出さない: DB の誤りは SQLSTATE と制約・表・列の名前だけ、ほかは文の 1 行目を 200 字まで。元の誤りは `cause` に付けない
  - 実行全体の失敗(鍵・印の読み取り・使えない字面)はその場で投げる。途中で書き込みの凍結に入ったら(`WriteFrozenError`)後ろを回さず、投げた項目が無ければそのまま投げる(route は skipped: maintenance)
  - 限界: 毎回予算を使い切ってから投げる項目は印が古いまま先頭に来て、後ろの項目を待たせ続ける(回れなかった項目として毎回の失敗に名前が出る)。1 つの文が `maxDuration`(300 秒)を超えると関数ごと止められ、記録は何も残らない
- 項目 0(enabled: false だけも)はすぐ `skipped: "no-items"`。表・列の名前は小文字・数字・_ だけを通し(`sql.identifier` で括る)、使えない項目があれば消す前に止める

### 運用上の注意

- 失敗時は API ルートが 500 `{ ok: false, error }` を返す。記録は束の口 `onServerError`（省略可）があればその 1 行（上流の wiring はサーバーの失敗の記録へ結ぶ: `{ level: "error", scope: "cron", path: "/api/cron/<name>", method, routeType: "route", requestId, name: <タスク名>, ok: false, durationMs, error: { name, message, stack } }`、`src/lib/serverErrorReport/README.md`）、無ければ stderr に JSON ログ（`scope: "cron"`、`task`・`error` は message）。成功時も stdout に JSON ログ（`durationMs` + 結果）。CLI は `scope: "task-cli"` で同形式、失敗時は exit 1
- Vercel Cron は失敗を自動リトライしないため、失敗の監視はログ側で行う

## Verification

- `pnpm test src/lib/cron/entryKick.test.mts`(タスクの中で積んだ合図をタスクの後に出す)
- `pnpm test src/lib/cron/expiry.test.mts`(期限の削除: 規則ごとの SQL・where・束の数・印の順と続き・締切・鍵・項目 0・字面の止め。remove の項目: 鍵の SELECT の字面・束ごとの呼び出しと条件・失敗の記録と先送り・次の回の選び直し・既定の束 50・remove の字面の止め。投げた項目: 次へ進む・印・名指しの失敗・締切・誤りの文に値を出さない・凍結)。上書きの止め(overrideRefuse)は `pnpm test scripts/structure/extensions/extensions.test.mjs`

### `pnpm test scripts/structure/cron/cronWiring.test.mjs` が検査すること

- cron のフォルダに `task.ts` と `route.ts` があり、`route.ts` が `./task` の `cronTask` を `@/wiring/cronRoute` の `createCronTaskRoute` で読む
- `task.ts` の `name` = フォルダ名・ケバブケース、`schedule` が正しい cron 式、`description` あり、`enabled` が boolean を返す
- `task.override.ts`（あれば）が `schedule` / `disabled` だけを持ち、`schedule` が正しい cron 式で、同じフォルダに `task.ts` がある
- README と `task.ts` / `task.override.ts` が `@/lib/cron` から import する名前を、`src/lib/cron/index.ts` がすべて export している
- `vercel.json` と `vercel.plan` があり(無ければ失敗)、`vercel.json` が task.ts（+ task.override.ts、閉じた機能のタスクを除く）からの、repo.json の `vercel.plan` の生成結果と一致し、`schedules` と同じ `/api/cron/` のパスを持たない
- 検査の純関数: 宣言と違うプランの crons は失敗（`checkVercelCrons`、プランは必須）、二重登録（`findCronScheduleOverlaps`）
- 機能の門: 閉じた住所のタスクは `closedBy` が付いて生成と検査から外れる、route の作り手は閉なら認証の後・本体の前に skipped
- task.ts が門番（`@/featureGate`）を読まない（機能の入切は住所で自動。Tier1 は失敗、fork は一覧を出すだけ）

メンテナンスの飛ばし（期間中は skipped、通常の段は `"pass"` が走る、厳しい段は `"always"` だけ凍結の許しの中で走る、`WriteFrozenError` は skipped、口が無ければ今の通り、閉・無効では期間を読まない）は `pnpm test src/lib/cron/createCronRoute.test.mts` が見る。

閉じられる機能のフォルダを import する task.ts の住所が規則の `pathPatterns` に載っているかは、`FEATURE_GATE_CHECK=all pnpm test src/featureGate scripts/structure/proxies` の常時実行の入口の検査が見る（`src/featureGate/README.md`）。

- 漏れは `pnpm test scripts/structure/cron/cronWiring.test.mjs` と Vercel 上のビルドが検出する
