// scripts/structure/cache のテスト(仮の木で全部の cache の宣言 → 決まりの表 src/registry/cacheRuleRegistry.ts: 登録の標準の読み・
// ドメインの手書きの読み・fork の上書き・readsFrom の広げ方・投げる登録・前の形の生成物の消去・問題・check の食い違い・実の木)。
// 実行: pnpm test scripts/structure/cache/cache.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { CACHE_RULE_REGISTRY_FILE, CACHE_RULES_WIRING_FILE, buildCacheRuleTable, cascadesOf, checkCacheRules, generateCacheRules, planCacheRules, renderCacheRuleRegistry } from "./lib.mjs";
import { readCacheWorld } from "../domain/domain/workspace.mjs";

const neon = { singular: "post", dbEngine: "Neon", fields: [{ name: "title" }] };

/** 仮の木を作って fn(root, rows) を走らせ、消す */
function withTree(files, rows, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cache-gen-"));
  try {
    for (const [rel, value] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), typeof value === "string" ? value : JSON.stringify(value));
    }
    return fn(root, rows);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const row = (name, dir = `src/domains/${name}`) => ({ kind: "domains", name, dir, domainJson: true });
const domainJson = (cache) => ({ domainConfigVersion: "2.0", ...(cache ? { cache } : {}) });

// post(post・postComment)・user(user)・tag(tag、fork の上書き)・feed(表の無いドメイン、手書きの読みだけ)
const files = {
  "src/domains/post/domain.json": domainJson({ reads: { ranking: { kind: "tagged", life: "hours", readsFrom: ["user"] }, recent: { kind: "ttl", life: "minutes" } } }),
  "src/domains/post/entities/post/entity.json": { ...neon, cache: { kind: "tagged", life: "hours", readsFrom: ["tag"] } },
  "src/domains/post/entities/postComment/entity.json": { ...neon, singular: "post_comment", cache: { kind: "tagged", life: { revalidate: 60, expire: 600 }, readsFrom: ["post"] } },
  "src/domains/core/user/domain.json": domainJson(),
  "src/domains/core/user/entities/user/entity.json": { ...neon, singular: "user" },
  "src/domains/core/tag/domain.json": domainJson(),
  "src/domains/core/tag/entities/tag/entity.json": { ...neon, singular: "tag", cache: { kind: "tagged", life: "hours" } },
  "src/domains/core/tag/entities/tag/entity.override.ts": 'export const entityOverride = { cache: { kind: "ttl", life: "minutes" } };\n',
  "src/domains/feed/domain.json": domainJson({ reads: { timeline: { kind: "tagged", life: "hours", readsFrom: ["postComment"] } } }),
};
const rows = [row("post"), row("user", "src/domains/core/user"), row("tag", "src/domains/core/tag"), row("feed")];

test("表: 登録の標準の読みは自分が先頭 + readsFrom を広げた登録、手書きの読みは自分のドメインの全部の登録 + readsFrom、ttl は空、fork の上書きが差し替える", () => {
  withTree(files, rows, (root) => {
    const table = buildCacheRuleTable(readCacheWorld(root, rows));
    assert.deepEqual(table.registrations, {
      post: { domain: "post", kind: "tagged", life: "hours", tags: ["post", "tag"] },
      // readsFrom の自分のドメイン名は兄弟の登録へ広がる(自分は先頭に 1 つ)
      postComment: { domain: "post", kind: "tagged", life: { revalidate: 60, expire: 600 }, tags: ["postComment", "post"] },
      // fork の上書き entity.override.ts の cache が丸ごと差し替える
      tag: { domain: "tag", kind: "ttl", life: "minutes", tags: [] },
    });
    assert.deepEqual(table.reads, {
      "feed.timeline": { kind: "tagged", life: "hours", tags: ["postComment"] },
      "post.ranking": { kind: "tagged", life: "hours", tags: ["post", "postComment", "user"] },
      "post.recent": { kind: "ttl", life: "minutes", tags: [] },
    });
    // 投げる登録 = どれかの tagged の読みの tags に名のある登録(tag 自身の読みは ttl だが、post の tagged の読みが tag を読むので入る)
    assert.deepEqual(table.invalidated, ["post", "postComment", "tag", "user"]);
    // 全部の登録 → ドメイン(宣言の無い user も)
    assert.deepEqual(table.owners, { post: "post", postComment: "post", tag: "tag", user: "user" });
  });
});

