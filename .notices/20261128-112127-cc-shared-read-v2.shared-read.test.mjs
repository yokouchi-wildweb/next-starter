// .notices/20261128-112127-cc-shared-read-v2.shared-read.test.mjs — 区切り cc-shared-read-v2 の移し替えの道具の試し(仮の木): 書き換え 7 つ・止まる一覧・--apply の後の 2 回目 0・上流の lib と生成物と core は見ない
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { run, writeTargetsOf } from "./20261128-112127-cc-shared-read-v2.shared-read.mjs";

const REGISTRY = `// 生成物・編集不可: pnpm generate cache が …
export const cacheRuleRegistry = {
  registrations: {},
  tables: {
    "orders": "order",
    "order_lines": "orderLine",
  },
  cascades: {},
};
`;

const files = {
  "src/registry/cacheRuleRegistry.ts": REGISTRY,
  "src/lib/CATALOG.md": "# catalog\n\n## next-starter\n\n- src/lib/crud — upstream\n\n## fork\n\n- src/lib/mine — fork\n",
  "src/lib/crud/x.ts": 'await db.execute(sql`delete from orders`);\n',
  "src/domains/core/user/services/server/x.ts": 'await db.execute(sql`delete from orders`);\n',
  "src/domains/shop/domain.json": JSON.stringify({ domainConfigVersion: "2.0", cache: { reads: { ranking: { mode: "tagged", life: "hours", readsDomains: ["user"] } } } }, null, 2) + "\n",
  "src/domains/shop/entities/order/entity.json": JSON.stringify({ singular: "order", cache: { mode: "ttl", life: "minutes" } }, null, 2) + "\n",
  "src/domains/shop/entities/orderLine/entity.json": JSON.stringify({ singular: "order_line", cache: { kind: "tagged", life: "hours", get: true } }, null, 2) + "\n",
  "src/domains/shop/entities/orderLine/entity.override.ts": 'export const entityOverride = { cache: { mode: "ttl", life: "minutes", readsDomains: ["user"] } };\n',
  "src/domains/shop/services/server/orderBase.ts": [
    'import { createCrudService } from "@/lib/crud/server";',
    'export const orderBase = createCrudService(OrderTable, { cacheTags: { domain: "order" } });',
    "",
  ].join("\n"),
  "src/domains/shop/services/server/orderLineBase.ts": [
    'import { createCrudService } from "@/lib/crud/server";',
    "export const orderLineBase = createCrudService(OrderLineTable, { useSoftDelete: true, cacheTags: { domain: \"orderLine\" } });",
    "",
  ].join("\n"),
  "src/domains/shop/services/server/helpers.ts": [
    'import { db, type TransactionClient } from "@/lib/drizzle";',
    'import { cacheRowsTagOf, cacheTagOf, markCacheTags } from "@/lib/cacheTags/server";',
    'import { orderCachedReads } from "../services/server/orderCachedReads";',
    'export const other = createCrudService(T, { idType: "uuid" });',
    "export async function write(tx: TransactionClient, id: string) {",
    "  await tx.execute(sql`UPDATE orders SET status = 'x' WHERE id = ${id}`);",
    "  await db.execute<{ n: number }>(sql`with d as (delete from order_lines where id = ${id} returning 1) select count(*) as n from d`);",
    "  await db.execute(sql`select * from orders for update`);",
    "  await db.execute(sql`insert into orders (id) values (${id}) on conflict (id) do update set id = excluded.id`);",
    "  await db.execute(sql`delete from ${Table}`);",
    "  await db.execute(sql`delete from audit_logs`);",
    "  await db.execute(sql`update orders set a = 1; delete from order_lines`);",
    "  await db.execute(sql`call refresh_orders()`);",
    '  markCacheTags(cacheTagOf("order"), cacheTagOf("order", id));',
    '  markCacheTags(cacheTagOf("order"), cacheRowsTagOf("order"));',
    '  markCacheTags(cacheTagOf("order"));',
    '  markCacheTags(cacheTagOf("order"), cacheTagOf("user", id));',
    '  markCacheTags("order", [id]);',
    "  withAnalyticsCache(\"x\", () => 1);",
    "}",
    "",
  ].join("\n"),
  "scripts/tasks/dyn.ts": [
    "export async function run() {",
    '  const { db } = await import("@/lib/drizzle");',
    "  await db.execute(sql`delete from orders`);",
    "}",
    "",
  ].join("\n"),
  "tests/mock.test.ts": [
    'mock.module("@/lib/drizzle", { namedExports: { db: fakeDb } });',
    "// eslint-disable-next-line use-cache/remote-only-generated",
    "",
  ].join("\n"),
  "src/domains/shop/services/server/generated.ts": "// 生成物・編集不可: x\nawait db.execute(sql`delete from orders`);\n",
  "src/domains/legacy/cache.json": "{}\n",
  "src/domains/shop/services/server/spreadBase.ts": 'export const spreadBase = createCrudService(T, { ...baseOptions, sortOrderColumn });\nconst n = Number("1").valueOf();\n',
  "src/domains/shop/entities/spread/entity.json": JSON.stringify({ singular: "spread" }, null, 2) + "\n",
  "src/domains/_template/services/server/__domain__Base.ts": "export const __domain__Base = createCrudService(T, { idType: \"uuid\" });\n",
};

