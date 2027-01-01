# drizzle

## Overview

- PostgreSQL(Neon)のクライアント `db`・トランザクションの道具(`runWithTransaction`・`TransactionClient`)・未設定の判定(`isDatabaseConfigured`・`DatabaseNotConfiguredError`)・書き込みの印(`executeWrite` と入口の見張り)
- 閉じた lib(入口 `@/lib/drizzle`。`package.json` の `libs` = `appEnv`・`cacheTags`・`defineConfig`・`errors`)。server 専用(`server-only`)
- 書き込みの印: 組み立て型の書き込み(`db.insert`・`update`・`delete`、取引の中も)は db が書いた表の登録の印を自動で積む。`execute` の書き込みは `executeWrite` で書いた表の登録を名乗る。書かない `execute`(読み・行の鍵・savepoint・set・DDL)は今どおり `db.execute` / `tx.execute`
- 書き込みの凍結(D61): メンテの厳しい段の範囲では、db の書き込みを SQL を送る前に断る(`WriteFrozenError`)。段と許す書き手は外から渡る(lib は domain も config も読まない)。失ってよい書き込みは `runLossyWrite` で飛ばす
- 決まり(入口・プールの値・process.env を読まない・prepare の固定)は札 `.claude/rules/items/lib/drizzle.md`。未設定のときの約束は CLAUDE.md BACKENDS unconfigured

## API

入口 `@/lib/drizzle` が出す物:

- `db`: drizzle の DB(postgres-js)。`DATABASE_URL` が空なら、どのプロパティに触れても `DatabaseNotConfiguredError` を投げる代わりの物(import だけなら投げない)
- `isDatabaseConfigured()`: `DATABASE_URL` が trim して空でないか。判定は「未設定」だけで、設定済みで繋がらないときは例外のまま
- `DatabaseNotConfiguredError`: 未設定で DB に触れたときの誤り(接続を待たずにすぐ失敗する)。共通の親 `BackendNotConfiguredError`(`@/lib/errors`)を継ぐ(`port` `"database"`、`missing` `["DATABASE_URL"]`、`side` `"server"`)
- `runWithTransaction(tx, handler)`: `tx` があればそのまま使い、無ければ新しいトランザクションを始めて `handler` を呼ぶ
- `TransactionClient`: `db.transaction()` のコールバックの引数の型
- 確定の後の待ち行列(1 つ、`afterCommit.ts`、D250): 一番外の確定の後に走らせる処理(crud の片付け・場面の afterCommit の段・userLifecycle の afterCommit)の置き場
  - `withAfterCommit(tx, handler)`: `tx` なし = 一番外: 範囲(AsyncLocalStorage)を開いて取引を開き、確定の後に積んだ物を範囲の外で順に走らせる(失敗は記録して続ける)。投げれば捨てる / `tx` あり = 範囲に加わる / 範囲の外の `tx` は投げる
  - `queueAfterCommit({ label, run })`: 今の範囲に積む(範囲の外は投げる)・`afterCommitScopeActive()`: 範囲の中か
  - `runInSavepoint(tx, fn)`: savepoint(`tx.transaction` の入れ子)の中で `fn`。中で積んだ物は成功で外の範囲へ、投げれば捨てる
  - `runInAfterCommitScope(open)`: 取引を自分で開く呼び手向けの範囲だけ(ふつうは `withAfterCommit`)
- 入口の合図(1 つ、`entryKick.ts`、D252): 入口の本体の後に出す、何度出しても・行が戻っていても壊れない合図(tx の道の送信の 1 束・送り箱の行)の置き場。確定の後の待ち行列とは別(あちらは戻れば捨てる)
  - `runWithEntryKicks(body)`: 入口(routeFactory の createApiRoute・createDeviceRoute、lib/cron の createCronRoute、task の走らせ手)が本体を包む。本体の後(投げても)に積んだ合図を順に出す。失敗は記録して続け、投げない
  - `queueEntryKick({ label, run })`: 今の入口に積む。入口の外は積まずに `false`(掃き出し・cron が届ける)