test("表の tables: SQL の表の名前 → 登録(Neon の全部の登録、registered:false の結びの登録と entity.table も、ロールのプロフィールの登録も同じ読み方)、Firestore の登録は載らない", () => {
  const tree = {
    "src/domains/shop/domain.json": domainJson(),
    "src/domains/shop/entities/order/entity.json": { ...neon, singular: "order", plural: "orders" },
    "src/domains/shop/entities/orderTag/entity.json": { ...neon, singular: "order_tag", table: "order_tag_links", registered: false },
    "src/domains/shop/entities/cart/entity.json": { singular: "cart", dbEngine: "Firestore", fields: [{ name: "items" }] },
    "src/domains/shop/entities/contributorProfile/entity.json": { ...neon, singular: "contributor_profile", plural: "contributor_profiles", profile: { role: "contributor", tags: {} } },
  };
  const shopRows = [row("shop")];
  withTree(tree, shopRows, (root) => {
    const table = buildCacheRuleTable(readCacheWorld(root, shopRows));
    assert.deepEqual(table.tables, { contributor_profiles: "contributorProfile", order_tag_links: "orderTag", orders: "order" });
  });
});

test("cascadesOf: belongsTo の CASCADE・SET_NULL(前の形 onDeleteCascade も)と foreignKeys の onDelete・onUpdate の連鎖を親 → 子(孫まで)に、RESTRICT・NO ACTION・自分への参照は足さない、プロフィールの登録は鍵 profile から user の子", () => {
  const entities = new Map([
    ["user", { table: "users" }],
    ["order", { relations: [{ relationType: "belongsTo", domain: "user", onDelete: "CASCADE" }] }],
    ["orderLine", { foreignKeys: [{ columns: ["order_id"], references: { table: "orders", columns: ["id"] }, onDelete: "CASCADE" }] }],
    ["note", { relations: [{ relationType: "belongsTo", domain: "order", onDelete: "SET_NULL" }, { relationType: "belongsTo", domain: "note", onDelete: "CASCADE" }] }],
    ["legacy", { relations: [{ relationType: "belongsTo", domain: "order", onDeleteCascade: true }] }],
    ["renamed", { foreignKeys: [{ columns: ["user_id"], references: { table: "users", columns: ["id"] }, onUpdate: "CASCADE" }] }],
    ["audit", { relations: [{ relationType: "belongsTo", domain: "user", onDelete: "RESTRICT" }, { relationType: "belongsTo", domain: "order" }] }],
    ["kept", { foreignKeys: [{ columns: ["order_id"], references: { table: "orders", columns: ["id"] }, onDelete: "NO ACTION" }] }],
    // ロールのプロフィールの登録: ユーザーとの結びは宣言に書かず鍵 profile から(users への CASCADE、D376)
    ["contributorProfile", { profile: { role: "contributor", tags: {} } }],
  ]);
  const tables = { users: "user", orders: "order", order_lines: "orderLine" };
  assert.deepEqual(cascadesOf(entities, tables), {
    order: ["legacy", "note", "orderLine"],
    user: ["contributorProfile", "legacy", "note", "order", "orderLine", "renamed"],
  });
});

test("cascadesOf: snake_case で書いた belongsTo の domain も、親の鍵は登録名(表の登録・孫まで同じ鍵でつながる、20261231-210100)", () => {
  const entities = new Map([
    ["floorTable", { table: "floor_tables" }],
    ["visitGroup", { relations: [{ relationType: "belongsTo", domain: "floor_table", onDelete: "CASCADE" }] }],
    ["visit", { relations: [{ relationType: "belongsTo", domain: "visit_group", onDelete: "CASCADE" }] }],
  ]);
  assert.deepEqual(cascadesOf(entities, { floor_tables: "floorTable" }), { floorTable: ["visit", "visitGroup"], visitGroup: ["visit"] });
});

