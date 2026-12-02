// src/app/api/messaging/unsubscribe/route.test.mts
// /api/messaging/unsubscribe の検査(Factory と記録の service は偽物、トークンの検査は本物)。
// - POST ?token=: 正しければ記録して JSON { ok: true }(メールソフトのワンクリックの本文 List-Unsubscribe=One-Click でも同じ)
// - 無い・壊れたトークンは 400 JSON。古い引数の名前 ?t= は受けない。HTML は返さない(Accept: text/html でも JSON)
// - POST の ?via=page = 確認のページからの停止(入口の記録)、無い・ほかの値 = ヘッダの 1 押し
// - GET ?token=: 止めずに同じトークンのまま確認のページ /unsubscribe?token= へ 303(誤った・無いトークンもページへ。?t= は運ばない)
// 実行: pnpm test src/app/api/messaging/unsubscribe/route.test.mts

import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { NextRequest } from "next/server";

type Handler = (req: NextRequest) => Promise<Response>;
mock.module("@/wiring/apiRoute", { namedExports: { createApiRoute: (_options: unknown, handler: Handler) => handler } });

const tokenModule = await import("@/domains/core/messaging/services/server/unsubscribe/token");
const recorded: unknown[] = [];
const vias: unknown[] = [];
mock.module("@/domains/core/messaging/services/server/unsubscribe", {
  namedExports: {
    UNSUBSCRIBE_TOKEN_PARAM: tokenModule.UNSUBSCRIBE_TOKEN_PARAM,
    UNSUBSCRIBE_VIA_PARAM: "via",
    unsubscribeViaOf: (value: string | null) => (value === "page" ? "unsubscribe_page" : "one_click"),
    verifyUnsubscribeToken: tokenModule.verifyUnsubscribeToken,
    unsubscribePageUrlForToken: tokenModule.unsubscribePageUrlForToken,
    recordUnsubscribe: async (payload: unknown, via: unknown) => {
      recorded.push(payload);
      vias.push(via);
      return { recorded: true };
    },
  },
});

process.env[tokenModule.UNSUBSCRIBE_SECRET_ENV] = "test-secret";
process.env.APP_BASE_URL = "https://app.example.test";
const route = await import("./route.ts");
const USER = "user:3f1c2b9a-1d2e-4f50-8a9b-0c1d2e3f4a5b";
const token = tokenModule.signUnsubscribeToken({ recipientKey: USER, category: "marketing", channel: "email" });
const post = (query: string, init: { body?: string; accept?: string } = {}) =>
  route.POST(
    new NextRequest(`http://localhost/api/messaging/unsubscribe${query}`, {
      method: "POST",
      body: init.body,
      headers: { ...(init.accept ? { accept: init.accept } : {}), ...(init.body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    }),
  );

beforeEach(() => {
  recorded.length = 0;
  vias.length = 0;
});

test("ワンクリックの POST(本文 List-Unsubscribe=One-Click)は記録して JSON", async () => {
  const res = await post(`?token=${encodeURIComponent(token)}`, { body: "List-Unsubscribe=One-Click" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(recorded.length, 1);
});

test("Accept: text/html でも HTML は返さない", async () => {
  const res = await post(`?token=${encodeURIComponent(token)}`, { accept: "text/html" });
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
});

test("無い・壊れた・古い引数 t のトークンは 400 JSON で記録しない", async () => {
  for (const query of ["", "?token=x.y", `?t=${encodeURIComponent(token)}`]) {
    const res = await post(query);
    assert.equal(res.status, 400, query);
    assert.deepEqual(await res.json(), { ok: false, error: "invalid_token" });
  }
  assert.equal(recorded.length, 0);
});

const get = (query: string) =>
  route.GET(new NextRequest(`http://localhost/api/messaging/unsubscribe${query}`, { method: "GET" }));

test("GET は止めずに同じトークンのまま確認のページへ 303", async () => {
  const res = await get(`?token=${encodeURIComponent(token)}`);
  assert.equal(res.status, 303);
  const location = new URL(res.headers.get("location") ?? "");
  assert.equal(location.origin, "https://app.example.test", "起点は getAppBaseUrl()(リクエストの Host ではない)");
  assert.equal(location.pathname, "/unsubscribe");
  assert.equal(location.searchParams.get("token"), token);
  assert.equal(recorded.length, 0);
});

test("GET の誤った・無いトークン・古い引数 t もページへ 303(ページが誤りを見せる)", async () => {
  const bad = new URL((await get("?token=x.y")).headers.get("location") ?? "");
  assert.equal(bad.pathname, "/unsubscribe");
  assert.equal(bad.searchParams.get("token"), "x.y");
  for (const query of ["", `?t=${encodeURIComponent(token)}`]) {
    const res = await get(query);
    assert.equal(res.status, 303, query);
    const location = new URL(res.headers.get("location") ?? "");
    assert.equal(location.pathname, "/unsubscribe");
    assert.equal(location.search, "", query);
  }
  assert.equal(recorded.length, 0);
});

test("入口: ?via=page は確認のページ、無い・ほかの値はヘッダの 1 押し", async () => {
  await post(`?token=${encodeURIComponent(token)}&via=page`);
  await post(`?token=${encodeURIComponent(token)}`, { body: "List-Unsubscribe=One-Click" });
  await post(`?token=${encodeURIComponent(token)}&via=other`);
  assert.deepEqual(vias, ["unsubscribe_page", "one_click", "one_click"]);
});
