// eslint-rules/hidden-columns.test.mjs
// 秘匿カラムの生 select / returning 検出規則の契約テスト。実行: pnpm test eslint-rules/hidden-columns.test.mjs (node:test)
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { RuleTester } from "eslint";

import plugin, { collectHiddenColumns, parseHiddenColumnDeclarations } from "./hidden-columns.mjs";

test("parseHiddenColumnDeclarations: defineHiddenColumns の宣言を読み取る", () => {
  const source = `
    export const PairedDeviceTable = pgTable("paired_devices", {});
    defineHiddenColumns(PairedDeviceTable, ["tokenHash"]);
    defineHiddenColumns(DevicePairingTable, [
      "codeHash",
      'pendingTokenHash',
    ]);
  `;
  assert.deepEqual(parseHiddenColumnDeclarations(source), {
    PairedDeviceTable: ["tokenHash"],
    DevicePairingTable: ["codeHash", "pendingTokenHash"],
  });
});

test("collectHiddenColumns: domains の地区の entities/<登録名>/drizzle.ts から宣言を集める（pairedDevice・devicePairing を含む。users は秘匿カラムを持たない）", () => {
  const collected = collectHiddenColumns(path.join(import.meta.dirname, ".."));
  assert.ok(collected.PairedDeviceTable?.includes("tokenHash"));
  assert.ok(collected.DevicePairingTable?.includes("codeHash"));
  assert.equal(collected.UserTable, undefined);
});

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module" },
});

const options = [{ hiddenColumns: { DevicePairingTable: ["codeHash"], PairedDeviceTable: ["tokenHash"] } }];

ruleTester.run("hidden-columns/no-raw-select", plugin.rules["no-raw-select"], {
  valid: [
    // 秘匿カラムを含まない明示 select
    { code: "db.select({ id: DevicePairingTable.id, status: DevicePairingTable.status }).from(DevicePairingTable);", options },
    // getPublicColumns で丸ごと取得
    { code: "db.select(getPublicColumns(DevicePairingTable)).from(DevicePairingTable);", options },
    { code: "db.insert(DevicePairingTable).values(v).returning(getPublicColumns(DevicePairingTable));", options },
    // 条件側での参照は対象外
    { code: "db.select({ id: PairedDeviceTable.id }).from(PairedDeviceTable).where(eq(PairedDeviceTable.tokenHash, h));", options },
    // 秘匿カラムを持たないテーブルは丸ごと取得してよい
    { code: "db.select().from(OrderTable);", options },
    { code: "db.insert(OrderTable).values(v).returning();", options },
    { code: "db.update(PairedDeviceTable).set(v).returning({ id: PairedDeviceTable.id });", options },
    { code: "db.select({ ...getTableColumns(OrderTable) }).from(OrderTable);", options },
    // 宣言が無ければ何もしない
    { code: "db.select().from(DevicePairingTable);", options: [{ hiddenColumns: {} }] },
  ],
  invalid: [
    {
      // 一覧 loader の漏洩パターン（入れ子の select オブジェクトも辿る）
      code: "db.select({ id: DevicePairingTable.id, codeHash: DevicePairingTable.codeHash }).from(DevicePairingTable);",
      options,
      errors: [{ messageId: "explicitColumn" }],
    },
    {
      code: "db.select({ user: { id: DevicePairingTable.id, pw: DevicePairingTable.codeHash } }).from(DevicePairingTable);",
      options,
      errors: [{ messageId: "explicitColumn" }],
    },
    {
      code: "db.update(DevicePairingTable).set(v).returning({ pw: DevicePairingTable.codeHash });",
      options,
      errors: [{ messageId: "explicitColumn" }],
    },
    {
      code: "db.select({ ...getTableColumns(DevicePairingTable), extra: sql`1` }).from(DevicePairingTable);",
      options,
      errors: [{ messageId: "spreadColumns" }],
    },
    {
      code: "db.select(getTableColumns(DevicePairingTable)).from(DevicePairingTable);",
      options,
      errors: [{ messageId: "spreadColumns" }],
    },
    {
      code: "db.select().from(DevicePairingTable).where(eq(DevicePairingTable.id, id));",
      options,
      errors: [{ messageId: "fullRow" }],
    },
    {
      code: "db.selectDistinct().from(PairedDeviceTable);",
      options,
      errors: [{ messageId: "fullRow" }],
    },
    {
      code: "(tx ?? db).insert(DevicePairingTable).values(v).returning();",
      options,
      errors: [{ messageId: "fullRow" }],
    },
    {
      code: "db.update(PairedDeviceTable).set(v).where(eq(PairedDeviceTable.id, id)).returning();",
      options,
      errors: [{ messageId: "fullRow" }],
    },
    {
      code: "db.delete(DevicePairingTable).where(eq(DevicePairingTable.id, id)).returning();",
      options,
      errors: [{ messageId: "fullRow" }],
    },
  ],
});