test("描画: 印・型の import・名前順の行、宣言 0 は空の表", () => {
  const text = renderCacheRuleRegistry({
    registrations: { post: { domain: "post", kind: "tagged", life: "hours", tags: ["post", "user"] } },
    reads: { "post.ranking": { kind: "ttl", life: { revalidate: 60, expire: 600 }, tags: [] } },
    invalidated: ["post", "user"],
    owners: { post: "post", user: "user" },
    tables: { posts: "post", users: "user" },
    cascades: { user: ["post"] },
  });
  assert.match(text, /^\/\/ 生成物・編集不可: pnpm generate cache が /);
  assert.match(text, /import type \{ CacheRuleTable \} from "@\/lib\/cacheTags";/);
  assert.match(text, /registrations: \{\n {4}"post": \{ domain: "post", kind: "tagged", life: "hours", tags: \["post", "user"\] \},\n {2}\},/);
  assert.match(text, /reads: \{\n {4}"post\.ranking": \{ kind: "ttl", life: \{ revalidate: 60, expire: 600 \}, tags: \[\] \},\n {2}\},/);
  assert.match(text, /invalidated: \["post", "user"\],/);
  assert.match(text, /owners: \{\n {4}"post": "post",\n {4}"user": "user",\n {2}\},/);
  assert.match(text, /tables: \{\n {4}"posts": "post",\n {4}"users": "user",\n {2}\},/);
  const empty = renderCacheRuleRegistry({ registrations: {}, reads: {}, invalidated: [], owners: {}, tables: {}, cascades: {} });
  assert.match(text, /cascades: \{\n {4}"user": \["post"\],\n {2}\},/);
  assert.match(empty, /registrations: \{\},\n {2}reads: \{\},\n {2}invalidated: \[\],\n {2}owners: \{\},\n {2}tables: \{\},\n {2}cascades: \{\},/);
});

test("plan: 表を書き、前の形の印のある <登録名>CachedReads.ts だけを消す。消した後は消す物 0", () => {
  const generated = "// 生成物・編集不可: pnpm generate cache が x の cache から生成する\n";
  const tree = {
    ...files,
    "src/domains/post/services/server/postCachedReads.ts": generated,
    "src/domains/core/user/services/server/userCachedReads.ts": "// 手書き\n",
  };
  withTree(tree, rows, (root) => {
    const plan = planCacheRules(root, rows);
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.writes.map((write) => write.path), [CACHE_RULE_REGISTRY_FILE, CACHE_RULES_WIRING_FILE]);
    assert.match(plan.writes[1].content, /^\/\/ 生成物・編集不可: pnpm generate cache が [\s\S]*provideCacheRules\(cacheRuleRegistry\);\n$/);
    assert.deepEqual(plan.removes, [path.join("src/domains/post", "services", "server", "postCachedReads.ts")]);
    assert.equal(plan.declared, 6);
    fs.rmSync(path.join(root, plan.removes[0]));
    assert.deepEqual(planCacheRules(root, rows).removes, []);
    assert.ok(fs.existsSync(path.join(root, "src/domains/core/user/services/server/userCachedReads.ts")), "印の無い物は消さない");
  });
});

test("問題: 宣言の誤り・前の形の鍵・廃止した cache.json は何も書かない", () => {
  const bad = { ...files, "src/domains/post/entities/post/entity.json": { ...neon, cache: { mode: "tagged", life: "hours", readsDomains: ["user"] } }, "src/domains/feed/cache.json": {} };
  withTree(bad, rows, (root) => {
    const plan = planCacheRules(root, rows);
    const text = plan.problems.join("\n");
    assert.match(text, /\[post\] cache: 鍵 mode は使えない/);
    assert.match(text, /\[post\] cache: 鍵 readsDomains は使えない/);
    assert.match(text, /\[feed\] src\/domains\/feed\/cache\.json は廃止\(D353\)/);
    assert.deepEqual(plan.writes, []);
  });
});

test("入口: 実の木は宣言 0 で、表は宣言どおり(check が通る)", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
  const checked = checkCacheRules(root);
  assert.equal(checked.ok, true, checked.lines.join("\n"));
  assert.ok(typeof generateCacheRules === "function");
});
