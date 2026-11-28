// src/lib/drizzle/writeGuard.ts — db の入口の書き込みの印と見張り(D163・D165〜D169)。入口 index.ts が db に付ける。
// - 組み立て型の書き込み(insert・update・delete、取引の中も): drizzle の公式の cache の口の onMutate だけで、書いた表の名前を lib/cacheTags に渡す
//   (読みはキャッシュしない: strategy explicit・get は無し・put は何もしない、$withCache は使わない)
// - execute(sql): 書き込みは executeWrite(相手, SQL, { registration, ids? }) が流して印を積む。書かない execute は今どおり直に(D166)
// - 見張り: db と取引の tx の execute を包む。executeWrite を通らない書き込みを、答えの印(postgres-js の command)と、開発の時だけ
//   pg_stat_xact_user_tables の前後(行の変わった表)で名指しで止める。ほかの段階は記録 1 行だけ(D169)。trigger の仕組みは持たない(D168)

import { entityKind, getTableName, is, sql, Table, type SQLWrapper } from "drizzle-orm";
import { Cache, type MutationOption } from "drizzle-orm/cache/core";
import { PgDialect } from "drizzle-orm/pg-core";

import { isDevelopment } from "@/lib/appEnv";
import { cacheRulesNow, markCacheTags, markTablesWritten } from "@/lib/cacheTags/server";

/** 組み立て型の書き込みの表を lib/cacheTags に渡す drizzle の cache(読みはキャッシュしない) */
export class WriteMarkCache extends Cache {
  static override readonly [entityKind]: string = "NextStarterWriteMarkCache";

  override strategy(): "explicit" {
    return "explicit";
  }

  override async get(): Promise<undefined> {
    return undefined;
  }

  override async put(): Promise<void> {}

  override async onMutate({ tables }: MutationOption): Promise<void> {
    const list: ReadonlyArray<Table | string> = tables === undefined ? [] : Array.isArray(tables) ? tables : [tables];
    markTablesWritten(list.map((table) => (is(table, Table) ? getTableName(table) : String(table))));
  }
}

/** 答えの印(postgres-js の command)のうち、行の数に依らず書き込みとみなす物 */
const ALWAYS_WRITE = new Set(["TRUNCATE", "CALL", "DO"]);
/** 行を書いた時だけ書き込みとみなす物(0 行は止めない、D167) */
const ROW_WRITE = new Set(["INSERT", "UPDATE", "DELETE", "MERGE"]);

type Answer = { command: string; count: number };

/** execute の答え → 文ごとの印(複数の文は postgres-js が答えの配列を返す) */
function answersOf(result: unknown): Answer[] {
  const isAnswer = (value: unknown): value is Answer => !!value && typeof (value as Answer).command === "string";
  if (isAnswer(result)) return [result];
  if (Array.isArray(result) && result.length > 0 && result.every(isAnswer)) return result;
  return [];
}

/** 答えが書き込みか(複数の文・TRUNCATE・CALL・DO・行を書いた INSERT・UPDATE・DELETE・MERGE) */
export function isWriteAnswer(result: unknown): boolean {
  const answers = answersOf(result);
  if (answers.length > 1) return true;
  return answers.some((answer) => ALWAYS_WRITE.has(answer.command) || (ROW_WRITE.has(answer.command) && Number(answer.count) > 0));
}

/** 印の食い違い(開発で executeWrite を通らない書き込み・名乗らない登録の表を書いた書き込み) */
export class UnmarkedWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnmarkedWriteError";
  }
}

type Execute = (query: SQLWrapper | string) => PromiseLike<unknown>;
type Executor = { execute: Execute; transaction: <T>(fn: (scope: Executor) => Promise<T>) => Promise<T> };

/** 包む前の相手(executeWrite が見張りの包みの内側の execute を流す) */
const RAW = Symbol("next-starter.drizzle.raw");

