// useFirebaseAuthSync の検査(jsdom の上でフックを動かす。Firebase・HTTP は偽物)。
// - セッションがあり Firebase が未サインイン: カスタムトークンでサインインする(どの実装でも)
// - 口 auth が firebase でない時: 前の人のサインインが残っていれば外して今の人で入り直す / 未ログインなら外すだけ / 同じ人なら触らない / 取り直しに失敗しても前の人は残らない
// - ほかのタブが後から入れたサインインは触らない(未ログインのタブでも、別の人のタブでも)/ 外されたら 1 回だけ入り直す
// - 同期の途中のログアウト: 前の人を入れない(トークンの途中・サインインの途中)。次の人の確かめも飛ばさない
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
/** 進みを止める門(途中で利用者が替わる検査用)。null = 止めない */
let tokenGate: Promise<void> | null = null;
let signInGate: Promise<void> | null = null;
let tokenRequests = 0;
const calls: string[] = [];
const change = async (next: { uid: string } | null) => {
  // 本物と同じく、uid が変わらなければ知らせない
  const changed = current?.uid !== next?.uid;
  current = next;
  if (changed) void listener?.(current);
};
/** 門と、開ける関数 */
const gate = (): [Promise<void>, () => void] => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return [promise, open];
};

mock.module(pathToFileURL(require.resolve("firebase/auth")).href, {
  namedExports: {
    onAuthStateChanged: (_auth: unknown, fn: typeof listener) => {
      listener = fn;
      void fn?.(current);
      return () => {
        if (listener === fn) listener = null;
      };
    },
    signOut: async () => {
      calls.push("signOut");
      await change(null);
    },
    signInWithCustomToken: async (_auth: unknown, token: string) => {
      calls.push(`signIn:${token}`);
      await signInGate;
      await change({ uid: token });
      return { user: { uid: token } };
    },
  },
});
mock.module("@/lib/firebase/client", { namedExports: { auth: { get currentUser() { return current; } }, isFirebaseClientConfigured: () => true } });
const backend = { selected: "local" };
mock.module("@/lib/authBackend/client", { namedExports: { authClientBackendStatus: backend } });

let session: SessionUser | null = null;
mock.module("@/domains/core/auth/services/client/firebaseToken", {
  namedExports: {
    fetchFirebaseCustomToken: async () => {
      tokenRequests += 1;
      // トークンの人 = 求めた時の Cookie の人
      const cookieUserId = session?.userId;
      await tokenGate;
      if (tokenFails) throw new Error("503");
      return cookieUserId;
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
  tokenGate = null;
  signInGate = null;
  tokenRequests = 0;
  backend.selected = "local";
  calls.length = 0;
});

/** セッションの利用者で描くタブ 1 つ(userId = 利用者、null = 未ログイン)。login で利用者を替え、close で閉じる */
async function openTab(userId: string | null): Promise<{ login: (next: string | null) => Promise<void>; close: () => Promise<void> }> {
  const Probe = ({ user }: { user: SessionUser | null }) => {
    useFirebaseAuthSync(user);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  const login = async (next: string | null) => {
    session = next ? ({ userId: next, role: "user", status: "active", isDemo: false, name: "a" } as SessionUser) : null;
    await act(async () => root.render(createElement(Probe, { user: session })));
  };
  await login(userId);
  return { login, close: () => act(async () => root.unmount()) };
}

/** 画面を 1 回開いて閉じる */
async function open(userId: string | null): Promise<void> {
  const tab = await openTab(userId);
  await tab.close();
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

test("local: 開いた後にほかのタブが入れたサインインは触らない(未ログインのタブ・別の人のタブ・同じ人の取り直しの後)", async () => {
  for (const userId of [null, "u1"]) {
    current = userId ? { uid: userId } : null;
    calls.length = 0;
    const tab = await openTab(userId);
    await act(async () => change({ uid: "other-tab" }));
    await tab.login(userId); // 同じ人のまま、別のオブジェクトで描き直す
    assert.deepEqual([calls, current, tokenRequests], [[], { uid: "other-tab" }, 0], String(userId));
    await tab.close();
  }
});

test("local: ほかのタブが外したら 1 回だけ入り直す。取り直しに失敗したら繰り返さない", async () => {
  current = { uid: "u1" };
  const tab = await openTab("u1");
  await act(async () => change(null));
  assert.deepEqual([calls, current, tokenRequests], [["signIn:u1"], { uid: "u1" }, 1]);
  tokenFails = true;
  await act(async () => change(null));
  assert.deepEqual([calls, current, tokenRequests], [["signIn:u1"], null, 2]);
  await tab.close();
});

test("local: トークンを待つ間にログアウトしたら、前の人でサインインしない", async () => {
  const [wait, release] = gate();
  tokenGate = wait;
  const tab = await openTab("u1");
  await tab.login(null);
  await act(async () => release());
  assert.deepEqual([calls, current, tokenRequests], [[], null, 1]);
  await tab.close();
});

test("local: サインインの途中でログアウトしたら、入った前の人を外す", async () => {
  const [wait, release] = gate();
  signInGate = wait;
  const tab = await openTab("u1");
  await tab.login(null);
  await act(async () => release());
  assert.deepEqual([calls, current], [["signIn:u1", "signOut"], null]);
  await tab.close();
});

test("local: 前の人の同期が途中でも、次の人の確かめを飛ばさない", async () => {
  const [wait, release] = gate();
  tokenGate = wait;
  const tab = await openTab("u1");
  tokenGate = null;
  await tab.login("u2");
  assert.deepEqual([calls, current], [["signIn:u2"], { uid: "u2" }]);
  await act(async () => release());
  assert.deepEqual([calls, current], [["signIn:u2"], { uid: "u2" }]);
  await tab.close();
});

test("firebase: 提供元のログインの uid は users.id と違うので触らない(未ログインでも)", async () => {
  backend.selected = "firebase";
  current = { uid: "provider-uid" };
  await open("u1");
  await open(null);
  assert.deepEqual([calls, current], [[], { uid: "provider-uid" }]);
});
