// src/lib/webTracking/hub.test.ts
//
// 解析の中心の検査(偽の送り先。ブラウザも業者も不要)。
// - start は許可の後に 1 回だけ、取り消しで stop、再開で resume、区分が違えば巻き込まれない
// - page_view は URL の変化ごとに 1 回、後から許された送り先には今の画面の分が 1 回
// - 最初の画面の trackEvent は預かって page_view の後に送る。許されていない間の事件は捨てる
// - URL に載った鍵は送り先へ渡らず、自分で URL を読む送り先はその画面で止まる
// - 題名が空の間は page_view を待たせ、後の物は起きた順に並ぶ。移動・画面を閉じる時・2 秒では待たない(偽の時計)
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
  const pending = new Set<WebTrackingCategory>();
  let notify = () => {};
  let leave = () => {};
  let title = "題名";
  const titleListeners = new Set<() => void>();
  let current = { path: "/a", location: "https://a.test/a", documentReferrer: "https://from.test/" };
  const hub = createWebTrackingHub({
    currentPage: () => current,
    isAllowed: (category) => open.has(category),
    isPending: (category) => pending.has(category),
    subscribe: (listener) => {
      notify = listener;
    },
    title: () => title,
    watchTitle: (listener) => {
      titleListeners.add(listener);
      return () => void titleListeners.delete(listener);
    },
    onLeave: (listener) => {
      leave = listener;
    },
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
    /** URL だけを変える(根の部品の効果がまだ走っていない時) */
    move: (path: string, documentReferrer = "https://from.test/") => {
      current = { path, location: `https://a.test${path}`, documentReferrer };
    },
    show: (path: string, documentReferrer = "https://from.test/") => {
      current = { path, location: `https://a.test${path}`, documentReferrer };
      hub.showPage();
    },
    /** 題名を変えて知らせる */
    setTitle: (next: string) => {
      title = next;
      for (const listener of [...titleListeners]) listener();
    },
    watching: () => titleListeners.size,
    leave: () => leave(),
    /** 同意の回答待ちにする・回答する */
    ask: (category: WebTrackingCategory) => void pending.add(category),
    answer: (category: WebTrackingCategory, granted: boolean) => {
      pending.delete(category);
      if (granted) open.add(category);
      notify();
    },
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
  show("/password/reset?t=SECRET&a=1", "https://a.test/x?token=SECRET");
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

test("start に鍵の引数の名前(設定の全部)が渡る", () => {
  const { hub, show } = setup(["recording"]);
  const given: unknown[] = [];
  hub.setTrackers([tracker("rec", "recording", { start: (_page, options) => void given.push(options) })]);
  show("/a");
  assert.deepEqual(given, [{ secretParams: ["t", "token", "code"] }]);
});

test("自分で URL を読む送り先: document.referrer に鍵が在る間は始めない", () => {
  const { hub, show } = setup(["recording"]);
  const rec = tracker("rec", "recording", { readsUrl: true });
  hub.setTrackers([rec]);
  show("/a", "https://a.test/password/reset?t=SECRET");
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

test("移動の直後、根の部品より先に出た事件も、新しい画面の page_view の後に届く。後から来る知らせで page_view は増えない", () => {
  const { hub, move, show } = setup(["measurement"]);
  const t = tracker("t", "measurement");
  hub.setTrackers([t]);
  show("/a");
  move("/b");
  hub.event("view_b");
  show("/b");
  assert.deepEqual(t.calls, ["start", "page /a", "page /b", "event view_b"]);
});

test("whenAllowed: 許されていれば今送る。移動の直後なら page_view が先で、新しい画面を渡す", () => {
  const { hub, move, show } = setup(["ads"]);
  const t = tracker("ads", "ads");
  hub.setTrackers([t]);
  show("/a");
  move("/b");
  hub.whenAllowed("ads", { send: (page) => void t.calls.push(`send ${page.location} ${page.referrer}`) });
  assert.deepEqual(t.calls, ["start", "page /a", "page /b", "send https://a.test/b https://a.test/a"]);
});

test("whenAllowed: 送り先の準備の前に頼んだ物は、準備の後に 1 回送る", () => {
  const { hub, show } = setup(["ads"]);
  const t = tracker("ads", "ads");
  hub.whenAllowed("ads", { send: () => void t.calls.push("send") });
  assert.deepEqual(t.calls, []);
  hub.setTrackers([t]);
  show("/a");
  hub.setTrackers([t]);
  assert.deepEqual(t.calls, ["start", "page /a", "send"]);
});

test("whenAllowed: 回答待ちの間は預かり、許されたら 1 回だけ、頼んだ時の画面(鍵は消した形)で送る", () => {
  const { hub, show, ask, answer } = setup();
  const t = tracker("ads", "ads");
  ask("ads");
  hub.setTrackers([t]);
  show("/a");
  show("/done?id=1&t=SECRET");
  hub.whenAllowed("ads", { send: (page) => void t.calls.push(`send ${page.location} ${page.referrer}`), drop: () => void t.calls.push("drop") });
  show("/c");
  assert.deepEqual(t.calls, []);
  answer("ads", true);
  show("/d");
  assert.deepEqual(t.calls, ["start", "page /c", "send https://a.test/done?id=1 https://a.test/a", "page /d"]);
});

test("whenAllowed: 断られた・送らない区分は捨て、後で許されても送らない。預かりは 50 件まで", () => {
  const { hub, show, ask, answer, allow } = setup();
  const calls: string[] = [];
  const task = (name: string) => ({ send: () => void calls.push(`send ${name}`), drop: () => void calls.push(`drop ${name}`) });
  hub.setTrackers([]);
  show("/a");
  hub.whenAllowed("ads", task("off"));
  ask("ads");
  hub.whenAllowed("ads", task("asked"));
  assert.deepEqual(calls, ["drop off"]);
  answer("ads", false);
  allow("ads");
  assert.deepEqual(calls, ["drop off", "drop asked"]);

  const many = setup();
  many.ask("ads");
  many.hub.setTrackers([]);
  many.show("/a");
  let dropped = 0;
  for (let i = 0; i < 52; i += 1) many.hub.whenAllowed("ads", { send: () => {}, drop: () => void (dropped += 1) });
  assert.equal(dropped, 2);
});

/** 題名と URL も字に残す計測の送り先 */
function titled(name: string, category: WebTrackingCategory = "measurement") {
  const t = tracker(name, category);
  t.pageView = (page) => void t.calls.push(`page ${page.path} [${page.title}]`);
  return t;
}

/** 題名の待ちの検査の初め: /a を見終わり、題名の無い /b へ移った所 */
function movedWithoutTitle(t: ReturnType<typeof tracker>, allowed: WebTrackingCategory[] = ["measurement", "ads"]) {
  const s = setup(allowed);
  s.hub.setTrackers([t]);
  s.show("/a");
  t.calls.length = 0;
  s.setTitle("");
  s.show("/b");
  const fire = (name: string) =>
    s.hub.whenAllowed("ads", {
      send: (page) => void t.calls.push(`send ${name} ${page.path} [${page.title}]`),
      drop: () => void t.calls.push(`drop ${name}`),
    });
  return { ...s, fire };
}

test("題名の待ち: 空の間だけ page_view を待たせ、入ったら page_view → 事件と成果を起きた順に 1 回ずつ送る", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = titled("t");
    const { hub, fire, setTitle, watching, show } = movedWithoutTitle(t);
    hub.event("e1");
    fire("c1");
    hub.event("e2");
    setTitle("");
    assert.deepEqual(t.calls, []);
    setTitle("B");
    const sent = ["page /b [B]", "event e1", "send c1 /b [B]", "event e2"];
    assert.deepEqual(t.calls, sent);
    assert.equal(watching(), 0);
    setTitle("B2");
    mock.timers.tick(5000);
    assert.deepEqual(t.calls, sent);
    // 題名が在る画面は待たない
    show("/c");
    hub.event("e3");
    assert.deepEqual(t.calls, [...sent, "page /c [B2]", "event e3"]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: start・resume・stop は待たせない。鍵の載った画面では readsUrl の送り先をすぐ止める", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { hub, show, allow, setTitle } = setup(["recording"]);
    const rec = tracker("rec", "recording", { readsUrl: true });
    const m = titled("m");
    hub.setTrackers([rec, m]);
    setTitle("");
    show("/a");
    allow("measurement");
    assert.deepEqual(rec.calls, ["start"]);
    assert.deepEqual(m.calls, ["start"]);
    // 待っていた /a の分も、鍵の載った画面では readsUrl の送り先へ渡さない
    show("/reset?t=SECRET");
    assert.deepEqual(rec.calls, ["start", "stop"]);
    assert.deepEqual(m.calls, ["start", "page /a []"]);
    show("/b");
    assert.deepEqual(rec.calls, ["start", "stop", "resume"]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: 待つ間に取り消された分は送らない。許し直しても、取り消しの前の事件と成果は出ない", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = titled("t");
    const { hub, fire, revoke, allow, setTitle } = movedWithoutTitle(t);
    hub.event("lost");
    fire("c1");
    revoke("measurement");
    revoke("ads");
    assert.deepEqual(t.calls, ["stop", "drop c1"]);
    allow("measurement");
    hub.event("kept");
    setTitle("B");
    assert.deepEqual(t.calls, ["stop", "drop c1", "resume", "page /b [B]", "event kept"]);

    const u = titled("u");
    const closed = movedWithoutTitle(u);
    closed.hub.event("lost");
    closed.revoke("measurement");
    closed.setTitle("B");
    mock.timers.tick(5000);
    assert.deepEqual(u.calls, ["stop"]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: 画面を閉じる時は待たずに、起きた画面で送る。根の部品がまだ知らせていない移動も数える", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = titled("t");
    const { hub, fire, leave } = movedWithoutTitle(t);
    hub.event("e1");
    fire("c1");
    leave();
    const sent = ["page /b []", "event e1", "send c1 /b []"];
    assert.deepEqual(t.calls, sent);
    leave();
    mock.timers.tick(5000);
    assert.deepEqual(t.calls, sent);

    const u = titled("u");
    const moved = movedWithoutTitle(u);
    moved.fire("c1");
    moved.move("/c");
    moved.leave();
    assert.deepEqual(u.calls, ["page /b []", "send c1 /b []", "page /c []"]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: 待つ間に 2 回移っても page_view と事件の組は崩れず、次の画面の題名が前の画面に付かない", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = titled("t");
    const { hub, fire, show, move, setTitle } = movedWithoutTitle(t);
    hub.event("b1");
    fire("b2");
    show("/c");
    hub.event("c1");
    // /d への移動は、題名の変化の知らせが根の部品の知らせより先に来る
    move("/d");
    setTitle("D");
    hub.event("d1");
    show("/d");
    mock.timers.tick(5000);
    assert.deepEqual(t.calls, [
      "page /b []",
      "event b1",
      "send b2 /b []",
      "page /c []",
      "event c1",
      "page /d [D]",
      "event d1",
    ]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: 2 秒で入らなければ空のまま 1 回送り、後から送り直さない。時計は画面ごとに数え直す", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = titled("t");
    const { hub, show, setTitle } = movedWithoutTitle(t);
    hub.event("e1");
    mock.timers.tick(1999);
    assert.deepEqual(t.calls, []);
    mock.timers.tick(1);
    assert.deepEqual(t.calls, ["page /b []", "event e1"]);
    setTitle("遅い題名");
    assert.deepEqual(t.calls, ["page /b []", "event e1"]);

    t.calls.length = 0;
    setTitle("");
    show("/c");
    mock.timers.tick(1500);
    show("/d");
    mock.timers.tick(1500);
    assert.deepEqual(t.calls, ["page /c []"]);
    mock.timers.tick(500);
    assert.deepEqual(t.calls, ["page /c []", "page /d []"]);
  } finally {
    mock.timers.reset();
  }
});

test("題名の待ち: 同意の回答待ちで預けた成果にも、起きた画面の題名が付く", () => {
  const t = titled("t", "ads");
  const { ask, answer, fire, setTitle, show } = movedWithoutTitle(t, []);
  ask("ads");
  fire("c1");
  setTitle("B");
  show("/c");
  answer("ads", true);
  assert.deepEqual(t.calls, ["start", "page /c [B]", "send c1 /b [B]"]);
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
