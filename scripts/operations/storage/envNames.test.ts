// scripts/operations/storage/envNames.test.ts — pnpm test scripts/operations/storage
// 用意した保存先を env の名前へ届ける部品(./lib.envNames.ts): 公開 URL の組み立て・空だけ書く・食い違い・本番の入口へ渡す形。GCS にもファイルにも触らない

import assert from "node:assert/strict";
import { test } from "node:test";

import { planStorageEnv, productionLines, publicBaseUrlOf } from "./lib.envNames";

const buckets = { pub: "p-pub", priv: "p-priv" };
const URL_NAME = "NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL";
const ALL = [["STORAGE_PUBLIC_BUCKET", "p-pub"], ["STORAGE_PRIVATE_BUCKET", "p-priv"], [URL_NAME, "https://storage.googleapis.com/p-pub"]];

test("publicBaseUrlOf: 接頭辞の前後の / を揃え、末尾に / を付けない", () => {
  assert.equal(publicBaseUrlOf("b"), "https://storage.googleapis.com/b");
  for (const prefix of ["app/x", "/app/x/", " app/x/ "]) assert.equal(publicBaseUrlOf("b", prefix), "https://storage.googleapis.com/b/app/x");
  assert.equal(publicBaseUrlOf("b", "/"), "https://storage.googleapis.com/b");
});

test("planStorageEnv: 空か無い名前だけ書き、値の入った名前は書かない", () => {
  assert.deepEqual(planStorageEnv({ STORAGE_PUBLIC_BUCKET: " " }, buckets), { write: ALL, notes: [] });
  assert.deepEqual(planStorageEnv({ ...Object.fromEntries(ALL), [URL_NAME]: "https://cdn.example.test" }, buckets), { write: [], notes: [] }, "別の配信元は変えない");
  assert.deepEqual(planStorageEnv({ STORAGE_PUBLIC_PREFIX: "/app/" }, buckets).write[2], [URL_NAME, "https://storage.googleapis.com/p-pub/app"]);
});

test("planStorageEnv: 公開バケットが食い違えば公開 URL も書かない。非公開だけの食い違いなら書く", () => {
  const pub = planStorageEnv({ STORAGE_PUBLIC_BUCKET: "other" }, buckets);
  assert.deepEqual(pub.write, [ALL[1]]);
  assert.equal(pub.notes.length, 2);
  const priv = planStorageEnv({ STORAGE_PRIVATE_BUCKET: "other" }, buckets);
  assert.deepEqual([priv.write, priv.notes.length], [[ALL[0], ALL[2]], 1]);
});

test("productionLines: つないだリポは Vercel に無い名前だけを env-add へ、つないでいなければ env-production へ。全部あれば出さない", () => {
  const linked = productionLines({ values: {}, buckets, vercel: { names: new Set(["STORAGE_PRIVATE_BUCKET"]) } }).join("\n");
  assert.match(linked, /pnpm ops vercel env-add STORAGE_PUBLIC_BUCKET NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL production --value-file=/);
  assert.doesNotMatch(linked, /STORAGE_PRIVATE_BUCKET/);
  const alone = productionLines({ values: {}, buckets, vercel: null }).join("\n");
  assert.match(alone, /pnpm ops setup env-production STORAGE_PUBLIC_BUCKET STORAGE_PRIVATE_BUCKET NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL --value-file=/);
  const one = productionLines({ values: { STORAGE_PUBLIC_BUCKET: "p-pub", STORAGE_PRIVATE_BUCKET: "p-priv" }, buckets, vercel: null }).join("\n");
  assert.match(one, /値（= の後）だけ.*env-production NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL --value-file=/);
  assert.deepEqual(productionLines({ values: {}, buckets, vercel: { names: new Set(ALL.map(([name]) => name)) } }), []);
  assert.deepEqual(productionLines({ values: Object.fromEntries(ALL), buckets, vercel: { unread: "未ログイン" } }), [], "手元に揃っていれば読めなくても出さない");
});

test("productionLines: 名前を読めなければ渡す形を出さず理由。公開バケットか接頭辞が Vercel にだけあれば公開 URL は出さない(値を読めない)", () => {
  const unread = productionLines({ values: {}, buckets, vercel: { unread: "未ログイン" } });
  assert.deepEqual([unread.length, /未ログイン/.test(unread[0]), /--value-file/.test(unread[0])], [1, true, false]);
  for (const name of ["STORAGE_PUBLIC_BUCKET", "STORAGE_PUBLIC_PREFIX"]) {
    const text = productionLines({ values: {}, buckets, vercel: { names: new Set([name]) } }).join("\n");
    assert.match(text, new RegExp(`${name} は Vercel にだけあり`));
    assert.doesNotMatch(text, /BASE_URL=/);
  }
});
