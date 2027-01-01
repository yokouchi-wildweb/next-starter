// src/lib/cron/expiry.ts
// 期限で行を消す 1 本の定期処理(D25・D26)。項目 = 増設点 expiryRules の 1 つの削除の規則(<ドメイン>/plugs/expiryRules/<名前>.ts の export const rule)。
// - 1 本: 外の取引で pg_try_advisory_xact_lock(取れなければ待たずに locked)。外の取引は行の鍵を持たない
// - 順: 項目ごとの印(cronCheckpoint の名前 expiry-prune:<差した側>/<名前> = 最後に消し切った時)の古い順。予算で切れた項目は印が古いまま = 次の回の先頭
// - 1 束: WITH d AS (DELETE … WHERE key IN (SELECT key … WHERE <規則> [AND (<where>)] ORDER BY <列> LIMIT n FOR UPDATE SKIP LOCKED) RETURNING 1)
//   SELECT count(*)、runBudgetedBatches + 締切の内で消し切るまで
// - 消し方は 2 種類: 既定 = 上の直の DELETE / 項目が remove(keys, ctx) を渡す = 持ち主のドメインの公開の削除の手順で消す
//   remove の項目: 行の鍵を持たずに SELECT key … WHERE <規則> AND key > <この回の続き> ORDER BY key LIMIT n(既定 50)で選び、束ごとに remove を呼ぶ。
//   remove は 1 行ずつ冪等(もう無い行は消せたと数える)、自分の TX で ctx.condition を確かめ直してから消す。失敗した鍵は結果に記録して鍵の順で先へ進み、
//   次の回にもう一度選ばれる(後ろの行・項目を詰まらせない)
// - 投げた項目は記録して次の項目へ進む(印は進めない)。最後の項目か締切の後に ExpiryRunFailedError を投げ、実行を失敗で終える
//   (記録に残るのは誤りの name・message・stack だけなので、失敗した項目・ほかの項目の消した数・回れなかった項目を message の 1 行に載せる)
// - 表・列の名前は項目の字面(識別子の形だけを通し、sql.identifier で括る)
// 依存(表の読み書き・印)は渡す: lib はドメインを読まない。本物の表は ./expiryStore.ts(入口 ./server)、本物の束は src/wiring/expiryPrune.ts

import { sql, type SQL } from "drizzle-orm";

import { WriteFrozenError } from "@/lib/drizzle";

import { runBudgetedBatches } from "./runBudgetedBatches";

/** 消す規則: expiresAt = 列の時刻が今より前 / age = 列の時刻から days 日 / rowDays = 列の時刻 + 行の日数の列 */
export type ExpiryRuleKind =
  | { kind: "expiresAt"; column: string }
  | { kind: "age"; column: string; days: number | (() => number) }
  | { kind: "rowDays"; column: string; daysColumn: string };

/** remove に渡す文脈 */
export type ExpiryRemoveContext = {
  /** この回の「今」(条件の時刻) */
  now: Date;
  /** この回の締切 */
  deadline: Date;
  /** 選んだ条件(expiryCondition、where 込み)。持ち主は自分の TX で鍵ごとにこれを確かめ直してから消す */
  condition: SQL;
};

/** remove の結果: removed = 消した(もう無かった行を含む)行の数、failed = 消せなかった鍵と理由 */
export type ExpiryRemoveResult = { removed: number; failed: { key: string; error: string }[] };

/** 項目が渡す消し方(持ち主のドメインの公開の削除の手順を呼ぶ。lib はドメインを読まない) */
export type ExpiryRemove = (keys: string[], ctx: ExpiryRemoveContext) => Promise<ExpiryRemoveResult>;

