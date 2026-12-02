// 利用者の節目の項目 messagingPromotionConsent の検査(messaging の service は偽物)
// - required。cleanup・hardDeleting は同じ取引で同意を片づける(状態を消し履歴に残す日)
// - statusChanged は withdrawn → ほかの状態(再登録・管理の復元・管理の状態の変更)の時だけ残す日を外す。ほかの変化は何もしない
// - 生成の一覧(user の extensions/userLifecycle.ts、cron の expiryRules)に載っている
// 実行: pnpm test src/domains/core/messaging/plugs/userLifecycle/messagingPromotionConsent.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const calls: [string, string, unknown][] = [];
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    closePromotionConsentOfUser: async (userId: string, tx: unknown) => {
      calls.push(["close", userId, tx]);
    },
    reopenPromotionConsentOfUser: async (userId: string, tx: unknown) => {
      calls.push(["reopen", userId, tx]);
    },
  },
});

let item: typeof import("./messagingPromotionConsent").item;
before(async () => {
  ({ item } = await import("./messagingPromotionConsent"));
});
beforeEach(() => {
  calls.length = 0;
});

const tx = { marker: "tx" } as never;

test("required で、退会・物理削除の直前は渡された取引で同意を片づける", async () => {
  assert.equal(item.required, true);
  await item.cleanup?.tx?.({ userId: "u1", isDemo: false }, tx);
  await item.hardDeleting?.tx?.({ userId: "u2", isDemo: false }, tx);
  assert.deepEqual(calls, [
    ["close", "u1", tx],
    ["close", "u2", tx],
  ]);
});

test("withdrawn から出る時だけ残す日を外す(再登録・管理の復元・管理の状態の変更)", async () => {
  const changed = (from: string | null, to: string, trigger: string) =>
    item.statusChanged?.tx?.({ userId: "u1", isDemo: false, from, to, trigger }, tx);
  await changed("withdrawn", "active", "signup_activate");
  await changed("withdrawn", "active", "admin_restore");
  await changed("withdrawn", "suspended", "admin_change");
  await changed("active", "withdrawn", "withdraw");
  await changed("pending", "active", "signup_activate");
  await changed("active", "suspended", "admin_change");
  assert.deepEqual(calls, [
    ["reopen", "u1", tx],
    ["reopen", "u1", tx],
    ["reopen", "u1", tx],
  ]);
});

test("生成の一覧に載っている(節目と期限削除)", () => {
  const lifecycle = readFileSync(path.join(process.cwd(), "src/domains/core/user/extensions/userLifecycle.ts"), "utf8");
  assert.match(lifecycle, /messaging\/plugs\/userLifecycle\/messagingPromotionConsent"/);
  const expiry = readFileSync(path.join(process.cwd(), "src/wiring/cron.ts"), "utf8");
  assert.match(expiry, /messaging\/plugs\/expiryRules\/messagePromotionConsentEvents"/);
});
