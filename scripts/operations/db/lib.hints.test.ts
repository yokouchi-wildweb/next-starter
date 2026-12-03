// scripts/operations/db/lib.hints.test.ts — pnpm test scripts/operations/db/lib.hints.test.ts
// pnpm db:push --hints の答えの表(D504): 答えのある問いはここで決め、無い問いだけ元の resolver(端末の問い)へ渡す(DB には繋がない)

import assert from "node:assert/strict";
import { test } from "node:test";

import { formatPendingPrompt } from "./lib.pendingPrompt";
import { hintExample, hintResolvers, parseHints, type Resolver } from "./lib.hints";

/** 元の resolver の代わり: 渡された物を記録し、問わずに「全部作成・全部消す」で返す */
const fakeResolver = (calls: unknown[]): Resolver => async (input) => {
  calls.push(input);
  return { ...input, created: input.created, deleted: input.deleted, renamed: [], moved: [] };
};

const col = (name: string) => ({ name, type: "text" });

test("parseHints: 1.0 と同じ形を読み、崩れ・confirm_data_loss は理由の 1 行で断る", () => {
  const hints = parseHints(
    '[{"type":"create","kind":"column","entity":["public","t","label"]},{"type":"rename","kind":"table","from":["public","a"],"to":["public","b"]}]',
    "inline",
  );
  assert.equal(hints.length, 2);
  assert.throws(() => parseHints("{", "inline"), /JSON として読めません/);
  assert.throws(() => parseHints('{"type":"create"}', "inline"), /配列で書く/);
  assert.throws(() => parseHints('[{"type":"create","kind":"column","entity":["t","label"]}]', "x.json"), /長さ 3/);
  assert.throws(() => parseHints('[{"type":"confirm_data_loss","kind":"column","entity":["public","t","c"]}]', "inline"), /--force/);
  assert.throws(() => parseHints('[{"type":"create","kind":"index","entity":["public","t","i"]}]', "inline"), /kind は/);
});

test("列: create の答えは作成、rename の答えは改名、答えの無い物だけ元の resolver へ", async () => {
  const calls: Array<{ created: { name: string }[]; deleted: { name: string }[] }> = [];
  const { wrap, unused } = hintResolvers(
    parseHints(
      JSON.stringify([
        { type: "create", kind: "column", entity: ["public", "events", "label"] },
        { type: "rename", kind: "column", from: ["public", "events", "old_name"], to: ["public", "events", "new_name"] },
      ]),
      "inline",
    ),
    () => {},
  );
  const resolver = wrap("column", fakeResolver(calls as unknown[]));
  const out = await resolver({
    tableName: "events",
    schema: "",
    created: [col("label"), col("new_name"), col("other")],
    deleted: [col("old_name"), col("text_version")],
  });
  assert.deepEqual(out.created.map((c) => c.name), ["label", "other"]);
  assert.deepEqual(out.renamed.map((r) => [r.from.name, r.to.name]), [["old_name", "new_name"]]);
  assert.deepEqual(out.deleted.map((c) => c.name), ["text_version"]);
  // 元の resolver には答えの無い列(other)と、改名元を除いた消える側だけ
  assert.deepEqual(calls[0].created.map((c) => c.name), ["other"]);
  assert.deepEqual(calls[0].deleted.map((c) => c.name), ["text_version"]);
  assert.deepEqual(unused(), []);
});

test("表: 改名と移動を drizzle-kit と同じに分け、改名元が消える側に無ければ断る。当たらなかった答えは unused", async () => {
  const { wrap, unused } = hintResolvers(
    parseHints(
      JSON.stringify([
        { type: "rename", kind: "table", from: ["public", "a"], to: ["app", "b"] },
        { type: "create", kind: "table", entity: ["public", "never_asked"] },
      ]),
      "inline",
    ),
    () => {},
  );
  const resolver = wrap("table", fakeResolver([]));
  const out = await resolver({ created: [{ name: "b", schema: "app" }], deleted: [{ name: "a", schema: "" }] });
  assert.deepEqual(out.renamed.map((r) => [r.from.name, r.to.name]), [["a", "b"]]);
  assert.deepEqual(out.moved, [{ name: "a", schemaFrom: "public", schemaTo: "app" }]);
  assert.equal(unused().length, 1);
  await assert.rejects(resolver({ created: [{ name: "b", schema: "app" }], deleted: [] }), /改名元 public\.a は DB から消える側にありません/);
});

test("答えの種類に無い resolver(ind_policy)と答えの無い問いはそのまま元の resolver", async () => {
  const calls: unknown[] = [];
  const base = fakeResolver(calls);
  const { wrap } = hintResolvers([], () => {});
  assert.equal(wrap("ind_policy", base), base);
  await wrap("column", base)({ tableName: "t", created: [col("x")], deleted: [col("y")] });
  assert.equal(calls.length, 1);
});

test("止まりの説明に --hints の例(作成、改名元が 1 つなら改名も)", () => {
  assert.match(hintExample("column", ["public", "t", "label"], ["public", "t", "text_version"]), /"type":"rename"/);
  const text = formatPendingPrompt({ entity: "column", name: "label", table: "events", renameFrom: ["text_version"] }, [], "push");
  assert.match(text, /pnpm db:push -- --hints '\[\{"type":"create","kind":"column","entity":\["public","events","label"\]\}\]'/);
  assert.match(text, /"from":\["public","events","text_version"\]/);
});
