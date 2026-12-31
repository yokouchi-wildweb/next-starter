// 制約違反の変換(handleConstraintError)の検査。文は操作の種類(write / delete)で決まり、元の失敗は cause に残る。
// 実行: pnpm test src/lib/crud/drizzle/service/errors.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";

import { isDomainError, toDomainErrorBody, type DomainError } from "@/lib/errors";

import { extractPgErrorCode, handleConstraintError, isPgUniqueViolation, withCrudEnhancements } from "./errors";

/** drizzle の包み(文は SQL と値)の中の PostgreSQL の失敗 */
const pgError = (code: string, extra: object = {}) =>
  new Error("Failed query: insert into …", { cause: Object.assign(new Error("pg"), { code, ...extra }) });

function convert(error: unknown, operationType?: "write" | "delete"): DomainError {
  try {
    handleConstraintError(error, operationType);
  } catch (converted) {
    assert.ok(isDomainError(converted));
    return converted;
  }
  throw new Error("投げるはず");
}

test("操作の種類ごとの文", () => {
  assert.equal(convert(pgError("23502"), "write").message, "必須の項目が空です");
  assert.equal(convert(pgError("23502"), "delete").message, "削除するには関連レコードで空の値を許容する必要があります");
  assert.equal(convert(pgError("23502")).message, "削除するには関連レコードで空の値を許容する必要があります");
  assert.equal(convert(pgError("23503"), "write").message, "参照先のレコードが存在しません");
  assert.equal(convert(pgError("23503")).message, "このレコードは他のデータから参照されているため削除できません");
  assert.equal(convert(pgError("23505"), "write").message, "この値は既に使用されています");
});

test("元の失敗は cause に残り、応答の body には載らない", () => {
  const raw = pgError("23502", { column: "name" });
  const converted = convert(raw, "write");
  assert.equal(converted.cause, raw);
  assert.equal(converted.status, 409);
  assert.deepEqual(toDomainErrorBody(converted), { message: "必須の項目が空です" });
});

test("変換済みの失敗は二度変換しない(書き込みの中の削除の文を保つ)", async () => {
  const converted = convert(pgError("23503"), "delete");
  assert.equal(extractPgErrorCode(converted), undefined);
  assert.equal(isPgUniqueViolation(convert(pgError("23505"), "write")), false);
  await assert.rejects(
    withCrudEnhancements(async () => {
      throw converted;
    }),
    (error: unknown) => error === converted,
  );
});

test("制約違反でない失敗はそのまま投げる", () => {
  const raw = pgError("22P02");
  assert.throws(() => handleConstraintError(raw, "write"), (error: unknown) => error === raw);
});