const dialect = new PgDialect();
const STATEMENT_HEAD = 160;
/** 名指しの文の頭(開発の投げる文だけ。記録の行には載せない) */
function statementHead(query: SQLWrapper | string): string {
  const text = typeof query === "string" ? query : dialect.sqlToQuery(query.getSQL()).sql;
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > STATEMENT_HEAD ? `${flat.slice(0, STATEMENT_HEAD)}…` : flat;
}
const commandsOf = (result: unknown) => answersOf(result).map((answer) => answer.command);

const rawExecute = (target: Executor, query: SQLWrapper | string) => Reflect.get(target, "execute", target).call(target, query) as Promise<unknown>;

/** この取引(か savepoint)の中で行の変わった数(表の名前 → 挿入・更新・削除の和) */
async function rowChanges(scope: Executor): Promise<Map<string, number>> {
  const rows = (await rawExecute(
    scope,
    sql`select relname, (n_tup_ins + n_tup_upd + n_tup_del)::int as n from pg_stat_xact_user_tables where schemaname = any(current_schemas(false))`,
  )) as Array<{ relname: string; n: number }>;
  return new Map(rows.map((row) => [row.relname, Number(row.n)]));
}

/** 名乗った登録の表と、そこから外部キーの連鎖(ON DELETE / UPDATE の CASCADE・SET NULL・SET DEFAULT)で変わりうる表(この取引の中で読む) */
async function cascadeClosure(scope: Executor, tables: readonly string[]): Promise<Set<string>> {
  const edges = (await rawExecute(
    scope,
    sql`select p.relname as parent, c.relname as child from pg_constraint k
      join pg_class c on c.oid = k.conrelid join pg_class p on p.oid = k.confrelid
      where k.contype = 'f' and (k.confdeltype in ('c', 'n', 'd') or k.confupdtype in ('c', 'n', 'd'))`,
  )) as Array<{ parent: string; child: string }>;
  const closure = new Set(tables);
  for (let grew = true; grew; ) {
    grew = false;
    for (const edge of edges) {
      if (closure.has(edge.parent) && !closure.has(edge.child)) {
        closure.add(edge.child);
        grew = true;
      }
    }
  }
  return closure;
}

/**
 * executeWrite の行の変わった表のうち、名乗っていない物(表 → 登録が渡っていない process では比べない = 空)。
 * 名乗った登録の表から外部キーの連鎖で変わる子の表は名乗った物とみなす(子を読む宣言の readsFrom が親の書き込みで消える形)
 */
async function unnamedTables(scope: Executor, changed: readonly string[], written: ReadonlySet<string>): Promise<string[]> {
  const rules = cacheRulesNow();
  if (!rules || changed.length === 0) return [];
  const named = Object.entries(rules.tables).filter(([, registration]) => written.has(registration)).map(([table]) => table);
  const allowed = await cascadeClosure(scope, named);
  return changed.filter((table) => !allowed.has(table));
}

/** 取引の制御の文(囲めない・行を書かない): savepoint・release・rollback・begin・commit など */
const TRANSACTION_CONTROL = /^(savepoint|release|rollback|begin|start|commit|end|abort)\b/i;

/**
 * 見張りの execute。written = executeWrite の名乗った登録(null = 素の execute)
 * - 開発: 外に取引が無ければ取引、あれば savepoint で囲み(db.transaction / tx.transaction)、前後の行の変わった表を比べる。
 *   素の execute の書き込みの答え・行の変わった表、executeWrite の名乗らない登録(表 → 登録に無い表も、外部キーの連鎖の子は除く)の表を
 *   名指しで投げる(囲みが戻す)。取引の制御の文(savepoint など)は囲まずに流す
 * - ほかの段階: 素の execute の書き込みの答えを記録の 1 行(console.warn の JSON)だけ。止めない・広い印も積まない(D169)
 */
