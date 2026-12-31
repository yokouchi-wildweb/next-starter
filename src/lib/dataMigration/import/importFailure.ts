// src/lib/dataMigration/import/importFailure.ts
//
// チャンクの取り込みの失敗を、管理者に見せる文と、サーバーの記録に分ける。
// 見せる文に SQL・値・ライブラリの生の文は入れない（元の失敗はサーバーの記録だけに残す）。
// - DomainError・MediaValueError: その文（NOT NULL など、DB が列の名前を返した時は列も）
// - zod: 正しくない列の名前
// - DB の失敗（SQLSTATE がある）: 書き込めなかったこと。値が原因の種類（22 = データ、23 = 制約）だけ CSV を確かめるよう促す
// - それ以外（保存先の障害・不具合など）: 取り込みに失敗したことだけ（DB のせいにしない）

import "server-only";
import { ZodError } from "zod";
import { isDomainError } from "@/lib/errors";
import { toCamelCase } from "@/lib/stringCase/index.mjs";
import { MediaValueError } from "./mediaValues";

/** PostgreSQL の SQLSTATE の形（5 文字で数字を含む。EPIPE などの通信のコードと分ける） */
const SQLSTATE = /^(?=.*\d)[0-9A-Z]{5}$/;

/** 失敗と、その原因の連なり（cause を 5 段まで） */
function causeChain(error: unknown): Record<string, unknown>[] {
  const chain: Record<string, unknown>[] = [];
  for (let current = error; current && typeof current === "object" && chain.length < 5; ) {
    chain.push(current as Record<string, unknown>);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

/** 連なりの中の PostgreSQL の失敗（無ければ undefined） */
function pgErrorOf(error: unknown): Record<string, unknown> | undefined {
  return causeChain(error).find((e) => typeof e.code === "string" && SQLSTATE.test(e.code));
}

/** DB の列の名前を CSV の見出しの書き方に合わせる（見出しに無ければ DB の名前のまま） */
function columnLabel(column: string, headers: readonly string[]): string {
  return headers.find((header) => header === column) ?? headers.find((header) => toCamelCase(header) === toCamelCase(column)) ?? column;
}

/**
 * チャンクの失敗を管理者に見せる文にする
 * @param headers CSV の見出し（DB の列の名前を見出しに合わせるため）
 */
export function importFailureText(error: unknown, headers: readonly string[] = []): string {
  if (error instanceof MediaValueError) return error.message;

  const pgError = pgErrorOf(error);
  const column = typeof pgError?.column === "string" && pgError.column ? `（列: ${columnLabel(pgError.column, headers)}）` : "";
  if (isDomainError(error)) return `${error.message}${column}`;

  if (error instanceof ZodError) {
    const columns = [...new Set(error.issues.map((issue) => issue.path[0]).filter((name) => name !== undefined))];
    return columns.length > 0 ? `値が正しくない列があります: ${columns.join("、")}` : "値が正しくない行があります";
  }

  if (pgError) {
    const advice = /^2[23]/.test(pgError.code as string) ? "。CSV の値を確かめてください" : "";
    return `データベースに書き込めませんでした${column}${advice}`;
  }
  return "取り込みに失敗しました（原因はサーバーの記録にあります）";
}

/** サーバーの記録に残す、失敗とその原因の全部（drizzle の失敗は cause に PostgreSQL の失敗を持つ） */
export function importFailureLog(error: unknown): unknown {
  const chain = causeChain(error);
  if (chain.length === 0) return { message: String(error) };
  return chain.map((e) => ({
    type: e.constructor?.name,
    message: e.message,
    code: e.code,
    detail: e.detail,
    hint: e.hint,
    constraint: e.constraint,
    column: e.column,
    table: e.table,
    dataType: e.dataType,
  }));
}
