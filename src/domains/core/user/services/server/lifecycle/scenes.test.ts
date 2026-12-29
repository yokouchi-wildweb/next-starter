// 利用者の節目の場面の写しのテスト(lifecycleEntries)。走らせ方(順・savepoint・afterCommit)は lib/scenes の server.test.ts が持つ
// - 節目の段を持つ項目だけ・一覧の順・label "<ドメイン>/<名前>"(差す側の無い lib の項目は "-")
// - required・enabled・tx・afterCommit をそのまま写す
// - 節目ごとの場面の名前 "user.<節目>"、段 tx・afterCommit
import assert from "node:assert/strict";
import { test } from "node:test";

import type { UserLifecycleItem } from "@/domains/core/user/types";

import { lifecycleEntries, userLifecycleScenes, type UserLifecycleListEntry } from "./scenes";

const tx = async () => {};
const after = async () => {};
const enabled = () => false;

const list: UserLifecycleListEntry[] = [
  { domain: "a", name: "one", plug: { required: true, created: { tx } } satisfies UserLifecycleItem },
  { domain: "b", name: "two", plug: { required: false, enabled, cleanup: { tx } } satisfies UserLifecycleItem },
  { domain: null, name: "three", plug: { required: false, created: { afterCommit: after } } satisfies UserLifecycleItem },
];

test("節目の段を持つ項目だけを一覧の順に写す", () => {
  const entries = lifecycleEntries(list, "created");
  assert.deepEqual(
    entries.map((e) => e.label),
    ["a/one", "-/three"],
  );
  assert.deepEqual(entries[0]?.item, { required: true, enabled: undefined, tx, afterCommit: undefined });
  assert.deepEqual(entries[1]?.item, { required: false, enabled: undefined, tx: undefined, afterCommit: after });
});

test("required と enabled を写す", () => {
  const [entry] = lifecycleEntries(list, "cleanup");
  assert.equal(entry?.label, "b/two");
  assert.equal(entry?.item.required, false);
  assert.equal(entry?.item.enabled, enabled);
  assert.deepEqual(lifecycleEntries(list, "hardDeleting"), []);
});

test("節目ごとの場面の名前と段", () => {
  for (const [milestone, scene] of Object.entries(userLifecycleScenes)) {
    assert.equal(scene.name, `user.${milestone}`);
    assert.deepEqual([...scene.stages], ["tx", "afterCommit"]);
  }
});
