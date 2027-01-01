// 決済の SDK のスクリプトの読み込み(./loadSdkScript.ts)の検査(jsdom。外へは読みに行かない)
// 実行: pnpm test src/domains/core/purchaseRequest/services/client/sdkLaunchers/loadSdkScript.test.ts
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import { createSharedLoad } from "@/utils/sharedLoad";

import { loadSdkScript } from "./loadSdkScript";

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
after(() => dom.window.close());

let ready = false;
const sdk = { src: "https://sdk.example/x.js", isReady: () => ready, failure: "読めない" };
const scripts = () => document.head.querySelectorAll("script");
const fire = (type: "load" | "error") => scripts()[0]!.dispatchEvent(new dom.window.Event(type));

beforeEach(() => {
  ready = false;
  document.head.innerHTML = "";
});

test("読めて入口があれば成功。既に使えるなら足さない", async () => {
  const loading = loadSdkScript(sdk);
  assert.equal(scripts()[0]!.src, sdk.src);
  ready = true;
  fire("load");
  await loading;
  await loadSdkScript(sdk);
  assert.equal(scripts().length, 1);
});

test("読み込みの失敗も、入口の無い成功も失敗。足した要素は残らない", async () => {
  for (const type of ["error", "load"] as const) {
    const loading = loadSdkScript(sdk);
    fire(type);
    await assert.rejects(loading, /読めない/);
    assert.equal(scripts().length, 0);
  }
});

test("createSharedLoad で包むと、同時の 2 回で要素は 1 つ。失敗の後は読み直し、成功の後は足さない", async () => {
  const load = createSharedLoad(() => loadSdkScript(sdk));
  const first = Promise.allSettled([load(), load()]);
  assert.equal(scripts().length, 1);
  fire("error");
  assert.deepEqual((await first).map((r) => r.status), ["rejected", "rejected"]);

  const second = Promise.all([load(), load()]);
  assert.equal(scripts().length, 1);
  ready = true;
  fire("load");
  await second;
  await load();
  assert.equal(scripts().length, 1);
});
