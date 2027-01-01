# src/lib/task — ドメインのタスク・移行の型

## Overview

`pnpm task <ドメイン>:<名前>` で走らせるドメインのタスク(繰り返しの運用コマンド・機能を有効にするたびの導入コマンド)と移行(notice が名指す 1 回きり)の定義の型。

- 入口: `@/lib/task`(`src/lib/task/index.ts`)・バックアップの段 `@/lib/task/node`(`node.ts` が 1 行スイッチ `backup.ts` = 差替点 `taskBackup` を出す)・点の約束の型 `@/lib/task/points`
- 依存: なし(features・棚・`@/wiring` を読まない。バックアップの既定は node の child_process で `pg_dump` を呼ぶ)
- 使う側: タスクの定義 `src/domains/<ドメイン>/scripts/{tasks,migrations}/<名前>.ts` と、ランナー `scripts/runner/task/`(走査・読み込み・下準備・実行の流れ・記録)
- 定期タスクの型は `src/lib/cron`(`CronTaskDefinition`)。定期タスクは `src/app/api/cron/<name>/task.ts` で平らな名前のまま
- 置き場・名前・止める鍵・記録の決まり: `.claude/rules/core/scripts.md` の tasks / migrations / records

## Usage

### タスク・移行を足す

持ち主のドメインの中に 1 ファイル置く(一覧ファイルは無い。上流も fork も同じ。fork 固有の物は fork 自身のドメインに置き、core のドメインには足さない)。

- 繰り返しの運用・導入: `src/domains/<ドメイン>/scripts/tasks/<名前>.ts`(core は `src/domains/core/<ドメイン>/scripts/tasks/`)
- 1 回きりの移行(notice が案内する物): `src/domains/<ドメイン>/scripts/migrations/<名前>.ts`。`notice: "<案内する notice の id>"` が必須
- 名前 = `<ドメイン>:<名前>`(ドメイン = フォルダ名、`<名前>` = kebab-case のファイル名)。`task.name` もこの形

```ts
import type { OneShotTask } from "@/lib/task";

export const task: OneShotTask = {
  name: "wallet:lots-init", // <ドメイン>:<ファイル名>
  run: async () => {
    const { doIt } = await import("@/domains/core/wallet/services/server/doIt"); // 依存は動的 import
    return { done: await doIt() };
  },
};
```

- `pnpm task <名前> --help` はそのファイルの先頭のコメントを出すだけで、走らせない(env も読まない)。先頭のコメントに何をする物か・引数・使い方を書く
- 引数は `process.argv.slice(3)`(`pnpm task <名前> -- <引数>`、`--` は除く)
- タスクの間で共有する部品は同じフォルダの `lib.<名前>.ts`(タスクに数えない)。テスト `*.test.ts` も隣に置く
- 定期実行はされない(`vercel.json` に載らない)。機能の門に掛からない(閉じたドメインのタスクも走る。定期タスクは閉じていれば飛ばす: `src/lib/cron/README.md`)
- 実行は指定の名前のファイルだけを読み込む。`pnpm task --list` はファイル名だけを見る
- 使い方の誤り・対象の検証で書き込み前に止める時は `throw new TaskNotStartedError(...)`(記録は failed、止める鍵を取らない)

### git に入れない移行(.local.ts)

下流に流さない緊急のデータ修正(運用のミス・トラブル)は、持ち主のドメインの `src/domains/<ドメイン>/scripts/migrations/<名前>.local.ts` に置く(`.gitignore` に上流が 1 行。コミットしない)。名前は同じ `<ドメイン>:<名前>`、`notice:` は持たない。型検査・lint(`tools-no-db-write` は移行として扱う = 直接の SQL・db を許す)・記録はふつうの移行と同じに効く。

