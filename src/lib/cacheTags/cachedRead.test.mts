// src/lib/cacheTags/cachedRead.ts・cacheKey.ts のテスト(D126 (4)・D95・D96・D108・D113)。
// 置き場は試しの真似(createCachedReadEngine の store): 待ち・失敗・当たり・同じ鍵の相乗りを決めて動かす。next/cache は差し替える。
// 守ること: 引数の正規化と止め、鍵の長さの上限、置き場の失敗と時間切れの直の読み、本体の例外の投げ直し(本体 1 回)、
// D113 の 5 つの順序(同じ鍵の同時の呼び出し・失敗の後の呼び直し・時間切れの後の遅れた埋め・本体の終わりの後で外側が終わる前に期限・
// 同じ鍵の別の回が別の例外で失敗する)
// 実行: pnpm test src/lib/cacheTags
import assert from "node:assert/strict";
import { test } from "node:test";

import { mock } from "node:test";

mock.module("next/cache", {
  namedExports: { revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} },
});

const { createCachedReadEngine } = await import("./cachedRead.ts");
const { CacheArgError, cacheKeyOf } = await import("./cacheKey.ts");
const { CACHE_MAX_KEY_LENGTH } = await import("./limits.mjs");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const WAIT = 40;
const tagged = { rule: { kind: "tagged" as const, life: "hours" as const }, tags: ["post", "post:1"] };

type StorePlan = { getMs?: number; getThrows?: boolean; setMs?: number };

/** 置き場の真似: 鍵 → 値、同じ鍵の取りこぼしは走っている 1 つに相乗り(Next の process の中の相乗りと同じ形) */
function fakeStore(plan: () => StorePlan = () => ({})) {
  const values = new Map<string, unknown>();
  const pending = new Map<string, Promise<unknown>>();
  const calls: Array<{ name: string; tags: string[] }> = [];
  const store = (engine: { run: (name: string, key: string) => Promise<unknown> }) => async (name: string, _life: unknown, tags: string[], key: string) => {
    calls.push({ name, tags });
    const { getMs = 0, getThrows = false, setMs = 0 } = plan();
    if (getMs) await sleep(getMs);
    if (getThrows) throw new Error("remote handler down");
    const k = `${name}|${key}`;
    if (values.has(k)) return values.get(k);
    let running = pending.get(k);
    if (!running) {
      running = (async () => {
        try {
          const value = await engine.run(name, key);
          if (setMs) await sleep(setMs);
          values.set(k, value);
          return value;
        } finally {
          pending.delete(k);
        }
      })();
      pending.set(k, running);
    }
    return running;
  };
  return { store, values, calls };
}

function setup(plan?: () => StorePlan) {
  const fake = fakeStore(plan);
  const logs: string[] = [];
  const engine = createCachedReadEngine({ store: fake.store, storeWaitMs: WAIT, log: (line) => logs.push(line) });
  return { engine, logs, fake };
}

test("鍵: 鍵の順が違っても同じ文字列、JSON にできない値(関数・Date・クラス・undefined・NaN・循環)は名指して投げる", () => {
  assert.equal(cacheKeyOf([{ b: 1, a: [2, { d: null, c: "x" }] }]), cacheKeyOf([{ a: [2, { c: "x", d: null }], b: 1 }]));
  assert.equal(cacheKeyOf(["a", 1, true, null]), '["a",1,true,null]');
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  for (const [value, pattern] of [
    [() => 1, /args\[0\] に 関数/],
    [new Date(0), /args\[0\] に Date のインスタンス/],
    [new Map(), /Map のインスタンス/],
    [{ x: undefined }, /args\[0\]\.x に undefined/],
    [Number.NaN, /有限の数だけ/],
    [cyclic, /循環/],
  ] as const) {
    assert.throws(() => cacheKeyOf([value]), (error: unknown) => error instanceof CacheArgError && pattern.test((error as Error).message));
  }
});

test("当たり: 2 回目は置き場の値、本体 1 回。ttl はキャッシュタグを置き場に渡さない", async () => {
  const { engine, fake } = setup();
  let runs = 0;
  const read = engine.define("t.hit", async (id: string) => ({ id, run: ++runs }));
  assert.deepEqual(await read(tagged, "1"), { id: "1", run: 1 });
  assert.deepEqual(await read(tagged, "1"), { id: "1", run: 1 });
  assert.equal(runs, 1);
  await read({ rule: { kind: "ttl", life: "minutes" }, tags: ["post"] }, "2");
  assert.deepEqual(fake.calls.map((call) => call.tags), [["post", "post:1"], ["post", "post:1"], []]);
});

test("鍵の長さの上限: 超える呼び出しは置き場を呼ばずに直に読み、記録 1 行", async () => {
  const { engine, logs, fake } = setup();
  const read = engine.define("t.long", async (text: string) => text.length);
  assert.equal(await read(tagged, "x".repeat(CACHE_MAX_KEY_LENGTH)), CACHE_MAX_KEY_LENGTH);
  assert.equal(fake.calls.length, 0);
  assert.match(logs.join("\n"), /"reason":"key-too-long"/);
});

