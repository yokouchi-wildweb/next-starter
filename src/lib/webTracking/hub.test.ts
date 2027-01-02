// src/lib/webTracking/hub.test.ts
//
// 解析の中心の検査(偽の送り先。ブラウザも業者も不要)。
// - start は許可の後に 1 回だけ、取り消しで stop、再開で resume、区分が違えば巻き込まれない
// - page_view は URL の変化ごとに 1 回、後から許された送り先には今の画面の分が 1 回
// - 最初の画面の trackEvent は預かって page_view の後に送る。許されていない間の事件は捨てる
// - URL に載った鍵は送り先へ渡らず、自分で URL を読む送り先はその画面で止まる
// - 送り先が投げても止まらない
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { WebTracker, WebTrackingCategory } from "./types";

let createWebTrackingHub: typeof import("./hub").createWebTrackingHub;
before(async () => {
  ({ createWebTrackingHub } = await import("./hub"));
});

/** 中心と、許可を手で変える口 */
function setup(allowed: WebTrackingCategory[] = []) {
  const open = new Set(allowed);
  let notify = () => {};
  const hub = createWebTrackingHub({
    isAllowed: (category) => open.has(category),
    subscribe: (listener) => {
      notify = listener;
    },
    title: () => "題名",
    secretParams: () => ["t", "token", "code"],
  });
  return {
    hub,
    allow: (category: WebTrackingCategory) => {
      open.add(category);
      notify();
    },
    revoke: (category: WebTrackingCategory) => {
      open.delete(category);
      notify();
    },
    show: (path: string) => hub.showPage({ path, location: `https://a.test${path}`, documentReferrer: "https://from.test/" }),
  };
}

/** 呼ばれた順を字で残す送り先 */
function tracker(name: string, category: WebTrackingCategory, extra: Partial<WebTracker> = {}): WebTracker & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    name,
    category,
    isConfigured: () => true,
    start: () => void calls.push("start"),
    stop: () => void calls.push("stop"),
    resume: () => void calls.push("resume"),
    pageView: (page) => void calls.push(`page ${page.path}`),
    event: (event) => void calls.push(`event ${event}`),
    ...extra,
  };
}

test("許されるまで何も呼ばれず、許された時に start が 1 回、今の画面の page_view が 1 回", () => {
  const { hub, allow, show } = setup();
  const t = tracker("t", "measurement");
  hub.setTrackers([t]);
  show("/a");
  show("/b");
  hub.event("lost");
  assert.deepEqual(t.calls, []);
  allow("measurement");
  allow("measurement");
  hub.setTrackers([t]);
  assert.deepEqual(t.calls, ["start", "page /b"]);
});

test("page_view は URL の変化ごとに 1 回。同じ URL の知らせは数えず、戻って来た時は数える", () => {
  const { hub, show } = setup(["measurement"]);
  const t = tracker("t", "measurement");
  hub.setTrackers([t]);
  for (const path of ["/a", "/a", "/a?p=2", "/b", "/a"]) show(path);
  assert.deepEqual(t.calls, ["start", "page /a", "page /a?p=2", "page /b", "page /a"]);
});

test("ページの中身: 完全な URL・届ける時の題名・前のページ(最初は document.referrer)", () => {
  const { hub, show } = setup(["measurement"]);
  const pages: unknown[] = [];
  hub.setTrackers([tracker("t", "measurement", { pageView: (page) => void pages.push(page) })]);
  show("/a");
  show("/b");
  assert.deepEqual(pages, [
    { path: "/a", location: "https://a.test/a", referrer: "https://from.test/", title: "題名" },
    { path: "/b", location: "https://a.test/b", referrer: "https://a.test/a", title: "題名" },
  ]);
});

test("取り消すと stop して届かず、再開で resume。見たことのある画面は送り直さず、止まっている間に移った画面は 1 回送る", () => {
  const { hub, allow, revoke, show } = setup(["measurement"]);
  const t = tracker("t", "measurement");
  hub.setTrackers([t]);
  show("/a");
  revoke("measurement");
  hub.event("lost");
  allow("measurement");
  revoke("measurement");
  show("/b");
  show("/c");
  allow("measurement");
  assert.deepEqual(t.calls, ["start", "page /a", "stop", "resume", "stop", "resume", "page /c"]);
});

test("区分が違う送り先は巻き込まれず、trackEvent は measurement だけに届く", () => {
  const { hub, allow, revoke, show } = setup(["measurement", "ads"]);
  const m = tracker("m", "measurement");
  const ads = tracker("ads", "ads");
  const rec = tracker("rec", "recording");
  hub.setTrackers([m, ads, rec]);
  show("/a");
  hub.event("click");
  revoke("ads");
  allow("recording");
  assert.deepEqual(m.calls, ["start", "page /a", "event click"]);
  assert.deepEqual(ads.calls, ["start", "page /a", "stop"]);
  assert.deepEqual(rec.calls, ["start", "page /a"]);
});