- 事前のレビューの代わり: 同じ中身(ファイルの sha256)の dry-run が成功してから本実行できる(`pnpm task <名前> -- --dry-run` → `pnpm task <名前>`)。中身を変えたら dry-run からやり直し
- 止める鍵 `migration:local:<名前>:<sha256>`: 同じ中身は二度と本実行しない
- 実行した中身の全文を dry-run も本実行も `task_runs.source` に残す
- 本実行の後、ランナーが作業の記録の下書き `docs/journal/<日付>--<fork_id>--local-migration-<ドメイン>-<名前>.md` を書く(コミットしない)。人が「なぜ・確かめたこと」を書き足してコミットする
- dry-run を自分で扱うのはファイルの役目(`process.argv` の `--dry-run` を見て書き込まない)。`dryRun: true` を宣言する(無ければランナーが読み込みで止める)
- コミット・ステージされていれば段階 ship(`pnpm check local-migrations`、/sluice)が止める。終わったら人が消す

### バックアップの段(差替点 taskBackup)

書く前にバックアップを取るタスク(上流は移行 `messaging:overrides-to-simple`)は `taskBackup`(`@/lib/task/node`)を呼ぶ。

```ts
import { taskBackup } from "@/lib/task/node";

const input = { label: "shop:fill-codes", tables: ["shop_items", "shop_codes"], args };
await taskBackup.check(input); // 何も書く前: 行き先・道具が無ければ TaskNotStartedError
const backup = await taskBackup.run(input); // { method, location, ... } をタスクの結果に残す
```

- 上流の既定 `backup.default.ts` = `pg_dump --format=custom` で名指しの表を `--backup-to=<パス>` へ。行き先が無い・置き場のフォルダが無い・同じファイルが在る(上書きしない)・`pg_dump` が動かない = `check` が止める。接続は `DATABASE_URL` を `PG*` の環境変数に分けて渡す(パスワードを引数に出さない)。`pg_dump` の版はサーバーの版以上が要る。戻すのは `pg_restore`
- 名指しの表だけを写す: 表の行から cascade で消える他の表の行は入らない。DB 全体が要る時は運用者が別に取るか、差し替えで丸ごとの写しにする
- 替え方(型 1): 隣に `backup.replace.ts`(同じ `export const taskBackup: TaskBackup`)を置き、1 行スイッチ `backup.ts` を `./backup.replace` に向ける。例: Neon のブランチの写し(引数・行き先はその実装が決める)

## API

- `type OneShotTask = { name, notice?, stopKeys?, run }`(`run` は重い依存を中で動的 import する)
- `class TaskNotStartedError` — 書き込み前に止まった印(記録は failed、止める鍵を取らない)
- `taskIncomplete(result)`(返り値の型 `TaskIncompleteResult`)/ `isTaskIncomplete` — 予算で止まった印(記録は incomplete、終了コード 2)
- `class TaskRerunnableError(message, result)` — 書いた後だが打ち直してよい失敗(記録は failed で `result` も残る)
- `type TaskBackup = { check(input), run(input) }`(`TaskBackupInput = { label, tables, args }`・`TaskBackupResult = { method, location, … }`)— バックアップの段の約束。実装 `taskBackup` は `@/lib/task/node`

## Internals

### 止まる置き方

`pnpm task` は次を全部並べて止める: ファイル名が kebab-case でない / 旧い fork の名前の印つきの名前 / 同じ名前が 2 つ / 古い置き場 `scripts/tasks/` に残ったファイル(移し方を出す)。定期タスクと同じ名前のタスクも止める。`task.name` が `<ドメイン>:<ファイル名>` と違う時は、そのファイルを読み込んだ時に止める。

### notice が案内するタスク

出荷前の notice(`.notices/<id>.md` で、まだ commit していない物)に書いた `pnpm task <名前>` は、その木に実在するタスク・移行・定期タスクでなければ `pnpm check notices` が止める(`scripts/workflow/notices/notices.test.mjs`)。commit 済みの notice の本文は見ない(その notice の版の木で読む)。

### 実行の記録(task_runs)

名指しの 1 回(`pnpm task <ドメイン>:<名前>`・人が名前を打った定期タスク)は毎回 core の taskRun ドメインの表 `task_runs` に 1 行残す(`src/domains/core/taskRun/README.md`)。`pnpm task --due`(毎分の自動の回し)は記録しない。

