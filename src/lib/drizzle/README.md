# drizzle

## Overview

- PostgreSQL(Neon)のクライアント `db`・トランザクションの道具(`runWithTransaction`・`TransactionClient`)・未設定の判定(`isDatabaseConfigured`・`DatabaseNotConfiguredError`)・書き込みの印(`executeWrite` と入口の見張り)
- 閉じた lib(入口 `@/lib/drizzle`。`package.json` の `libs` = `appEnv`・`cacheTags`・`defineConfig`・`errors`)。server 専用(`server-only`)
- 書き込みの印: 組み立て型の書き込み(`db.insert`・`update`・`delete`、取引の中も)は db が書いた表の登録の印を自動で積む。`execute` の書き込みは `executeWrite` で書いた表の登録を名乗る。書かない `execute`(読み・行の鍵・savepoint・set・DDL)は今どおり `db.execute` / `tx.execute`
- 決まり(入口・プールの値・process.env を読まない・prepare の固定)は札 `.claude/rules/items/lib/drizzle.md`。未設定のときの約束は CLAUDE.md BACKENDS unconfigured

## API

入口 `@/lib/drizzle` が出す物:

- `db`: drizzle の DB(postgres-js)。`DATABASE_URL` が空なら、どのプロパティに触れても `DatabaseNotConfiguredError` を投げる代わりの物(import だけなら投げない)
- `isDatabaseConfigured()`: `DATABASE_URL` が trim して空でないか。判定は「未設定」だけで、設定済みで繋がらないときは例外のまま
- `DatabaseNotConfiguredError`: 未設定で DB に触れたときの誤り(接続を待たずにすぐ失敗する)。共通の親 `BackendNotConfiguredError`(`@/lib/errors`)を継ぐ(`port` `"database"`、`missing` `["DATABASE_URL"]`、`side` `"server"`)
- `runWithTransaction(tx, handler)`: `tx` があればそのまま使い、無ければ新しいトランザクションを始めて `handler` を呼ぶ
- `TransactionClient`: `db.transaction()` のコールバックの引数の型
- `executeWrite(相手, SQL, mark)`: 書き込みの SQL(INSERT・UPDATE・DELETE・MERGE・TRUNCATE、WITH の中の書き込み、書き込む関数の CALL・DO)を相手(`db` か取引の `tx`)で流し、名乗った登録の印を積む(`markCacheTags(登録, ids?)`、`@/lib/cacheTags`)。戻り値は `db.execute` と同じ行の列
  - `mark` = `{ registration: "<登録>", ids?: [...] }`(ids 無し = 登録の全部の行)か、複数の登録を書く文は `{ registration: ["<登録>", ...] }`
  - 登録は SQL の表の名前の登録(宣言の表の `tables`)。外部キーの連鎖の子は名乗らなくてよい(`cascades` の子は印も自動)
- `UnmarkedWriteError`: 開発の見張りが投げる誤り(下の Internals)
- `isWriteAnswer(result)`: `execute` の答えが書き込みか(行のある INSERT・UPDATE・DELETE・MERGE、TRUNCATE・CALL・DO、複数の文)
- `WriteMark`: `executeWrite` の `mark` の型
- `DrizzleOverride`: 上書きのファイルの型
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

## Internals

- 組み立て型の書き込みの印: db は drizzle の公式の cache の口に `onMutate` だけの cache を持つ(strategy explicit・get は無し・put は何もしない = 読みはキャッシュしない、`$withCache` は使わない)。insert・update・delete が書いた表の名前を lib/cacheTags の `markTablesWritten` に渡し、表 → 登録で登録と登録の全部の行を積む。createCrudService の書き込みの間はその登録の分を止める(crud は行の id で積む)
- 入口の見張り: `db` と、`transaction` のコールバックに渡る `tx`(入れ子の savepoint も)の `execute` を包む(drizzle の型は変えない)
  - 開発(`isDevelopment()`、db の群の試しも): `execute` を取引(外に取引があれば savepoint)で囲み、前後の `pg_stat_xact_user_tables` の挿入・更新・削除の数を比べる。`executeWrite` を通らない書き込みの答え・行の変わった表、`executeWrite` が名乗らない登録の表(表 → 登録に無い表も)を名指しで `UnmarkedWriteError`(囲みが戻す)。名乗った登録の `cascades` の子の表は名乗った物とみなす。0 行の書き込みは止めない
  - 取引の制御の文(savepoint・release・rollback・begin・commit・end・abort)は囲まずに流す(呼び手の SAVEPOINT を囲みの中に作ると、囲みの release が呼び手の分も消す)
  - ほかの段階: 素の `execute` の書き込みの答えを記録 1 行 `{"event":"raw write not marked","lib":"drizzle","commands":[...],"fix":"executeWrite"}` だけ(止めない、広い印も積まない)
  - trigger が別の表に書く作りは扱わない: 開発の見張りはその表を名指しで止める
- 開発の見張りは書く execute も読む execute も取引で囲み、統計を 2 回読むので少し遅い(本番は囲まない)

## Verification

- `pnpm test src/lib/drizzle`(`config.test.ts`: 偽のドライバでオプションの届き方と検査。`writeGuard.test.mts`: 偽の postgres-js の client で cache の口の積み・crud の間の止め・答えの印・開発でない段階の記録)
- `pnpm test --db src/lib/drizzle/writeGuard.db.test.mts`: 開発の DB に試しの表を作り、見張りの判定(executeWrite・素の書き込み・WITH・TRUNCATE・複数の文・名乗りの取り違え・外部キーの連鎖・取引の中の savepoint)