function withTree(fn) {
  const root = mkdtempSync(path.join(tmpdir(), "shared-read-"));
  try {
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), text);
    }
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const read = (root, rel) => readFileSync(path.join(root, rel), "utf8");

test("writeTargetsOf: 書く表(文の頭・WITH の中・TRUNCATE の一覧)、書き込みでない update の語、CALL・DO、式の表", () => {
  assert.deepEqual(writeTargetsOf("UPDATE orders SET a = 1"), { call: false, targets: ["orders"] });
  assert.deepEqual(writeTargetsOf("with d as (delete from public.order_lines returning 1) select 1"), { call: false, targets: ["order_lines"] });
  assert.deepEqual(writeTargetsOf('truncate table "orders", order_lines cascade'), { call: false, targets: ["orders", "order_lines"] });
  assert.equal(writeTargetsOf("select * from orders for update skip locked"), null);
  assert.equal(writeTargetsOf("create table x (a int references y on delete cascade on update cascade)"), null);
  assert.equal(writeTargetsOf("select 'insert into orders' as text"), null);
  assert.deepEqual(writeTargetsOf("insert into orders (id) values (1) on conflict do update set id = 1"), { call: false, targets: ["orders"] });
  assert.deepEqual(writeTargetsOf("call f()"), { call: true, targets: [] });
  assert.deepEqual(writeTargetsOf("delete from \u0000 where id = \u0000"), { call: false, targets: ["\u0000"] });
  // DDL の関数の本文の INSERT は書き込みでない(trigger の関数を作る文)。DDL でない文の $$ の中の語も読まない
  assert.equal(writeTargetsOf("CREATE OR REPLACE FUNCTION f() RETURNS TRIGGER AS $$ BEGIN INSERT INTO orders (id) VALUES (NEW.id); RETURN NEW; END; $$ LANGUAGE plpgsql"), null);
  assert.equal(writeTargetsOf("drop trigger if exists t on orders"), null);
  assert.equal(writeTargetsOf("select $body$ delete from orders $body$ as text"), null);
});

