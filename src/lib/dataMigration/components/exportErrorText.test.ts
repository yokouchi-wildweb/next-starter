// 書き出しの失敗の文の検査(応答は Blob で届く)。
// 実行: pnpm test src/lib/dataMigration/components/exportErrorText.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { AxiosError } from "axios";

import { exportErrorText } from "./exportErrorText";

const FALLBACK = "エクスポートに失敗しました";
const answered = (status: number, body: string) =>
  new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: new Blob([body]),
  });

test("サーバーの message はそのまま(件数の上限・権限なし・サービスの断り)", async () => {
  for (const message of ["件数が上限を超えています（上限 5000 件、5100 件以上あります）", "この操作を行う権限がありません。"]) {
    assert.equal(await exportErrorText(answered(400, JSON.stringify({ message, code: "X" }))), message);
  }
});

test("サーバーの文が無い失敗は画面の文", async () => {
  assert.equal(await exportErrorText(answered(502, "<html>Bad Gateway</html>")), FALLBACK);
  assert.equal(await exportErrorText(answered(500, "{}")), FALLBACK);
  assert.equal(await exportErrorText(answered(500, "null")), FALLBACK);
  assert.equal(await exportErrorText(new AxiosError("Network Error", "ERR_NETWORK")), FALLBACK);
  assert.equal(await exportErrorText(new TypeError("createObjectURL is not a function")), FALLBACK);
});