test("置き場の失敗: 記録 1 行 + 直の読み(画面を落とさない、D96)", async () => {
  const { engine, logs } = setup(() => ({ getThrows: true }));
  let runs = 0;
  const read = engine.define("t.down", async () => ++runs);
  assert.equal(await read(tagged), 1);
  assert.equal(runs, 1, "直の読みの 1 回だけ");
  assert.match(logs[0], /"event":"cache read fell back to the database".*"reason":"store-failed".*remote handler down/);
});

test("時間切れの後の遅れた埋め: 置き場の返事が上限を超えたら直に読み、遅れた呼び出しは裏で埋め、次は当たる", async () => {
  let slow = true;
  const { engine, logs } = setup(() => (slow ? { getMs: WAIT * 2 } : {}));
  let runs = 0;
  const read = engine.define("t.late", async () => `v${++runs}`);
  const started = Date.now();
  assert.equal(await read(tagged), "v1", "直の読み");
  assert.ok(Date.now() - started < WAIT * 2, "置き場を待ち切らない");
  assert.match(logs.join("\n"), /"reason":"store-timeout"/);
  await sleep(WAIT * 3);
  assert.equal(runs, 2, "遅れた呼び出しが本体を回して埋めた");
  slow = false;
  assert.equal(await read(tagged), "v2", "埋まった値に当たる");
  assert.equal(runs, 2);
});

test("本体が始まったら切らない: 上限より長い本体でも本体 1 回、直の読みは無い", async () => {
  const { engine, logs } = setup();
  let runs = 0;
  const read = engine.define("t.slowBody", async () => {
    runs += 1;
    await sleep(WAIT * 3);
    return "done";
  });
  assert.equal(await read(tagged), "done");
  assert.equal(runs, 1);
  assert.deepEqual(logs, []);
});

test("本体の終わりの後で外側が終わる前に期限が来る: 置き場への書き込みが遅れても待ち、直に読まない", async () => {
  const { engine, logs } = setup(() => ({ setMs: WAIT * 2 }));
  let runs = 0;
  const read = engine.define("t.slowSet", async () => ++runs);
  assert.equal(await read(tagged), 1);
  assert.equal(runs, 1);
  assert.deepEqual(logs, []);
});

test("本体の例外は投げ直す(redirect・notFound の真似)、本体 1 回で直の読みは無い", async () => {
  const { engine, logs } = setup();
  for (const make of [() => Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" }), () => Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" })]) {
    const error = make();
    let runs = 0;
    const read = engine.define(`t.throw.${error.message}`, async () => {
      runs += 1;
      throw error;
    });
    await assert.rejects(read(tagged), (thrown) => thrown === error);
    assert.equal(runs, 1);
  }
  assert.deepEqual(logs, []);
});

test("同じ鍵の同時の呼び出し: 相乗りした呼び手は同じ値、本体が失敗すれば同じ例外(本体 1 回)", async () => {
  const { engine } = setup();
  let runs = 0;
  const read = engine.define("t.together", async () => {
    runs += 1;
    await sleep(WAIT * 2);
    return runs;
  });
  assert.deepEqual(await Promise.all([read(tagged), read(tagged), read(tagged)]), [1, 1, 1]);
  assert.equal(runs, 1);
  const boom = new Error("boom");
  let failRuns = 0;
  const failing = engine.define("t.togetherFail", async () => {
    failRuns += 1;
    await sleep(WAIT * 2);
    throw boom;
  });
  const results = await Promise.allSettled([failing(tagged), failing(tagged)]);
  assert.deepEqual(results.map((result) => (result.status === "rejected" ? result.reason : null)), [boom, boom]);
  assert.equal(failRuns, 1);
});

test("失敗の後の呼び直し: 前の回の例外を後の呼び手に投げず、新しい回の値を返す", async () => {
  const { engine } = setup();
  let runs = 0;
  const read = engine.define("t.retry", async () => {
    runs += 1;
    if (runs === 1) throw new Error("first fails");
    return "second";
  });
  await assert.rejects(read(tagged), /first fails/);
  assert.equal(await read(tagged), "second");
  assert.equal(runs, 2);
});

test("同じ鍵の別の回が別の例外で失敗する: 呼び手はそれぞれ自分が見た回の例外を受ける", async () => {
  const { engine } = setup();
  const errors = [new Error("gen1"), new Error("gen2")];
  let runs = 0;
  const read = engine.define("t.generations", async () => {
    const error = errors[runs];
    runs += 1;
    await sleep(WAIT * 2);
    throw error;
  });
  // 受け手を先に付ける(1 つ目は 2 つ目を待つ間に失敗する)
  const first = read(tagged).then(() => null, (thrown: unknown) => thrown);
  await sleep(WAIT * 3); // 1 つ目の回が終わってから 2 つ目の呼び手
  const second = read(tagged).then(() => null, (thrown: unknown) => thrown);
  assert.equal(await first, errors[0]);
  assert.equal(await second, errors[1]);
  assert.equal(runs, 2);
});

test("名前: 空の名前と、同じ名前の別の読みは投げる(同じ定義の読み直しは通す)", () => {
  const { engine } = setup();
  assert.throws(() => engine.define("", async () => 1), /name を書いて/);
  const body = async () => 1;
  engine.define("t.name", body);
  engine.define("t.name", body);
  assert.throws(() => engine.define("t.name", async () => 2), /別の読みで定義済み/);
});
