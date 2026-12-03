// src/domains/core/user/services/server/lifecycle/lostOnRejoin.test.ts
// 退会者が戻っても戻らない物の一覧(DB 不要): 開いた項目の宣言だけを一覧の順に、同じ行は 1 つ
// 実行: pnpm test src/domains/core/user/services/server/lifecycle/lostOnRejoin.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { lostOnRejoinOf } from "./lostOnRejoin";

const entry = (name: string, plug: Record<string, unknown>) => ({ domain: "d", name, plug });

test("開いた項目の lostOnRejoin を一覧の順に、閉じた項目・宣言なし・空白は出さず、同じ行は 1 つ", () => {
  assert.deepEqual(
    lostOnRejoinOf([
      entry("a", { lostOnRejoin: "保有ポイント" }),
      entry("b", { lostOnRejoin: "購入の履歴", enabled: () => false }),
      entry("c", {}),
      entry("d", { lostOnRejoin: "  " }),
      entry("e", { lostOnRejoin: "保有ポイント" }),
      entry("f", { lostOnRejoin: " お気に入り " }),
    ]),
    ["保有ポイント", "お気に入り"],
  );
});
