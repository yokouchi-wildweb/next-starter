// src/domains/core/legal/services/server/termsConsents.test.ts
// 規約の同意の版(DB 不要)
// 実行: pnpm test src/domains/core/legal/services/server/termsConsents.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { consentVersionOf, currentConsentVersions, UNVERSIONED } from "./termsConsents";

test("版 = lastUpdatedAt の文字列そのまま、無ければ enactedAt、どちらも無ければ -", () => {
  assert.equal(consentVersionOf({ lastUpdatedAt: "2026年12月1日", enactedAt: "2026年1月1日" }), "2026年12月1日");
  assert.equal(consentVersionOf({ enactedAt: "2026年1月1日" }), "2026年1月1日");
  assert.equal(consentVersionOf({ lastUpdatedAt: "  " }), UNVERSIONED);
});

test("同意を取る文書は利用規約とプライバシーポリシー(特商法の表示は取らない)、題名は文書の題名", () => {
  const versions = currentConsentVersions((kind) =>
    kind === "terms" ? { title: "利用規約", lastUpdatedAt: "v-terms" } : { title: "個人情報の取り扱い", enactedAt: "v-privacy" },
  );
  assert.deepEqual(versions, [
    { document: "terms", version: "v-terms", title: "利用規約" },
    { document: "privacy", version: "v-privacy", title: "個人情報の取り扱い" },
  ]);
});
