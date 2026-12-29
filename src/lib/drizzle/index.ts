// src/lib/drizzle/index.ts

import "server-only";

import type { SQLWrapper } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { BackendNotConfiguredError } from "@/lib/errors";

import { drizzleConfig } from "./config";
import { createQueryClient } from "./pool";
import { guardWrites, runExecuteWrite, WriteMarkCache, type WriteMark } from "./writeGuard";
import { afterCommitScopeActive, runInAfterCommitScope } from "./afterCommit";

export type { DrizzleOverride } from "./config";
export { isWriteAnswer, UnmarkedWriteError, type WriteMark } from "./writeGuard";
export {
  allowFrozenWrites,
  isFreezeStrict,
  isWriteFrozen,
  runLossyWrite,
  runWithWriteFreeze,
  WriteFrozenError,
  type FrozenWriteAllowance,
  type FrozenWriteOperation,
} from "./writeFreeze";

// schema は渡さない(db.query は使わず db.select。lib は登録表を import しない、接続が全表の定義を読まない)
type Database = PostgresJsDatabase;

const globalForDb = globalThis as unknown as {
  queryClient: ReturnType<typeof postgres> | undefined;
};

/**
 * DATABASE_URL が設定済み（trim 後に非空）かどうか。
 *
 * `pnpm ops setup env` 直後の .env.development は `DATABASE_URL=''` のまま（= 未設定）。
 * この状態でも dev サーバーが起動しトップページが表示できることを手順書で約束しているため、
 * DB を必須としない読み取り経路（settingService.getGlobalSetting 等）はこの判定で
 * 「DB 未構成モード」に分岐する。
 *
 * NOTE: 判定は「未設定」のみ。設定済みで接続できない場合は従来どおり例外になる
 * （本番の DB 障害を黙って既定値で覆い隠さないため）。
 */
export const isDatabaseConfigured = (): boolean =>
  (process.env.DATABASE_URL ?? "").trim().length > 0;

/**
 * DATABASE_URL 未設定の状態で DB にアクセスした時に投げられるエラー。
 * postgres クライアントに空文字を渡すと localhost:5432 への接続を試みて
 * CONNECT_TIMEOUT まで（約 30 秒）待たされるため、代わりに即座にこのエラーで失敗させる。
 */
export class DatabaseNotConfiguredError extends BackendNotConfiguredError {
  constructor() {
    super(
      "DATABASE_URL が未設定です。.env.development に Neon 等の接続文字列を設定し、" +
        "pnpm db:push でスキーマを適用してください。",
      { port: "database", missing: ["DATABASE_URL"], side: "server" },
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

/**
 * 未設定時の `db` 代替。どのプロパティに触れても DatabaseNotConfiguredError を投げる。
 * import 時点では評価されない（lazy）ので、db を import するだけのモジュールは読み込める。
 */
function createUnconfiguredDb(): Database {
  return new Proxy({} as Database, {
    get(_target, prop) {
      // `await db` / ログ出力などで暗黙に参照される可能性のあるキーだけは素通しする
      if (prop === "then" || typeof prop === "symbol") return undefined;
      throw new DatabaseNotConfiguredError();
    },
  });
}

function createConfiguredDb(): Database {
  const queryClient =
    globalForDb.queryClient ?? createQueryClient(process.env.DATABASE_URL!, drizzleConfig, postgres);

  // 段階に関わらず globalThis に持つ(開発サーバーの HMR でモジュールが読み直されても接続を作り直さない。
  // 本番でも同じプロセスで 1 つを使い回すだけで害がないので、段階の判断を置かない)
  globalForDb.queryClient = queryClient;

  // 組み立て型の書き込みの表を lib/cacheTags に渡す cache(onMutate だけ、読みはキャッシュしない)と、execute の見張りの包み(D163・D167)
  return guardWrites(drizzle(queryClient, { cache: new WriteMarkCache() }));
}

export const db: Database = isDatabaseConfigured() ? createConfiguredDb() : createUnconfiguredDb();

// ============================================================================
// トランザクション(入口を 1 つにするため transaction.ts から移した。db を読むので同じファイルに置く = 循環しない)
// ============================================================================

/**
 * トランザクションクライアントの型
 * db.transaction() のコールバック引数の型を抽出
 */
export type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * トランザクション実行ユーティリティ
 * tx が渡されればそのまま使用し、なければ新規トランザクションを開始
 */
export async function runWithTransaction<T>(
  tx: TransactionClient | undefined,
  handler: (tx: TransactionClient) => Promise<T>,
): Promise<T> {
  if (tx) {
    return handler(tx);
  }
  return db.transaction(async (innerTx) => handler(innerTx));
}

// ============================================================================
// 確定の後の待ち行列(./afterCommit.ts)
// ============================================================================

export { afterCommitScopeActive, queueAfterCommit, runInAfterCommitScope, runInSavepoint, type AfterCommitTask } from "./afterCommit";
// 入口の合図(./entryKick.ts、D252)
export { queueEntryKick, runWithEntryKicks, type EntryKick } from "./entryKick";

/**
 * 確定の後の待ち行列つきの取引。tx なし = 一番外: 範囲を開いて取引を開き、確定の後に積んだ処理を順に走らせる(戻れば捨てる)。
 * tx あり = 外の withAfterCommit の範囲に加わる(積んだ物は一番外の確定を待つ)。範囲の外の tx は投げる(積んだ物を黙って失わない)
 */
export async function withAfterCommit<T>(
  tx: TransactionClient | undefined,
  handler: (tx: TransactionClient) => Promise<T>,
): Promise<T> {
  if (tx) {
    if (!afterCommitScopeActive()) {
      throw new Error("withAfterCommit: tx を渡されたが、その一番外の取引は withAfterCommit で開かれていない(確定の後の処理が失われる)");
    }
    return handler(tx);
  }
  return runInAfterCommitScope(() => db.transaction((innerTx) => handler(innerTx)));
}

// ============================================================================
// 書き込みの execute(D163・D165: 書いた表の登録を名乗って流す。書かない execute は今どおり db.execute / tx.execute を直に、D166)
// ============================================================================

/**
 * 書き込みの SQL(INSERT・UPDATE・DELETE・MERGE・TRUNCATE、WITH の中の書き込み、書き込む関数の呼び出し)を相手(db か取引の tx)で流し、
 * 名乗った登録の印を積む(lib/cacheTags の markCacheTags(登録, ids?): ids があればその行、無ければ登録の全部の行)。
 * 開発では見張りが、行の変わった表が名乗った登録の表だけかを比べて違えば投げる。複数の登録を書く文は registration に配列で(ids は無し)
 */
export async function executeWrite<TRow extends Record<string, unknown> = Record<string, unknown>>(
  target: Database | TransactionClient,
  query: SQLWrapper | string,
  mark: WriteMark,
): Promise<postgres.RowList<TRow[]>> {
  return (await runExecuteWrite(target, query, mark)) as postgres.RowList<TRow[]>;
}