/** 増設点 expiryRules の項目(fork の上書き <名前>.override.ts で変えられるのは enabled・batchSize だけ) */
export type ExpiryRule = {
  /** 表の名前(字面) */
  table: string;
  /** 行を指す列(主キー、字面) */
  key: string;
  rule: ExpiryRuleKind;
  /** 消す行を絞るだけの条件(drizzle の sql``) */
  where?: SQL;
  /** 1 束の行の数(直の DELETE は既定 1000・1〜10000、remove は既定 50・1〜1000) */
  batchSize?: number;
  /** 消し方(省略 = 直の DELETE)。別のドメインの表を消す項目は、その持ち主の公開の削除の手順を呼ぶ remove を渡す(札 expiry_rules) */
  remove?: ExpiryRemove;
  /** 個人情報の削除: true なら上書きで enabled: false にできない(生成と検査が止める、pii_prune_kept) */
  pii?: boolean;
  /** 既定 true。上流の項目は書かない(fork の上書きの鍵) */
  enabled?: boolean;
};

/** 生成された一覧の 1 項目(門番で絞った後) */
export type ExpiryRuleItem = { domain: string | null; name: string; plug: ExpiryRule };

export type ExpiryStore = {
  /** 1 本に絞る。取れなければ fn を呼ばずに { locked: false } */
  withTryLock<T>(key: string, fn: () => Promise<T>): Promise<{ locked: true; value: T } | { locked: false }>;
  /** 1 束を消し、消した行の数 */
  deleteBatch(rule: ExpiryRule, batchSize: number, now: Date): Promise<number>;
  /** remove の項目の 1 束の鍵を選ぶ(行の鍵は持たない。afterKey より後ろを鍵の順に) */
  selectKeys(rule: ExpiryRule, batchSize: number, now: Date, afterKey: string | null): Promise<string[]>;
};

export type ExpiryCheckpoint = {
  /** 名前の印(無ければ fallback) */
  get(name: string, fallback: Date): Promise<Date>;
  /** 印を進める(単調) */
  advance(name: string, ts: Date): Promise<unknown>;
};

export type ExpiryItemResult = {
  name: string;
  /** 消した行の数(remove の項目は removed の合計) */
  deleted: number;
  exhausted: boolean;
  /** remove の項目: 消せなかった鍵の数と先頭 EXPIRY_FAILED_LIST_MAX 件(次の回にもう一度選ばれる)。直の DELETE の項目には無い */
  failed?: { count: number; keys: { key: string; error: string }[] };
  /** 項目が投げた誤り(行の値を含まない文、expiryErrorText)。投げた項目にだけある。deleted = 投げる前に消した数、印は進めていない */
  error?: string;
};

export type ExpiryRunResult = {
  /** no-items = 項目 0(すぐ返す)/ locked = 他の実行が鍵を持つ */
  skipped?: "no-items" | "locked";
  items: ExpiryItemResult[];
  /** 締切で残した項目がある(次の回の先頭) */
  truncated: boolean;
};

/** 投げた項目がある実行の失敗。message の 1 行に全部を載せ、同じ中身を型のある値でも持つ。元の誤りは付けない(SQL の引数・行の値を記録や送り先へ渡さない) */
export class ExpiryRunFailedError extends Error {
  readonly result: ExpiryRunResult;
  /** 締切・書き込みの凍結で回れなかった項目の名前 */
  readonly notReached: string[];

  constructor(result: ExpiryRunResult, notReached: string[]) {
    super(failureMessage(result, notReached));
    this.name = "ExpiryRunFailedError";
    this.result = result;
    this.notReached = notReached;
  }
}

function failureMessage(result: ExpiryRunResult, notReached: string[]): string {
  const broken = result.items.filter((item) => item.error !== undefined);
  const others = result.items.filter((item) => item.error === undefined);
  const parts = [`expiry: ${broken.length} 項目が失敗: ${broken.map((item) => `${item.name}(${item.error}、消した数 ${item.deleted})`).join(", ")}`];
  if (others.length > 0) {
    parts.push(
      `ほかの項目の消した数: ${others
        .map((item) => `${item.name}=${item.deleted}${item.failed?.count ? `(消せなかった鍵 ${item.failed.count})` : ""}${item.exhausted ? "" : "(途中)"}`)
        .join(", ")}`,
    );
  }
  if (notReached.length > 0) parts.push(`回れなかった項目: ${notReached.join(", ")}`);
  return parts.join(" / ");
}

