// src/lib/cacheTags/tables.ts — SQL の表の名前から登録を引き、書いた表の印を積む口(server だけ、入口 ./server)。
// db の入口(lib/drizzle)が組み立て型の書き込みの表の名前を渡し(drizzle の cache の onMutate、D163)、crud は自分の書き込みの間
// その登録の自動の積みを止める(crud は行の id を自分で積む)。表 → 登録は宣言の表の tables(生成物、pnpm generate cache)。

import { AsyncLocalStorage } from "node:async_hooks";

import { markCacheTags } from "./context";
import { cacheRulesNow } from "./rules";

/** crud の書き込みのメソッドの中にいる登録(入れ子は外側の分も持つ) */
const crudWrites = new AsyncLocalStorage<ReadonlySet<string>>();

/** 表の名前 → 登録の表に無かった名前(この process の中で 1 回だけ記録する) */
const unknownTables = new Set<string>();

/** SQL の表の名前の登録(宣言の表の tables)。表がまだ渡っていない・表に無い名前は undefined */
export function registrationOfTable(table: string): string | undefined {
  return cacheRulesNow()?.tables[table];
}

/**
 * crud の書き込みのメソッド(lib/crud の applyCacheTags の包む物)を、その登録の自動の積みを止めて走らせる。
 * crud は行の id を自分で積むので、同じ書き込みの「登録の全部の行」を db の入口が重ねて積まない(D163)。
 * 止めるのはこの登録の表だけ(書き込みの中の別の登録の表、例えば結びの表は今どおり積む)
 */
export function runCrudWrite<T>(registration: string, fn: () => Promise<T>): Promise<T> {
  const outer = crudWrites.getStore();
  if (outer?.has(registration)) return fn();
  return crudWrites.run(new Set([...(outer ?? []), registration]), fn);
}

/**
 * 組み立て型の書き込みが書いた表の印を積む: 表 → 登録で markCacheTags(登録)(登録と登録の全部の行、どの行か分からないので)。
 * crud の書き込みの中のその登録の表は積まない(runCrudWrite)。表がまだ渡っていない process では何も積めない(登録が分からない)。
 * 表に無い名前(登録の無い表)は投げずに、名前ごとに 1 回だけ記録の 1 行(console.warn の JSON)を出す
 */
export function markTablesWritten(tables: readonly string[]): void {
  const rules = cacheRulesNow();
  if (!rules) return;
  const suppressed = crudWrites.getStore();
  for (const table of new Set(tables)) {
    const registration = rules.tables[table];
    if (registration === undefined) {
      if (unknownTables.has(table)) continue;
      unknownTables.add(table);
      console.warn(JSON.stringify({ event: "written table has no registration", lib: "cacheTags", table }));
      continue;
    }
    if (suppressed?.has(registration)) continue;
    markCacheTags(registration);
  }
}
