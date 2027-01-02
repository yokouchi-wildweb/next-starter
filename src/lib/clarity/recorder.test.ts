// src/lib/clarity/recorder.test.ts
// Clarity の項目の検査(jsdom。script は読み込まず、積まれた命令を見る): 読み込み・止める(少し後にもう 1 回)・再開でその 1 回を取り消す・業者の設定に伏せる名前を足す
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "https://a.test/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;

let tracker: typeof import("./plugs/webTrackers/clarity").tracker;
before(async () => {
  const { clarityConfig } = await import("./config");
  clarityConfig.projectId = "abc";
  ({ tracker } = await import("./plugs/webTrackers/clarity"));
});
after(() => dom.window.close());

test("読み込みは start の時だけ。止めると 2 回 stop、すぐ再開すれば 2 回目は来ない", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    assert.equal(dom.window.document.querySelectorAll("script").length, 0);
    tracker.start({ path: "/", location: "https://a.test/", title: "", referrer: "" }, { secretParams: ["t", "mykey"] });
    assert.equal(dom.window.document.querySelector("script")?.src, "https://www.clarity.ms/tag/abc");
    const queue = () => ((dom.window as unknown as { clarity: { q?: unknown[][] } }).clarity.q ?? []).map(([command]) => command);
    tracker.stop();
    mock.timers.tick(600);
    assert.deepEqual(queue(), ["stop", "stop"]);
    tracker.stop();
    tracker.resume();
    mock.timers.tick(600);
    assert.deepEqual(queue(), ["stop", "stop", "stop", "start"]);

    // 業者の script が積む start の設定にだけ、伏せる名前を足す(業者の側の名前は残す)。再開の start は触らない
    const clarity = (dom.window as unknown as { clarity: ((...args: unknown[]) => void) & { q: unknown[][] } }).clarity;
    clarity("start", { projectId: "abc", drop: ["console", "t"] });
    clarity("start", { projectId: "abc" });
    assert.deepEqual(clarity.q.slice(3), [
      ["start"],
      ["start", { projectId: "abc", drop: ["console", "t", "mykey"] }],
      ["start", { projectId: "abc", drop: ["t", "mykey"] }],
    ]);
  } finally {
    mock.timers.reset();
  }
});

test("URL を自分で読む送り先として、画面の録画の区分に入っている", () => {
  assert.equal(tracker.category, "recording");
  assert.equal(tracker.readsUrl, true);
});