test("最初の画面の事件は、一覧と表示のどちらが先でも預かり、page_view の後に順に送る", () => {
  for (const order of ["list", "page"] as const) {
    const { hub, show } = setup(["measurement"]);
    const t = tracker("t", "measurement");
    hub.event("first");
    if (order === "list") hub.setTrackers([t]);
    else show("/a");
    hub.event("second");
    if (order === "list") show("/a");
    else hub.setTrackers([t]);
    hub.event("third");
    assert.deepEqual(t.calls, ["start", "page /a", "event first", "event second", "event third"], order);
  }
});

test("預かった事件も、準備が済んだ時に許されていなければ捨てる。預かりは 50 件まで", () => {
  const closed = setup();
  const t = tracker("t", "measurement");
  closed.hub.event("lost");
  closed.hub.setTrackers([t]);
  closed.show("/a");
  closed.allow("measurement");
  assert.deepEqual(t.calls, ["start", "page /a"]);

  const many = setup(["measurement"]);
  const u = tracker("u", "measurement");
  for (let i = 0; i < 60; i += 1) many.hub.event(`e${i}`);
  many.hub.setTrackers([u]);
  many.show("/a");
  assert.equal(u.calls.filter((call) => call.startsWith("event")).length, 50);
});

test("URL の鍵は start と page_view のどちらにも渡らず、次の画面の前のページにも残らない", () => {
  const { hub, show } = setup(["measurement"]);
  const pages: unknown[] = [];
  const keep = (page: { path: string; location: string; referrer: string }) => void pages.push([page.path, page.location, page.referrer]);
  hub.setTrackers([tracker("t", "measurement", { start: keep, pageView: keep })]);
  hub.showPage({ path: "/password/reset?t=SECRET&a=1", location: "https://a.test/password/reset?t=SECRET&a=1", documentReferrer: "https://a.test/x?token=SECRET" });
  show("/b");
  assert.deepEqual(pages, [
    ["/password/reset?a=1", "https://a.test/password/reset?a=1", "https://a.test/x"],
    ["/password/reset?a=1", "https://a.test/password/reset?a=1", "https://a.test/x"],
    ["/b", "https://a.test/b", "https://a.test/password/reset?a=1"],
  ]);
});

test("自分で URL を読む送り先: 鍵の載った画面では始めず、動いていれば止め、離れたら再開する", () => {
  const { hub, show } = setup(["recording"]);
  const rec = tracker("rec", "recording", { readsUrl: true });
  hub.setTrackers([rec]);
  show("/auth/continue?t=SECRET");
  assert.deepEqual(rec.calls, []);
  show("/a");
  show("/device-approve?code=SECRET");
  show("/b");
  assert.deepEqual(rec.calls, ["start", "page /a", "stop", "resume", "page /b"]);
});

test("自分で URL を読む送り先: document.referrer に鍵が在る間は始めない", () => {
  const { hub } = setup(["recording"]);
  const rec = tracker("rec", "recording", { readsUrl: true });
  hub.setTrackers([rec]);
  hub.showPage({ path: "/a", location: "https://a.test/a", documentReferrer: "https://a.test/password/reset?t=SECRET" });
  assert.deepEqual(rec.calls, []);
});

test("後から許された送り先に初めて届くページの参照元は、最初に開いた時の外の参照元", () => {
  const { hub, allow, show } = setup();
  const seen: string[] = [];
  hub.setTrackers([tracker("t", "measurement", { pageView: (page) => void seen.push(page.referrer) })]);
  show("/a");
  show("/b");
  allow("measurement");
  show("/c");
  assert.deepEqual(seen, ["https://from.test/", "https://a.test/b"]);
});

test("設定の揃わない送り先は呼ばれず、一覧から消えた送り先は止まる", () => {
  const { hub, show } = setup(["measurement"]);
  const none = tracker("none", "measurement", { isConfigured: () => false });
  const t = tracker("t", "measurement");
  hub.setTrackers([none, t]);
  show("/a");
  hub.setTrackers([none]);
  show("/b");
  assert.deepEqual(none.calls, []);
  assert.deepEqual(t.calls, ["start", "page /a", "stop"]);
});

test("送り先が投げても、呼び手とほかの送り先は続く。start で投げた送り先は以後呼ばない", () => {
  const log = mock.method(console, "error", () => {});
  try {
    const { hub, show } = setup(["measurement"]);
    const fail = () => {
      throw new Error("業者の誤り");
    };
    const dead = tracker("dead", "measurement", { start: fail });
    const flaky = tracker("flaky", "measurement", { pageView: fail, event: fail });
    const ok = tracker("ok", "measurement");
    hub.setTrackers([dead, flaky, ok]);
    show("/a");
    hub.event("click");
    assert.deepEqual(dead.calls, []);
    assert.deepEqual(ok.calls, ["start", "page /a", "event click"]);
    assert.equal(log.mock.callCount(), 3);
  } finally {
    log.mock.restore();
  }
});
