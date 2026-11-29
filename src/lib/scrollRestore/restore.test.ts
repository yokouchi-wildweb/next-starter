// src/lib/scrollRestore/restore.test.ts
// 戻る・進むの後のスクロールの合わせ直し(D157・D158・D159)を偽物の環境で:
// - 覚える: window と印の要素の位置を、合図の時の項目の鍵の下に要素ごとに(保存は 1 フレームに 1 回)
// - 戻す: popstate のその場で始め、届くまで毎フレーム(中身が後から伸びる window・後から出る印の要素)、上限の時間・利用者の操作でやめる
// - 覚えの無い項目・リンクの移動では何もしない、history.scrollRestoration は書かない
// 実行: pnpm test src/lib/scrollRestore
import { test } from "node:test";
import assert from "node:assert/strict";

import { SCROLL_RESTORE_ATTR, startScrollRestore, type ScrollElement, type ScrollRestoreEnv } from "./restore";

type Listener = (event: { target: unknown }) => void;

const DOCUMENT = { kind: "document" };

function fakeElement(mark: string, maxTop = 10_000): ScrollElement & { maxTop: number } {
  const element = {
    scrollLeft: 0,
    scrollTop: 0,
    maxTop,
    getAttribute: (name: string) => (name === SCROLL_RESTORE_ATTR ? mark : null),
    scrollTo(x: number, y: number) {
      element.scrollLeft = x;
      element.scrollTop = Math.min(y, element.maxTop);
    },
  };
  return element;
}

function fakeEnv() {
  const listeners = new Map<string, Set<Listener>>();
  const frames: (() => void)[] = [];
  const store = new Map<string, string>();
  const state = { key: "entry-1", now: 0, maxY: 10_000, marked: [] as ScrollElement[], traversals: [] as string[], windowScrolls: 0 };
  const win = {
    scrollX: 0,
    scrollY: 0,
    scrollTo(x: number, y: number) {
      state.windowScrolls += 1;
      win.scrollX = x;
      win.scrollY = Math.min(y, state.maxY);
    },
    addEventListener: (type: string, listener: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: Listener) => listeners.get(type)?.delete(listener),
    requestAnimationFrame: (callback: () => void) => frames.push(callback),
    cancelAnimationFrame: (handle: number) => {
      frames[handle - 1] = () => {};
    },
  };
  const env: ScrollRestoreEnv = {
    win,
    marked: () => state.marked,
    isDocumentTarget: (target) => target === DOCUMENT,
    storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => void store.set(key, value) },
    entryKey: () => state.key,
    markTraversal: (key) => void state.traversals.push(key),
    now: () => state.now,
    timeoutMs: 3000,
  };
  const emit = (type: string, target: unknown = DOCUMENT) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener({ target });
  };
  /** 溜まったフレームを 1 回分走らせる(走らせる間に足されたフレームは次の回) */
  const frame = () => {
    const now = frames.splice(0);
    for (const callback of now) callback();
  };
  return { env, win, state, store, emit, frame, frames, listeners };
}

/** window を y まで動かし、合図を出してフレームで保存させる */
function scrollWindow(fake: ReturnType<typeof fakeEnv>, y: number) {
  fake.win.scrollY = y;
  fake.emit("scroll");
  fake.frame();
}

test("覚える: window と印の要素の位置を、合図の時の項目の鍵の下に要素ごとに。保存は 1 フレームに 1 回", () => {
  const fake = fakeEnv();
  const main = fakeElement("admin-main");
  const tableA = fakeElement("table");
  const tableB = fakeElement("table");
  fake.state.marked = [main, tableA, tableB];
  startScrollRestore(fake.env);
  fake.win.scrollY = 800;
  fake.emit("scroll");
  tableB.scrollTop = 120;
  fake.emit("scroll", tableB);
  main.scrollTop = 40;
  fake.emit("scroll", main);
  fake.emit("scroll", { kind: "unmarked" });
  assert.equal(fake.frames.length, 1, "保存は 1 フレームにまとめる");
  fake.frame();
  assert.deepEqual(JSON.parse(fake.store.get("scrollRestore:entry-1")!), { "@window": [0, 800], "table#1": [0, 120], "admin-main#0": [0, 40] });
});

test("リンクで移った後のフレームで、前の位置を新しい項目に書かない(鍵と位置は合図の時に取る)", () => {
  const fake = fakeEnv();
  startScrollRestore(fake.env);
  fake.win.scrollY = 500;
  fake.emit("scroll");
  fake.state.key = "entry-2"; // 合図とフレームの間に push で移った
  fake.frame();
  assert.deepEqual(JSON.parse(fake.store.get("scrollRestore:entry-1")!), { "@window": [0, 500] });
  assert.equal(fake.store.has("scrollRestore:entry-2"), false);
});