- `executeWrite(相手, SQL, mark)`: 書き込みの SQL(INSERT・UPDATE・DELETE・MERGE・TRUNCATE、WITH の中の書き込み、書き込む関数の CALL・DO)を相手(`db` か取引の `tx`)で流し、名乗った登録の印を積む(`markCacheTags(登録, ids?)`、`@/lib/cacheTags`)。戻り値は `db.execute` と同じ行の列
  - `mark` = `{ registration: "<登録>", ids?: [...] }`(ids 無し = 登録の全部の行)か、複数の登録を書く文は `{ registration: ["<登録>", ...] }`
  - 登録は SQL の表の名前の登録(宣言の表の `tables`)。外部キーの連鎖の子は名乗らなくてよい(`cascades` の子は印も自動)
- `UnmarkedWriteError`: 開発の見張りが投げる誤り(下の Internals)
- `isWriteAnswer(result)`: `execute` の答えが書き込みか(行のある INSERT・UPDATE・DELETE・MERGE、TRUNCATE・CALL・DO、複数の文)
- `WriteMark`: `executeWrite` の `mark` の型
- `DrizzleOverride`: 上書きのファイルの型
- `runWithWriteFreeze({ strict }, fn)`: 段を渡して `fn` を流す(node の AsyncLocalStorage)。`strict: true` の間、`fn` の中の書き込みは断る。入口(routeFactory・cron の口・`pnpm task`)が段を 1 回読んで包む。包まない入口(起動時・ほかの scripts)は凍結しない
- `allowFrozenWrites(writer, fn)`: 凍結中も書いてよい書き手の範囲で `fn` を流す(記録 `{"event":"frozen write allowed","lib":"drizzle","writer"}` は凍結の範囲と書き手ごとに 1 行)。`writer` = `"always-route"`(「いつも通す」経路)・`"manual-unlock"`(厳しい段を人が下ろす命令)・`"firebase-password-import"`(`pnpm task auth:firebase-password-import -- --apply` の資格を書く取引)の 3 つだけ(`FrozenWriteAllowance`)
  - 取引の外側で包む: 凍結中に開いた取引は読み取り専用のままで、取引の中で包んでも書けない
- `isWriteFrozen()`: いま凍結中か(厳しい段の範囲の中で、許す書き手の範囲の外)
- `isFreezeStrict()`: いま厳しい段の範囲の中か(許す書き手の範囲の中でも true)。読むだけ。「いつも通す」webhook が厳しい段では受け取りの記録だけして処理を後に回す時に見る(providerEvent)
- `runLossyWrite(label, fn)`: 失ってよい書き込み(既読・端末の最終の利用・閲覧の記録・回数制限の記録)。凍結中は `fn` を呼ばずに `undefined` を返して記録 1 行 `{"event":"lossy write skipped","lib":"drizzle","label"}`、ほかは `fn` の答え。飛ばした時の意味は呼び手が決める
- `WriteFrozenError`: 凍結中に断った誤り(`code` `"write_frozen"`、`operation` = `insert`・`update`・`delete`・`refreshMaterializedView`・`executeWrite`・`execute`、`FrozenWriteOperation`)。routeFactory が 503 に写す
- 接続は 1 プロセスに 1 つ(`globalThis` に持ち、開発の HMR で作り直さない)

## Extension

接続プールの値は上書きのファイル `src/config/lib/drizzle.config.ts`(`@lib-config/drizzle`)で変える。届け方: [../README.md](../README.md)「設定の届け方」。

- `max` → postgres-js の `max`(プールの最大接続数)。既定 `3`
- `idleTimeout` → `idle_timeout`(秒)。書かない = postgres-js の既定
- `connectTimeout` → `connect_timeout`(秒)。書かない = postgres-js の既定
- 0・負・小数は読み込み時に `ConfigValidationError`
- 上流の上書きは空(`export default {} satisfies DrizzleOverride;`)= `{ prepare: false, max: 3 }`

```ts
// src/config/lib/drizzle.config.ts(fork の例)
import type { DrizzleOverride } from "@/lib/drizzle";

export default { max: 50, idleTimeout: 20, connectTimeout: 10 } satisfies DrizzleOverride;
```

- 外部サービスのセットアップ定義(lib setup の増設点 `setupServices`): `plugs/setupServices/neon.ts`。字面だけ、一覧は生成物 `src/wiring/setup.ts`

