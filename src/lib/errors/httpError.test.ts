// メンテナンスで止められた応答をクライアントが見分けられること(normalizeHttpError・err・isMaintenanceError)。
// - 503 + code "maintenance" は status・サーバーの文言・code を保ち、isMaintenanceError が true
// - 同じ 503 でも route_user_unavailable(利用者を確かめられない障害)は false(status では分けない)
// - 外部の口の未設定(500 + backend_not_configured)・使わない口(501 + backend_not_selected)も code を保ち、判定で見分ける
// 画面に出す文はサーバーの JSON の message か createHttpError の文だけ(axios・SDK・ホスティングの生の文は出さない)。
// 実行: pnpm test src/lib/errors/httpError.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";

import {
  BACKEND_NOT_CONFIGURED_CODE,
  BACKEND_NOT_SELECTED_CODE,
  HttpError,
  MAINTENANCE_CODE,
  createHttpError,
  err,
  getErrorCode,
  isBackendNotConfiguredResponse,
  isBackendNotSelectedResponse,
  isMaintenanceError,
  normalizeHttpError,
} from "./httpError";

function axiosError(status: number, data: unknown): AxiosError {
  const config = { url: "/api/x", headers: {} } as unknown as InternalAxiosRequestConfig;
  const response = { data, status, statusText: "", headers: {}, config };
  return new AxiosError("Request failed", "ERR_BAD_RESPONSE", config, null, response);
}

const maintenanceMessage = "メンテナンス中のため、この操作は現在できません。";

test("メンテナンスの 503: status・サーバーの文言・code を保ち、isMaintenanceError が true", () => {
  const raw = axiosError(503, { message: maintenanceMessage, code: MAINTENANCE_CODE });
  const normalized = normalizeHttpError(raw, "保存に失敗しました");
  assert.equal(normalized.status, 503);
  assert.equal(normalized.message, maintenanceMessage);
  assert.equal(getErrorCode(normalized), MAINTENANCE_CODE);
  assert.equal(isMaintenanceError(normalized), true);
  assert.equal(err(raw, "保存に失敗しました"), maintenanceMessage);
});

test("同じ 503 でも route_user_unavailable はメンテナンスではない", () => {
  const normalized = normalizeHttpError(axiosError(503, { message: "確かめられません", code: "route_user_unavailable" }));
  assert.equal(normalized.status, 503);
  assert.equal(isMaintenanceError(normalized), false);
});

test("code の無いエラー・HttpError でない値はメンテナンスではない", () => {
  assert.equal(isMaintenanceError(normalizeHttpError(axiosError(500, { message: "x" }))), false);
  assert.equal(isMaintenanceError(createHttpError({ message: "x" })), false);
  assert.equal(isMaintenanceError(new Error("maintenance")), false);
  assert.equal(isMaintenanceError(null), false);
});

test("外部の口: 500 + backend_not_configured・501 + backend_not_selected は status・code を保ち、それぞれの判定だけが true", () => {
  const notConfigured = normalizeHttpError(axiosError(500, { message: "サーバーでエラーが発生しました", code: BACKEND_NOT_CONFIGURED_CODE }));
  assert.equal(notConfigured.status, 500);
  assert.equal(getErrorCode(notConfigured), "backend_not_configured");
  assert.equal(isBackendNotConfiguredResponse(notConfigured), true);
  assert.equal(isBackendNotSelectedResponse(notConfigured), false);
  const notSelected = normalizeHttpError(axiosError(501, { message: "この機能は利用できません", code: BACKEND_NOT_SELECTED_CODE }));
  assert.equal(notSelected.status, 501);
  assert.equal(notSelected.message, "この機能は利用できません");
  assert.equal(isBackendNotSelectedResponse(notSelected), true);
  assert.equal(isBackendNotConfiguredResponse(notSelected), false);
  // code の無い 500・HttpError でない値は false
  assert.equal(isBackendNotConfiguredResponse(normalizeHttpError(axiosError(500, { message: "x" }))), false);
  assert.equal(isBackendNotConfiguredResponse(new Error(BACKEND_NOT_CONFIGURED_CODE)), false);
  assert.equal(isBackendNotSelectedResponse(null), false);
});

const requestConfig = { url: "/api/x", headers: {} } as unknown as InternalAxiosRequestConfig;
const rawFailures: [string, unknown, number | undefined][] = [
  ["つながらない", new AxiosError("Network Error", "ERR_NETWORK", requestConfig), undefined],
  ["時間切れ", new AxiosError("timeout of 60000ms exceeded", "ECONNABORTED", requestConfig), undefined],
  ["文字列の本文", axiosError(404, "Not Found"), 404],
  ["HTML の本文", axiosError(504, "<!doctype html><title>504</title>"), 504],
  ["message の無い JSON", axiosError(500, {}), 500],
  ["空の message", axiosError(500, { message: "  " }), 500],
  ["SDK の誤り", Object.assign(new Error("Firebase: Error (auth/network-request-failed)."), { code: "auth/network-request-failed" }), undefined],
  ["読み込めないチャンク", new Error("Failed to load chunk /_next/static/chunks/abc.js"), undefined],
  ["Error でない値", "boom", undefined],
];

for (const [name, raw, status] of rawFailures) {
  test(`生の文は出さない: ${name}`, () => {
    const normalized = normalizeHttpError(raw, "サービスの文");
    assert.equal(normalized.message, "サービスの文");
    assert.equal(normalized.isFallbackMessage, true);
    assert.equal(normalized.status, status);
    assert.equal(normalized.cause, raw, "元の失敗は cause に残る");
    assert.equal(err(raw, "画面の文"), "画面の文");
    assert.equal(err(normalized, "画面の文"), "画面の文", "画面の代わりの文がサービスの代わりの文に勝つ");
  });
}

test("サーバーの JSON の message は、サービスを通っても画面の代わりの文に勝つ", () => {
  const data = { message: "この操作はできません", code: "x", details: { a: 1 } };
  const normalized = normalizeHttpError(axiosError(409, data), "サービスの文");
  assert.equal(normalized.isFallbackMessage, false);
  assert.equal(normalized.responseData, data);
  assert.equal(err(normalized, "画面の文"), "この操作はできません");
});

test("createHttpError・自前の new HttpError には印が付かず、その文が出る", () => {
  const created = createHttpError({ message: "ロールを選んでください" });
  const own = new HttpError({ message: "自前の文", status: 400 });
  class OwnError extends HttpError {}
  const derived = new OwnError({ message: "継いだ誤りの文" });
  for (const error of [created, own, derived]) {
    assert.equal(error.isFallbackMessage, false);
    assert.equal(normalizeHttpError(error, "サービスの文"), error);
    assert.equal(err(error, "画面の文"), error.message);
  }
});
