// src/domains/core/setting/utils/maintenancePass.test.ts
// メンテナンス中に通す画面と API の足す・外す(上流の初期値・書き方・正規化・読み込みで止める誤り)。
// 実行: pnpm test src/domains/core/setting/utils/maintenancePass.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";

import type { SettingOverride } from "@/domains/core/setting/config";

import { apiEntryProblem, createApiPass, createPagePass, pageEntryProblem } from "./maintenancePass";

const none = { add: [], remove: [] };

test("画面: 設定なし = 上流の一覧だけ。上流の画面はそこだけで、下の住所は開かない", () => {
  const pass = createPagePass(none);
  for (const path of ["/login", "/login/", "/admin/login", "/_next/static/x.js", "/api/health", "/assets/a.png"]) assert.equal(pass(path), true, path);
  for (const path of ["/", "/mypage", "/login/extra", "/signup", "/entry", "/auth/continue"]) assert.equal(pass(path), false, path);
});

test("画面: 足す・外す。上流の初期値は残り、両方に当たれば外すが勝つ", () => {
  const pass = createPagePass({ add: ["/signup", "=/news", "/shop/*/info"], remove: ["=/tradelaw", "=/signup/complete"] });
  for (const path of ["/signup", "/signup/register", "/news", "/shop/a/info", "/login"]) assert.equal(pass(path), true, path);
  for (const path of ["/news/1", "/shop/info", "/tradelaw", "/signup/complete"]) assert.equal(pass(path), false, path);
});

test("外すは末尾の / や符号化ですり抜けない", () => {
  const page = createPagePass({ add: [], remove: ["=/tradelaw"] });
  for (const path of ["/tradelaw/", "/%74radelaw", "//tradelaw"]) assert.equal(page(path), false, path);
  const api = createApiPass({ add: ["/api"], remove: ["/api/auth/logout"] });
  for (const pathname of ["/api/auth/logout/", "/api/auth/%6Cogout"]) assert.equal(api({ method: "POST", pathname }), "stop", pathname);
  assert.equal(page("/%E0%A4%A"), false, "解けない符号化は投げない");
});

test("API: 方法と * で絞れる。方法なし = 書く経路の全部、どちらにも無ければ null", () => {
  const pass = createApiPass({ add: ["POST /api/auth/links/signup", "PUT,DELETE /api/item/*", "=/api/contact"], remove: ["POST /api/auth/logout", "GET /api/auth/connections/*/start"] });
  assert.equal(pass({ method: "POST", pathname: "/api/auth/links/signup" }), "pass");
  assert.equal(pass({ method: "DELETE", pathname: "/api/auth/links/signup" }), null);
  assert.equal(pass({ method: "PUT", pathname: "/api/item/1" }), "pass");
  assert.equal(pass({ method: "PUT", pathname: "/api/item" }), null);
  assert.equal(pass({ method: "PATCH", pathname: "/api/contact" }), "pass");
  assert.equal(pass({ method: "POST", pathname: "/api/contact/1" }), null);
  assert.equal(pass({ method: "POST", pathname: "/api/auth/logout" }), "stop");
  assert.equal(pass({ method: "HEAD", pathname: "/api/auth/connections/line/start" }), "stop");
  assert.equal(createApiPass(none)({ method: "POST", pathname: "/api/auth/login" }), null);
});

test("書き方の誤りは理由つきで、判定を作る所(読み込み)で止まる", () => {
  for (const entry of ["signup", "/a/**", "/api/x", "=/_next/x"]) assert.notEqual(pageEntryProblem(entry), null, entry);
  for (const entry of ["/signup", "post /api/x", "POST  /api/x", "POST /apix", "FETCH /api/x"]) assert.notEqual(apiEntryProblem(entry), null, entry);
  for (const entry of ["POST /api/x", "PUT,DELETE /api/x/*", "=/api/x"]) assert.equal(apiEntryProblem(entry), null, entry);
  assert.throws(() => createApiPass({ add: ["/signup"], remove: [] }), /maintenance\.apis: .*maintenance\.pages/);
  assert.throws(() => createPagePass({ add: [], remove: ["/api/x"] }), /maintenance\.pages: .*maintenance\.apis/);
});

test("前のキー(配列の丸ごと置き換え)は型で書けない", () => {
  // @ts-expect-error allowedPaths は無い(maintenance.pages の add / remove に書く)
  const old = { maintenance: { allowedPaths: ["/maintenance"] } } satisfies SettingOverride;
  assert.ok(old);
});
