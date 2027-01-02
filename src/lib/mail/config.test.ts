// src/lib/mail/config.test.ts
// メール送信の設定の上書きが効くことのテスト。実行: pnpm test src/lib/mail (node:test)
import { test } from "node:test";
import assert from "node:assert/strict";

import { mailConfigDef } from "./config";
import { isPlaceholderSender } from "./placeholderSender";

test("上書きが無ければ既定(例の差出人)", () => {
  assert.deepEqual(mailConfigDef.compose({}), { defaultFrom: "noreply@example.com", defaultFromName: "next-starter" });
});

test("上書きの値が効き、書かないキーは既定のまま", () => {
  const config = mailConfigDef.compose({ defaultFrom: "info@shop.example.jp" });
  assert.equal(config.defaultFrom, "info@shop.example.jp");
  assert.equal(config.defaultFromName, "next-starter");
});

test("isPlaceholderSender: 既定の差出人と example.com のアドレスだけが見本", () => {
  for (const address of [mailConfigDef.compose({}).defaultFrom, " Info@Example.com "]) assert.equal(isPlaceholderSender(address), true, address);
  for (const address of ["noreply@shop.example.jp", "noreply@my-example.com", "noreply@mail.example.com.jp", ""]) assert.equal(isPlaceholderSender(address), false, address);
});