## Internals

- 組み立て型の書き込みの印: db は drizzle の公式の cache の口に `onMutate` だけの cache を持つ(strategy explicit・get は無し・put は何もしない = 読みはキャッシュしない、`$withCache` は使わない)。insert・update・delete が書いた表の名前を lib/cacheTags の `markTablesWritten` に渡し、表 → 登録で登録と登録の全部の行を積む。createCrudService の書き込みの間はその登録の分を止める(crud は行の id で積む)
- 入口の見張り: `db` と、`transaction` のコールバックに渡る `tx`(入れ子の savepoint も)の `execute` を包む(drizzle の型は変えない)
  - 開発(`isDevelopment()`、db の群の試しも): `execute` を取引(外に取引があれば savepoint)で囲み、前後の `pg_stat_xact_user_tables` の挿入・更新・削除の数を比べる。`executeWrite` を通らない書き込みの答え・行の変わった表、`executeWrite` が名乗らない登録の表(表 → 登録に無い表も)を名指しで `UnmarkedWriteError`(囲みが戻す)。名乗った登録の `cascades` の子の表は名乗った物とみなす。0 行の書き込みは止めない
  - 取引の制御の文(savepoint・release・rollback・begin・commit・end・abort)は囲まずに流す(呼び手の SAVEPOINT を囲みの中に作ると、囲みの release が呼び手の分も消す)
  - ほかの段階: 素の `execute` の書き込みの答えを記録 1 行 `{"event":"raw write not marked","lib":"drizzle","commands":[...],"fix":"executeWrite"}` だけ(止めない、広い印も積まない)
  - trigger が別の表に書く作りは扱わない: 開発の見張りはその表を名指しで止める
- 開発の見張りは書く execute も読む execute も取引で囲み、統計を 2 回読むので少し遅い(本番は囲まない)
- 凍結の断る所(`writeFreeze.ts` の範囲を `writeGuard.ts` の包みが読む):
  - 組み立て型の `insert`・`update`・`delete`・`refreshMaterializedView`(db・取引の tx・入れ子、`db.with(...)` の答えも)は呼び出しで投げる。drizzle は cache の `onMutate` を文の送り出しと並べて呼ぶ(`Promise.all`)ので、`onMutate` では送る前に止められない
  - `executeWrite` は流す前に投げる
  - 素の `execute`(書くかを lib が知らない文): 取引の外では読み取り専用の取引(`set transaction read only`)で流す。凍結中に取引の外で開く取引も読み取り専用(中の savepoint も継ぐ)。書けば PostgreSQL が断り(SQLSTATE 25006)、`WriteFrozenError` に写す
  - 凍結の前に開いた読み書きの取引の中の素の `execute` だけは送る前に断れない: 答えが書き込みなら `WriteFrozenError`(呼び手の取引ごと戻る)
  - 凍結していない時(範囲の外・`strict: false`・許す書き手の中)は今どおり: 余分な取引も問い合わせも無い

## Verification

- `pnpm test src/lib/drizzle`(`config.test.ts`: 偽のドライバでオプションの届き方と検査。`writeGuard.test.mts`: 偽の postgres-js の client で cache の口の積み・crud の間の止め・答えの印・開発でない段階の記録)
- `writeFreeze.test.mts`: 偽の client で凍結(範囲の外は今どおり・組み立て型と executeWrite は送る前に断る・素の execute と取引の読み取り専用・25006 の写し・許す書き手・失ってよい書き込み)
- `entryKick.test.mts`: 入口の外は積まない・本体の後に順に出す・本体が投げても出す・合図の失敗は記録して続ける
- `pnpm test --db src/lib/drizzle/afterCommit.db.test.mts`: 確定の後に走る・戻れば捨てる・savepoint の失敗で捨てる・範囲の外で投げる(表は書かない)
- `pnpm test --db src/lib/drizzle/writeGuard.db.test.mts`: 開発の DB に試しの表を作り、見張りの判定(executeWrite・素の書き込み・WITH・TRUNCATE・複数の文・名乗りの取り違え・外部キーの連鎖・取引の中の savepoint)