test("dry-run: 書かずに書き換えと止まる一覧を出す。上流の lib・core・生成物は見ない", () =>
  withTree((root) => {
    const { changes, stops } = run({ root });
    assert.equal(read(root, "src/domains/shop/services/server/orderBase.ts"), files["src/domains/shop/services/server/orderBase.ts"], "dry-run は書かない");
    const changed = new Set(changes.map((c) => c.file));
    for (const rel of [
      "src/lib/crud/x.ts",
      "src/domains/core/user/services/server/x.ts",
      "src/domains/shop/services/server/generated.ts",
      "src/domains/_template/services/server/__domain__Base.ts",
      // 展開のある options は registration を足さず止めもしない・組み込みの名前(valueOf)を前の口と読まない
      "src/domains/shop/services/server/spreadBase.ts",
    ]) {
      assert.ok(!changed.has(rel) && !stops.some((s) => s.file === rel), rel);
    }
    const stopText = stops.map((s) => `${s.file}:${s.what}`).join("\n");
    for (const expected of [
      /helpers\.ts:createCrudService に registration が無く/,
      /helpers\.ts:execute の書き込みの表が \$\{…\} の式/,
      /helpers\.ts:execute の書き込みの表 audit_logs が表 → 登録に無い/,
      /helpers\.ts:execute の書き込みが 2 つ以上の登録\(order, orderLine\)/,
      /helpers\.ts:書く関数の CALL・DO/,
      /helpers\.ts:markCacheTags の素のキャッシュタグを 1 つの登録に直せない/,
      /helpers\.ts:前の形の生成物 \.\.\/services\/server\/orderCachedReads の import/,
      /helpers\.ts:前の口 withAnalyticsCache の呼び出し/,
      /dyn\.ts:execute の書き込み\(@\/lib\/drizzle の静的な import が無いファイル\)/,
      /orderLine\/entity\.json:cache の get は前の形/,
      /legacy\/cache\.json:廃止した cache\.json/,
    ]) {
      assert.match(stopText, expected);
    }
  }));

test("--apply: 7 つの書き換え、2 回目は書き換え 0", () =>
  withTree((root) => {
    run({ root, apply: true });
    assert.equal(read(root, "src/domains/shop/services/server/orderBase.ts").split("\n")[1], 'export const orderBase = createCrudService(OrderTable, { registration: "order" });');
    assert.equal(read(root, "src/domains/shop/services/server/orderLineBase.ts").split("\n")[1], 'export const orderLineBase = createCrudService(OrderLineTable, { registration: "orderLine", useSoftDelete: true });');
    const helpers = read(root, "src/domains/shop/services/server/helpers.ts");
    assert.match(helpers, /^import \{ executeWrite, db, type TransactionClient \} from "@\/lib\/drizzle";/);
    assert.match(helpers, /await executeWrite\(tx, sql`UPDATE orders SET status = 'x' WHERE id = \$\{id\}`, \{ registration: "order" \}\);/);
    assert.match(helpers, /await executeWrite<\{ n: number \}>\(db, sql`with d as \(delete from order_lines/);
    assert.match(helpers, /\{ registration: "orderLine" \}\);/);
    assert.match(helpers, /await db\.execute\(sql`select \* from orders for update`\);/, "書かない execute はそのまま");
    assert.match(helpers, /executeWrite\(db, sql`insert into orders \(id\) values \(\$\{id\}\) on conflict \(id\) do update set id = excluded\.id`, \{ registration: "order" \}\)/);
    assert.match(helpers, /markCacheTags\("order", \[id\]\);\n {2}markCacheTags\("order"\);\n {2}markCacheTags\("order", \[\]\);/);
    assert.match(helpers, /markCacheTags\(cacheTagOf\("order"\), cacheTagOf\("user", id\)\);/, "混ざる物はそのまま");
    assert.equal(read(root, "tests/mock.test.ts"), 'mock.module("@/lib/drizzle", { namedExports: { executeWrite: async () => [], db: fakeDb } });\n// eslint-disable-next-line use-cache/remote-only-in-lib\n');
    assert.deepEqual(JSON.parse(read(root, "src/domains/shop/entities/order/entity.json")).cache, { kind: "ttl", life: "minutes" });
    assert.deepEqual(JSON.parse(read(root, "src/domains/shop/domain.json")).cache.reads.ranking, { kind: "tagged", life: "hours", readsFrom: ["user"] });
    assert.equal(read(root, "src/domains/shop/entities/orderLine/entity.override.ts"), 'export const entityOverride = { cache: { kind: "ttl", life: "minutes", readsFrom: ["user"] } };\n');
    const second = run({ root });
    assert.deepEqual(second.changes, [], "2 回目は書き換え 0");
  }));