export const EXPIRY_LOCK_KEY = "cron:expiry-prune";
export const EXPIRY_CHECKPOINT_PREFIX = "expiry-prune:";
export const EXPIRY_DEFAULT_BATCH = 1000;
export const EXPIRY_REMOVE_DEFAULT_BATCH = 50;
export const EXPIRY_REMOVE_MAX_BATCH = 1000;
/** 結果に載せる失敗の鍵の数の上限(数は全部を数える) */
export const EXPIRY_FAILED_LIST_MAX = 20;
const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

/** 項目の名前(印の名前): <差した側>/<名前> */
export const expiryItemName = (item: ExpiryRuleItem) => `${item.domain ?? "lib"}/${item.name}`;

/** 項目の字面の確かめ。問題の文の一覧(空 = 使える) */
export function expiryRuleProblems(rule: ExpiryRule): string[] {
  const problems: string[] = [];
  const ids: Array<[string, string]> = [["table", rule.table], ["key", rule.key], ["rule.column", rule.rule.column]];
  if (rule.rule.kind === "rowDays") ids.push(["rule.daysColumn", rule.rule.daysColumn]);
  for (const [field, value] of ids) if (!IDENTIFIER.test(value)) problems.push(`${field} "${value}" は小文字・数字・_ の名前`);
  if (rule.remove !== undefined && typeof rule.remove !== "function") problems.push("remove は関数 (keys, ctx) => { removed, failed }");
  const batch = expiryBatchSize(rule);
  const max = rule.remove ? EXPIRY_REMOVE_MAX_BATCH : 10_000;
  if (!Number.isInteger(batch) || batch < 1 || batch > max) problems.push(`batchSize ${batch} は 1〜${max} の整数${rule.remove ? "(remove の項目)" : ""}`);
  if (rule.rule.kind === "age" && typeof rule.rule.days === "number" && !(rule.rule.days > 0)) problems.push(`days ${rule.rule.days} は正の数`);
  return problems;
}

/** 項目の 1 束の数(既定は消し方で違う) */
export function expiryBatchSize(rule: ExpiryRule): number {
  return rule.batchSize ?? (rule.remove ? EXPIRY_REMOVE_DEFAULT_BATCH : EXPIRY_DEFAULT_BATCH);
}

/** 規則の条件(純関数、テストで字面を見る) */
export function expiryCondition(rule: ExpiryRule, now: Date): SQL {
  const at = sql`${now.toISOString()}::timestamptz`;
  const column = sql.identifier(rule.rule.column);
  const base =
    rule.rule.kind === "expiresAt"
      ? sql`${column} < ${at}`
      : rule.rule.kind === "age"
        ? sql`${column} < ${at} - make_interval(days => ${ageDays(rule.rule.days)})`
        : sql`${column} + (${sql.identifier(rule.rule.daysColumn)} * INTERVAL '1 day') < ${at}`;
  return rule.where ? sql`${base} AND (${rule.where})` : base;
}

function ageDays(days: number | (() => number)): number {
  const value = typeof days === "function" ? days() : days;
  if (!(value > 0)) throw new Error(`expiry: days ${value} は正の数`);
  return Math.floor(value);
}

/** 1 束の DELETE(純関数) */
export function expiryDeleteQuery(rule: ExpiryRule, batchSize: number, now: Date): SQL {
  const table = sql.identifier(rule.table);
  const key = sql.identifier(rule.key);
  return sql`WITH d AS (DELETE FROM ${table} WHERE ${key} IN (SELECT ${key} FROM ${table} WHERE ${expiryCondition(rule, now)} ORDER BY ${sql.identifier(rule.rule.column)} LIMIT ${batchSize} FOR UPDATE SKIP LOCKED) RETURNING 1) SELECT count(*)::int AS n FROM d`;
}