async function watchedExecute(target: Executor, query: SQLWrapper | string, written: ReadonlySet<string> | null): Promise<unknown> {
  if (!isDevelopment()) {
    const result = await rawExecute(target, query);
    if (written === null && isWriteAnswer(result)) {
      console.warn(JSON.stringify({ event: "raw write not marked", lib: "drizzle", commands: commandsOf(result), fix: "executeWrite" }));
    }
    return result;
  }
  // 取引の制御の文は囲まない(呼び手の savepoint を外側の savepoint の中に作ると、囲みの release が呼び手の分も消す)
  if (TRANSACTION_CONTROL.test(statementHead(query))) return rawExecute(target, query);
  return Reflect.get(target, "transaction", target).call(target, async (scope: Executor) => {
    const before = await rowChanges(scope);
    const result = await rawExecute(scope, query);
    if (written === null && isWriteAnswer(result)) {
      throw new UnmarkedWriteError(
        `書き込みの execute が executeWrite を通っていない(答え ${commandsOf(result).join(", ")}): ${statementHead(query)}` +
          ` — 書いた表の登録を executeWrite(相手, SQL, { registration }) で名乗る(@/lib/drizzle)`,
      );
    }
    const after = await rowChanges(scope);
    const changed = [...after].filter(([table, n]) => n !== (before.get(table) ?? 0)).map(([table]) => table);
    const unnamed = written === null ? changed : await unnamedTables(scope, changed, written);
    if (unnamed.length > 0) {
      throw new UnmarkedWriteError(
        written === null
          ? `execute が表 ${unnamed.join(", ")} の行を変えたのに executeWrite を通っていない(WITH の中の書き込み・書き込む関数も): ${statementHead(query)}`
          : `executeWrite が名乗っていない表 ${unnamed.join(", ")} の行を変えた(名乗り: ${[...written].join(", ")}、外部キーの連鎖の子の表は名乗った物とみなす): ${statementHead(query)}`,
      );
    }
    return result;
  });
}

/**
 * db(か取引の tx)を見張りの包みで包む。execute は見張りを通り、transaction のコールバックに渡る tx(入れ子の savepoint も)も包む。
 * drizzle の型は変えない(同じ形の Proxy)
 */
export function guardWrites<D extends object>(target: D): D {
  return new Proxy(target, {
    get(inner, prop, receiver) {
      if (prop === RAW) return inner;
      if (prop === "execute") return (query: SQLWrapper | string) => watchedExecute(inner as unknown as Executor, query, null);
      if (prop === "transaction") {
        const original = Reflect.get(inner, prop, inner) as (fn: (tx: object) => Promise<unknown>, config?: unknown) => Promise<unknown>;
        return (fn: (tx: object) => Promise<unknown>, config?: unknown) => original.call(inner, (tx) => fn(guardWrites(tx)), config);
      }
      return Reflect.get(inner, prop, receiver);
    },
  });
}

/** executeWrite の名乗り: 書いた表の登録(1 つなら書いた行の ids も。ids 無し = 登録の全部の行) */
export type WriteMark = { registration: string; ids?: readonly (string | number)[] } | { registration: readonly [string, ...string[]]; ids?: never };

/**
 * 書き込みの execute を流して、名乗った登録の印を積む(markCacheTags(登録, ids?))。相手 = db か取引の tx。
 * 開発では見張りが、行の変わった表が名乗った登録の表だけかを比べる
 */
export async function runExecuteWrite(target: object, query: SQLWrapper | string, mark: WriteMark): Promise<unknown> {
  const registrations: readonly string[] = typeof mark.registration === "string" ? [mark.registration] : mark.registration;
  if (registrations.length === 0 || registrations.some((name) => name.length === 0)) throw new Error("executeWrite: registration が空");
  const inner = ((target as Record<symbol, unknown>)[RAW] ?? target) as Executor;
  const result = await watchedExecute(inner, query, new Set(registrations));
  for (const registration of registrations) markCacheTags(registration, typeof mark.registration === "string" ? mark.ids : undefined);
  return result;
}