test("戻す: popstate のその場で始め、中身が後から伸びる window も届くまで毎フレーム合わせ直す", () => {
  const fake = fakeEnv();
  startScrollRestore(fake.env);
  scrollWindow(fake, 2000);
  fake.state.key = "entry-2";
  scrollWindow(fake, 0);
  // 戻る: 前の画面は作り直しで、最初は 300px までしか無い
  fake.state.key = "entry-1";
  fake.state.maxY = 300;
  fake.win.scrollY = 0;
  fake.emit("popstate");
  assert.equal(fake.win.scrollY, 300, "合図のその場で 1 回目(描き終わりを待たない)");
  assert.deepEqual(fake.state.traversals, ["entry-1"]);
  fake.frame();
  assert.equal(fake.win.scrollY, 300);
  fake.state.maxY = 10_000; // 中身が出た
  fake.frame();
  assert.equal(fake.win.scrollY, 2000);
  assert.equal(fake.frames.length, 0, "届いたらやめる");
});

test("後から出る印の要素も、出た所で覚えた位置へ", () => {
  const fake = fakeEnv();
  const main = fakeElement("admin-main");
  fake.state.marked = [main];
  startScrollRestore(fake.env);
  main.scrollTop = 650;
  fake.emit("scroll", main);
  fake.frame();
  fake.state.key = "entry-2";
  fake.state.marked = [];
  fake.state.key = "entry-1";
  fake.emit("popstate");
  fake.frame();
  assert.ok(fake.frames.length > 0, "まだ描かれていない間は続ける");
  const again = fakeElement("admin-main");
  fake.state.marked = [again];
  fake.frame();
  assert.equal(again.scrollTop, 650);
  fake.frame();
  assert.equal(fake.frames.length, 0);
});

test("上限の時間(3 秒)で届いていなくてもやめる", () => {
  const fake = fakeEnv();
  startScrollRestore(fake.env);
  scrollWindow(fake, 5000);
  fake.state.maxY = 100;
  fake.win.scrollY = 0; // 戻った先はまだ短い
  fake.emit("popstate");
  fake.state.now = 2999;
  fake.frame();
  assert.ok(fake.frames.length > 0);
  fake.state.now = 3000;
  fake.frame();
  assert.equal(fake.frames.length, 0);
  assert.equal(fake.win.scrollY, 100);
});

test("利用者の操作(wheel・touchstart・keydown・pointerdown)でやめ、操作の合図も外す", () => {
  for (const input of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    const fake = fakeEnv();
    startScrollRestore(fake.env);
    scrollWindow(fake, 5000);
    fake.state.maxY = 100;
    fake.win.scrollY = 0;
    fake.emit("popstate");
    fake.emit(input);
    const before = fake.state.windowScrolls;
    fake.frame();
    assert.equal(fake.state.windowScrolls, before, `${input} の後は合わせ直さない`);
    assert.equal(fake.listeners.get(input)?.size ?? 0, 0);
  }
});

test("覚えの無い項目に戻った時は何もしない(ブラウザと Next のまま)", () => {
  const fake = fakeEnv();
  startScrollRestore(fake.env);
  fake.state.key = "never-seen";
  fake.win.scrollY = 77;
  fake.emit("popstate");
  assert.equal(fake.state.windowScrolls, 0);
  assert.equal(fake.frames.length, 0);
  assert.equal(fake.win.scrollY, 77);
});

test("片付けで合図を外し、合わせ直しの途中も止める", () => {
  const fake = fakeEnv();
  const stop = startScrollRestore(fake.env);
  scrollWindow(fake, 5000);
  fake.state.maxY = 100;
  fake.win.scrollY = 0; // 戻った先はまだ短い
  fake.emit("popstate");
  stop();
  for (const type of ["scroll", "popstate", "wheel"]) assert.equal(fake.listeners.get(type)?.size ?? 0, 0, type);
  const before = fake.state.windowScrolls;
  fake.frame();
  assert.equal(fake.state.windowScrolls, before);
});

test("history.scrollRestoration と history.state に触らない(芯は history を受け取らない)", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  for (const file of ["./restore.ts", "./entryKey.ts", "./ScrollRestoreRoot.tsx"]) {
    const code = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");
    assert.doesNotMatch(code, /scrollRestoration|history\.state|history\.(push|replace)State/, file);
  }
});
