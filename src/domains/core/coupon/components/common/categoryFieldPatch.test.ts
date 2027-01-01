// クーポンのフォームの「カテゴリ」の欄の上書きの検査。
// - 読めた = 選択肢(0 件も選択肢として)/ 読む前・失敗 = 選択肢を渡さず、読み込み中か理由と再読み込みを欄に渡す
// 実行: pnpm test src/domains/core/coupon/components/common/categoryFieldPatch.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { categoryFieldPatch } from "./categoryFieldPatch";

const query = { categories: [], isLoaded: false, isValidating: false, error: undefined, reload: () => {} };

test("読めたら選択肢。0 件でも理由は出さない", () => {
  const categories = [{ value: "purchase_discount", label: "購入割引" }];
  assert.deepEqual(categoryFieldPatch({ ...query, isLoaded: true, categories }).options, categories);
  const empty = categoryFieldPatch({ ...query, isLoaded: true });
  assert.deepEqual(empty.options, []);
  assert.equal(empty.optionsFailure, undefined);
});

test("読む前は読み込み中、失敗は理由と再読み込み。空の選択肢は渡さない", () => {
  const loading = categoryFieldPatch(query);
  assert.equal(loading.options, undefined);
  assert.equal(loading.optionsFailure?.isReloading, true);
  const error = new Error("x");
  const failed = categoryFieldPatch({ ...query, error });
  assert.equal(failed.options, undefined);
  assert.deepEqual(failed.optionsFailure, { error, onReload: query.reload, isReloading: false });
});