- 記録 = 名前・種類・引数・開始と終了・結果・git の版と未コミットの印・実行者・段階・接続先(host と DB 名)・dry-run か・ファイルの中身のハッシュ
- 走る前に `running` の行を書く。書けなければ走らせない(表が無い = `pnpm db:push` の案内)。DB が未設定なら止める
- 走らせるのは `runAsSystem({ requestId: <行の id> })` の中(タスクは自分で runAsSystem を呼ばない。監査の行と記録が突き合わさる)
- 止める鍵: 移行は常に `migration:<notice の id>:<名前>`。タスクは `stopKeys(args)` を宣言した物だけ(例 `wallet:lots-init` と `wallet:lots-init-from-history` は通貨ごとに同じ `wallet-lots:<通貨>`)。同じ鍵の成功・結果不明・実行中の行があれば拒否して、その行を出す
- 結果不明: 止める鍵のある実行が走り出してから落ちた = `unknown`(自動では二度と走らない)。`TaskNotStartedError` は `failed`(打ち直せる)。確かめたら `pnpm task --resolve <runId> succeeded|failed`
- 予算で止まった: 大きな写しなどを `runBudgetedBatches`(`@/lib/cron`)で束ごとに進め、締切で止まった時は `return taskIncomplete({ ...途中の数 })`。記録は `incomplete`(鍵を取らない = 移行でも同じ命令をもう一度打てる)、終了コード 2(続きがある)。打ち直して続きから進むタスク(写した行を写し先で見分けられる冪等な物)だけが使う
- 打ち直してよい失敗: 冪等なタスクが自分で確かめて失敗とした時(例: 写しの後の照合が合わない)は `throw new TaskRerunnableError(message, result)`。記録は `failed`(鍵を取らない)で `result` も残る。冪等でないタスクは使わない(落ちれば結果不明にする)
- dry-run(引数 `--dry-run`)は記録に印を付け、鍵を取らず、鍵に止められない
- 試し走りの宣言: `--dry-run` を自分で読んで書かない作業だけが `dryRun: true` を持つ。持たない作業(定期タスクも)に `--dry-run` を付けると、ランナーが DB に触る前に止める(exit 2、記録も書かない。ランナーは本体を呼ぶので、宣言の無い作業は本当に書いてしまう)| git に入れない移行は必ず持つ(本実行は dry-run の後)
- 立ち上げの例外: `task_runs` を作る最初の `pnpm db:push` と DB の無い初期化は記録なし(`pnpm task` を通らない)

### 書き込みの凍結(メンテナンスの段、D61 (2))

`pnpm task` はどの本体(ドメインのタスク・移行・名指しの定期タスク・`--due` の定期タスク)も書き込みの凍結の範囲 `runWithWriteFreeze({ strict })`(`@/lib/drizzle`)で走らせる。段はランナー(`scripts/runner/task/run.ts` の `runInFreeze`)が 1 回読んで渡す(点 cronMaintenance の項目、上流は setting。この lib は段を読まない)。
- 入口の合図(D252): 同じ所で本体を `runWithEntryKicks`(`@/lib/drizzle`)で包み、本体の中で積んだ合図(tx の道の送信・送り箱の行)を本体の後にその場で出す(要求の外なので `after()` を使わない)

- 通常の段・期間の外: 今どおり書ける
- 厳しい段: 本体の db の書き込みは SQL を送る前に `WriteFrozenError`(`write_frozen`)で止まる。通るのは定期タスクの `maintenance: "always"`(「いつも通す」経路、cron の口と同じ `allowFrozenWrites("always-route")`)と、段を手で下ろす命令 `setting:maintenance-unlock`(本体が自分で `allowFrozenWrites("manual-unlock")` を開く)と、厳しい段の中で流す持ち込み `auth:firebase-password-import`(`--apply` の時の、資格を書く取引の所だけ `allowFrozenWrites("firebase-password-import")` を開く)だけ。ほかのタスクは許しを開かない
- 実行の記録(`task_runs`)は範囲の外で書く(厳しい段でも記録は残る)
- `--due` は今までどおり、厳しい段では `"always"` でない定期タスクを飛ばす

## Related

- 実行の記録の表: `src/domains/core/taskRun/README.md`
- 定期タスク: `src/lib/cron/README.md`
- ランナー: `scripts/runner/task/`