/** remove の項目の 1 束の鍵の SELECT(純関数): 行の鍵を持たず(FOR UPDATE なし)、鍵の順に afterKey の後ろから */
export function expirySelectKeysQuery(rule: ExpiryRule, batchSize: number, now: Date, afterKey: string | null): SQL {
  const table = sql.identifier(rule.table);
  const key = sql.identifier(rule.key);
  const after = afterKey === null ? sql`` : sql` AND ${key} > ${afterKey}`;
  return sql`SELECT ${key}::text AS k FROM ${table} WHERE (${expiryCondition(rule, now)})${after} ORDER BY ${key} LIMIT ${batchSize}`;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const ERROR_TEXT_MAX = 200;
/** SQLSTATE(5 文字、数字を必ず含む)。EPIPE のような Node の番号と分ける */
const SQLSTATE = /^(?=.*\d)[0-9A-Z]{5}$/;

/**
 * 項目が投げた誤りの、記録に載せる文。行の値を出さない:
 * - DB の誤り(cause の鎖に SQLSTATE がある): 番号と制約・表・列の名前だけ(PostgreSQL の文・DrizzleQueryError の SQL と引数は値を含みうる)
 * - ほか: 鎖の一番奥の誤りの name・code・文の 1 行目(ERROR_TEXT_MAX 字まで)。SQL と引数を持つ包みしか無ければ name だけ
 */
function expiryErrorText(error: unknown): string {
  let innermost: unknown = error;
  for (let current: unknown = error, depth = 0; current && depth < 5; current = (current as { cause?: unknown }).cause, depth++) {
    innermost = current;
    const db = current as { code?: unknown; constraint?: unknown; table?: unknown; column?: unknown };
    if (typeof db.code !== "string" || !SQLSTATE.test(db.code)) continue;
    const names = (["constraint", "table", "column"] as const).flatMap((key) => (typeof db[key] === "string" && db[key] ? [`${key} ${db[key]}`] : []));
    return [`DB ${db.code}`, ...names].join(" ");
  }
  if (!(innermost instanceof Error)) return `投げた値は Error でない(${typeof innermost})`;
  const code = (innermost as { code?: unknown }).code;
  const head = typeof code === "string" ? `${innermost.name} ${code}` : innermost.name;
  return "params" in innermost ? head : `${head}: ${innermost.message.split("\n", 1)[0].slice(0, ERROR_TEXT_MAX)}`;
}

/** 1 項目を予算の内で消し、数を result に足していく(投げても、それまでに消した数が result に残る)。exhausted = 選び切った(印を進めてよい) */
async function runItem(item: ExpiryRuleItem, result: ExpiryItemResult, store: ExpiryStore, deadline: Date, now: () => Date): Promise<void> {
  const batchSize = expiryBatchSize(item.plug);
  const remove = item.plug.remove;
  if (!remove) {
    const batches = await runBudgetedBatches<number, null>({
      deadline,
      fetchNext: async () => {
        const n = await store.deleteBatch(item.plug, batchSize, now());
        if (n === 0) return null;
        return { items: [n], cursor: null, done: n < batchSize };
      },
      processChunk: async ([n]) => {
        result.deleted += n;
      },
    });
    result.exhausted = batches.exhausted;
    return;
  }

  const failed: NonNullable<ExpiryItemResult["failed"]> = { count: 0, keys: [] };
  result.failed = failed;
  const recordFailures = (keys: { key: string; error: string }[]) => {
    failed.count += keys.length;
    for (const entry of keys) if (failed.keys.length < EXPIRY_FAILED_LIST_MAX) failed.keys.push(entry);
  };
  const batches = await runBudgetedBatches<string, string>({
    deadline,
    fetchNext: async (cursor) => {
      const keys = await store.selectKeys(item.plug, batchSize, now(), cursor ?? null);
      if (keys.length === 0) return null;
      return { items: keys, cursor: keys[keys.length - 1], done: keys.length < batchSize };
    },
    processChunk: async (keys) => {
      const at = now();
      try {
        const removal = await remove(keys, { now: at, deadline, condition: expiryCondition(item.plug, at) });
        result.deleted += removal.removed;
        recordFailures(removal.failed);
      } catch (error) {
        // 束ごと失敗: 全部の鍵を記録して先へ(次の回にもう一度選ばれる)
        recordFailures(keys.map((key) => ({ key, error: errorText(error) })));
      }
    },
  });
  result.exhausted = batches.exhausted;
}

/**
 * 1 回の実行。items = 門番で絞った一覧(src/wiring/expiryPrune.ts が渡す)
 * @throws Error 項目の字面が使えない(消す前に止める)・鍵や印の読み取りの失敗(実行全体の失敗)
 * @throws ExpiryRunFailedError 投げた項目がある(ほかの項目を回し終えた後・締切の後)
 * @throws WriteFrozenError 途中で書き込みの凍結に入った(それまでに投げた項目が無い時。あれば ExpiryRunFailedError)
 */
export async function runExpiryRules(options: {
  items: readonly ExpiryRuleItem[];
  store: ExpiryStore;
  checkpoint: ExpiryCheckpoint;
  deadline: Date;
  now?: () => Date;
}): Promise<ExpiryRunResult> {
  const now = options.now ?? (() => new Date());
  const items = options.items.filter((item) => item.plug.enabled !== false);
  if (items.length === 0) return { skipped: "no-items", items: [], truncated: false };
  for (const item of items) {
    const problems = expiryRuleProblems(item.plug);
    if (problems.length > 0) throw new Error(`expiry: 項目 ${expiryItemName(item)}: ${problems.join(" / ")}`);
  }
  const startedAt = now();
  const run = await options.store.withTryLock(EXPIRY_LOCK_KEY, async () => {
    const marks = await Promise.all(items.map((item) => options.checkpoint.get(`${EXPIRY_CHECKPOINT_PREFIX}${expiryItemName(item)}`, new Date(0))));
    const ordered = items
      .map((item, index) => ({ item, mark: marks[index].getTime() }))
      .sort((a, b) => a.mark - b.mark || expiryItemName(a.item).localeCompare(expiryItemName(b.item)));
    const results: ExpiryItemResult[] = [];
    let truncated = false;
    let frozen: WriteFrozenError | null = null;
    for (const { item } of ordered) {
      if (Date.now() >= options.deadline.getTime()) {
        truncated = true;
        break;
      }
      const result: ExpiryItemResult = { name: expiryItemName(item), deleted: 0, exhausted: false };
      results.push(result);
      try {
        await runItem(item, result, options.store, options.deadline, now);
        // 失敗した行があっても選び切れば印を進める(失敗の行は条件に合うまま残り、次の回にもう一度選ばれる)
        if (result.exhausted) await options.checkpoint.advance(`${EXPIRY_CHECKPOINT_PREFIX}${result.name}`, startedAt);
      } catch (error) {
        if (error instanceof WriteFrozenError) {
          // 項目の失敗ではない: 後ろの項目も書けないので止める
          frozen = error;
          truncated = true;
          break;
        }
        // 印は進めずに次の項目へ
        result.exhausted = false;
        result.error = expiryErrorText(error);
        continue;
      }
      if (!result.exhausted) {
        truncated = true;
        break;
      }
    }
    const notReached = ordered.slice(results.length).map(({ item }) => expiryItemName(item));
    return { result: { items: results, truncated }, notReached, frozen };
  });
  if (!run.locked) return { skipped: "locked", items: [], truncated: false };
  const { result, notReached, frozen } = run.value;
  if (result.items.some((item) => item.error !== undefined)) throw new ExpiryRunFailedError(result, notReached);
  if (frozen) throw frozen;
  return result;
}
