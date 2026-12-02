// src/app/api/me/messaging/promotion-consent/route.test.mts
// /api/me/messaging/promotion-consent の検査(Factory・messaging の service は偽物)。
// - 本人(ctx.user.userId)だけを読み書きする(body の userId は使わない)。POST は surface だけを渡す(文言は受けない)
// - 本人が無ければ 401(Factory の偽物で createMeRoute の契約を写す)、service の DomainError(閉の 404・鍵の誤りの 400)はそのまま
// 実行: pnpm test src/app/api/me/messaging/promotion-consent/route.test.mts

import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { NextRequest, NextResponse } from "next/server";

const { DomainError } = await import("@/lib/errors");

type Handler = (req: NextRequest, ctx: { user: { userId: string } }) => Promise<Response>;
const createMeRoute = (_options: unknown, handler: Handler) => async (req: NextRequest) => {
  const userId = req.headers.get("x-test-user");
  if (!userId) return NextResponse.json({ message: "unauthorized" }, { status: 401 });
  try {
    return await handler(req, { user: { userId } });
  } catch (error) {
    if (error instanceof DomainError) return NextResponse.json({ message: error.message }, { status: error.status });
    throw error;
  }
};
mock.module("@/wiring/apiRoute", { namedExports: { createMeRoute } });

let open = true;
const calls: unknown[][] = [];
const view = (state: string | null) => ({ open, state, text: "キャンペーン情報を受け取る" });
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    promotionConsentViewOf: async (userId: string) => {
      calls.push(["view", userId]);
      return view(null);
    },
    grantPromotionConsentFromComponent: async (userId: string, surface: unknown) => {
      calls.push(["grant", userId, surface]);
      if (!open) throw new DomainError("見つかりません", { status: 404 });
      return view("granted");
    },
  },
});

const route = await import("./route.ts");
const URL = "http://localhost/api/me/messaging/promotion-consent";
const get = (user?: string) => route.GET(new NextRequest(URL, { headers: user ? { "x-test-user": user } : {} }));
const post = (body: unknown, user?: string) =>
  route.POST(
    new NextRequest(URL, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    }),
  );

beforeEach(() => {
  open = true;
  calls.length = 0;
});

test("GET: 本人の同意の今(門が閉でも答える)", async () => {
  const res = await get("u1");
  assert.deepEqual(await res.json(), { open: true, state: null, text: "キャンペーン情報を受け取る" });
  open = false;
  assert.equal((await (await get("u1")).json()).open, false);
  assert.deepEqual(calls, [
    ["view", "u1"],
    ["view", "u1"],
  ]);
});

test("POST: 本人の id と surface だけを渡す(body の userId・text は使わない)", async () => {
  const res = await post({ surface: "mypage.campaign", userId: "other", text: "別の文" }, "u1");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).state, "granted");
  assert.deepEqual(calls, [["grant", "u1", "mypage.campaign"]]);
});

test("POST: 門が閉なら 404、本人が無ければ 401", async () => {
  open = false;
  assert.equal((await post({ surface: "mypage" }, "u1")).status, 404);
  assert.equal((await post({ surface: "mypage" })).status, 401);
  assert.equal((await get()).status, 401);
});
