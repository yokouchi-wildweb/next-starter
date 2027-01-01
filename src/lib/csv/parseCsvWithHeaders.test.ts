// src/lib/csv/parseCsvWithHeaders.test.ts
// 読めない CSV の文(csv-parse の英語を出さず、止まった行を伝える)・ヘッダーの不足・読めた時
// 実行: pnpm test src/lib/csv/parseCsvWithHeaders.test.ts
import { mock, test } from "node:test";
import assert from "node:assert/strict";

import { parseCsvWithHeaders } from "./parseCsvWithHeaders";

test("列の数が合わない行: 日本語の文と行の番号、英語は記録にだけ残る", () => {
  const logged = mock.method(console, "error", () => {});
  const result = parseCsvWithHeaders("a,b\n1,2\n1,2,3\n", ["a", "b"]);
  logged.mock.restore();
  assert.deepEqual(result, { ok: false, error: "CSV を読めません（CSV の形が正しくありません。3 行目の近く）" });
  assert.equal(logged.mock.callCount(), 1);
});

test("ヘッダーの不足は列の名前を挙げ、そろえば行を返す", () => {
  assert.deepEqual(parseCsvWithHeaders("a\n1\n", ["a", "b"]), { ok: false, error: "CSVヘッダーが不足しています: b" });
  assert.deepEqual(parseCsvWithHeaders("\uFEFFa,b\r\n1,2\r\n", ["a", "b"]), { ok: true, records: [{ a: "1", b: "2" }] });
});
