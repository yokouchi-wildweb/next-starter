// useFirebaseAuthSync の検査(jsdom の上でフックを動かす。Firebase・HTTP は偽物)。
// - セッションがあり Firebase が未サインイン: カスタムトークンでサインインする(どの実装でも)
// - 口 auth が firebase でない時: 前の人のサインインが残っていれば外して今の人で入り直す / 未ログインなら外すだけ / 同じ人なら触らない / 取り直しに失敗しても前の人は残らない
// - 口 auth が firebase の時: 提供元の uid は users.id と違うので触らない
// 実行: pnpm test src/domains/core/auth/hooks/useFirebaseAuthSync.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { JSDOM } from "jsdom";

import type { SessionUser } from "@/domains/core/auth/entities/session";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

/** 偽の Firebase Auth: 今の uid と聞き手(uid が変わるたびに知らせる) */
let current: { uid: string } | null = null;
let listener: ((user: { uid: string } | null) => unknown) | null = null;
let tokenFails = false;
const calls: string[] = [];
const change = async (next: { uid: string } | null) => {
  current = next;
  await listener?.(current);
};

mock.module(pathToFileURL(require.resolve("firebase/auth")).href, {
  namedExports: {
    onAuthStateChanged: (_auth: unknown, fn: typeof listener) => {
      listener = fn;
      void fn?.(current);
      return () => {
        listener = null;
      };
    },
    signOut: async () => {
      calls.push("signOut");
      await change(null);
    },
    signInWithCustomToken: async (_auth: unknown, token: string) => {
      calls.push(`signIn:${token}`);
      await change({ uid: token });
    },
  },
});
mock.module("@/lib/firebase/client", { namedExports: { auth: {}, isFirebaseClientConfigured: () => true } });
const backend = { selected: "local" };
mock.module("@/lib/authBackend/client", { namedExports: { authClientBackendStatus: backend } });

let session: SessionUser | null = null;
mock.module("@/domains/core/auth/services/client/firebaseToken", {
  namedExports: {
    fetchFirebaseCustomToken: async () => {
      if (tokenFails) throw new Error("503");
      return session?.userId;
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useFirebaseAuthSync: typeof import("./useFirebaseAuthSync").useFirebaseAuthSync;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ useFirebaseAuthSync } = await import("./useFirebaseAuthSync"));
});
after(() => dom.window.close());
beforeEach(() => {
  current = null;
  tokenFails = false;
  backend.selected = "local";
  calls.length = 0;
});

/** 画面を 1 回開く(userId = セッションの利用者、null = 未ログイン) */
async function open(userId: string | null): Promise<void> {
  session = userId ? ({ userId, role: "user", status: "active", isDemo: false, name: "a" } as SessionUser) : null;
  const Probe = () => {
    useFirebaseAuthSync(session);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  await act(async () => root.unmount());
}

test("セッションがあり Firebase が未サインイン: カスタムトークンでサインインする(どの実装でも)", async () => {
  for (const selected of ["local", "firebase"]) {
    Object.assign(backend, { selected });
    current = null;
    calls.length = 0;
    await open("u1");
    assert.deepEqual([calls, current], [["signIn:u1"], { uid: "u1" }], selected);
  }
});

test("local: 前の人(管理者)のサインインが残っていれば、外して今の人で入り直す", async () => {
  current = { uid: "admin-1" };
  await open("u1");
  assert.deepEqual([calls, current], [["signOut", "signIn:u1"], { uid: "u1" }]);
});

test("local: 取り直しに失敗しても、前の人のサインインは残らない", async () => {
  current = { uid: "admin-1" };
  tokenFails = true;
  await open("u1");
  assert.deepEqual([calls, current], [["signOut"], null]);
});

test("local: 未ログイン(ログアウト・失効の後)ならサインアウトするだけ。同じ人なら触らない", async () => {
  current = { uid: "u1" };
  await open("u1");
  assert.deepEqual(calls, []);
  await open(null);
  assert.deepEqual([calls, current], [["signOut"], null]);
});

test("firebase: 提供元のログインの uid は users.id と違うので触らない(未ログインでも)", async () => {
  backend.selected = "firebase";
  current = { uid: "provider-uid" };
  await open("u1");
  await open(null);
  assert.deepEqual([calls, current], [[], { uid: "provider-uid" }]);
});
