// パスワードの再設定の client サービスの検査(axios の adapter を偽物に)。
// - /api/auth/password/forgot に { email }(行き先があれば destination も)を POST する
// - 失敗はサーバーの message を持つ HttpError、message が無ければこのサービスの日本語の文(axios の生の文は出さない)
// 実行: pnpm test src/domains/core/auth/services/client/passwordReset.test.ts
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";

import { HttpError } from "@/lib/errors";

import { sendPasswordResetLink } from "./passwordReset";

const calls: { url: string; data: unknown }[] = [];
let failWith: { status: number; data: unknown } | null = null;
const fakeAdapter: AxiosAdapter = async (config) => {
  calls.push({ url: config.url ?? "", data: JSON.parse(String(config.data)) });
  if (failWith) {
    const response = { data: failWith.data, status: failWith.status, statusText: "", headers: {}, config };
    throw new AxiosError("Request failed", "ERR_BAD_REQUEST", config as InternalAxiosRequestConfig, null, response);
  }
  return { data: {}, status: 200, statusText: "OK", headers: {}, config };
};
axios.defaults.adapter = fakeAdapter;

beforeEach(() => {
  calls.length = 0;
  failWith = null;
});

test("送信: /api/auth/password/forgot に email を POST する", async () => {
  await sendPasswordResetLink({ email: "a@example.com" });
  await sendPasswordResetLink({ email: "b@example.com", destination: "/mypage" });
  assert.deepEqual(calls, [
    { url: "/api/auth/password/forgot", data: { email: "a@example.com" } },
    { url: "/api/auth/password/forgot", data: { email: "b@example.com", destination: "/mypage" } },
  ]);
});

test("失敗: サーバーの message を持つ HttpError、無ければサービスの文", async () => {
  failWith = { status: 429, data: { message: "しばらく待ってください" } };
  await assert.rejects(sendPasswordResetLink({ email: "a@example.com" }), (e: unknown) => {
    assert.ok(e instanceof HttpError);
    assert.equal(e.message, "しばらく待ってください");
    assert.equal(e.status, 429);
    return true;
  });
  failWith = { status: 500, data: {} };
  await assert.rejects(sendPasswordResetLink({ email: "a@example.com" }), (e: unknown) => {
    assert.ok(e instanceof HttpError);
    assert.equal(e.message, "パスワード再設定メールの送信に失敗しました");
    assert.equal(e.isFallbackMessage, true);
    assert.equal(e.status, 500);
    return true;
  });
});
