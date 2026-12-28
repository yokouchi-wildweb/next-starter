// src/domains/core/auth/components/Connections/rowView.test.ts — 連携サービスの 1 行の出し分け(未連携 / 連携中 / 単独のログイン方法 / 足りない用途あり)
import { test } from "node:test";
import assert from "node:assert/strict";

import type { AccountConnection } from "@/domains/core/auth/services/client/connections";

import { connectionRowView } from "./rowView";

const row = (patch: Partial<AccountConnection>): AccountConnection => ({
  provider: "line",
  label: "LINE",
  connected: false,
  soleLogin: false,
  stops: [],
  missing: [],
  inAppBrowserUsable: true,
  ...patch,
});

test("未連携: ［連携する］だけ(名前も解除も出さない)", () => {
  assert.deepEqual(connectionRowView(row({ missing: ["login", "notify"] })), { connect: true, remove: null, displayName: null });
});

test("連携中: 提供元での名前と［解除］", () => {
  const view = connectionRowView(row({ connected: true, displayName: "やまだ", stops: [{ use: "login", label: "ログイン" }] }));
  assert.deepEqual(view, { connect: false, remove: "button", displayName: "やまだ" });
});

test("単独のログイン方法: ［解除］の代わりに案内", () => {
  const view = connectionRowView(row({ connected: true, soleLogin: true, stops: [{ use: "login", label: "ログイン" }] }));
  assert.equal(view.remove, "soleLogin");
});

test("足りない用途あり: ［連携する］と［解除］の両方", () => {
  const view = connectionRowView(row({ stops: [{ use: "login", label: "ログイン" }], missing: ["notify"] }));
  assert.deepEqual(view, { connect: true, remove: "button", displayName: null });
});

test("名前が届いていない連携中: 名前は出さない", () => {
  assert.equal(connectionRowView(row({ connected: true, stops: [{ use: "login", label: "ログイン" }] })).displayName, null);
});
