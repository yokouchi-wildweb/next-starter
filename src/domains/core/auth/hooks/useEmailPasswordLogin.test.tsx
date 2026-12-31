// useEmailPasswordLogin の失敗の文の検査(jsdom の上でフックを動かす。認証の口は偽物)。
// - サーバーの答えでない失敗(Firebase の通信の失敗・読み込めないチャンク)は authConfig.login.texts.failed。生の文は cause に残る
// - サーバーの文を持つ失敗はその文
// 実行: pnpm test src/domains/core/auth/hooks/useEmailPasswordLogin.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, useEffect } from "react";
import { JSDOM } from "jsdom";

import { HttpError } from "@/lib/errors";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

mock.module("@/domains/core/auth/hooks/useAuthSession", {
  namedExports: { useAuthSession: () => ({ refreshSession: async () => {} }) },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useEmailPasswordLogin: typeof import("./useEmailPasswordLogin").useEmailPasswordLogin;
let authConfig: typeof import("@/domains/core/auth/config").authConfig;
let authClient: typeof import("@/lib/authBackend/client");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  authClient = await import("@/lib/authBackend/client");
  ({ authConfig } = await import("@/domains/core/auth/config"));
  ({ useEmailPasswordLogin } = await import("./useEmailPasswordLogin"));
});
after(() => {
  authClient.setAuthClientAdapterOverride(null);
  dom.window.close();
});

type Login = ReturnType<typeof useEmailPasswordLogin>;

/** 認証の口のログインが error で失敗した時の、画面に出す失敗と投げられた誤り */
async function failWith(error: unknown): Promise<{ failure: Login["failure"]; thrown: unknown }> {
  const operations = { signInWithPassword: () => Promise.reject(error), signOut: async () => {} };
  authClient.setAuthClientAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () => operations,
  } as unknown as Parameters<typeof authClient.setAuthClientAdapterOverride>[0]);
  const latest: { current: Login | null } = { current: null };
  const Probe = () => {
    const login = useEmailPasswordLogin();
    useEffect(() => {
      latest.current = login;
    }, [login]);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  let thrown: unknown;
  await act(async () => {
    await latest.current?.signIn({ email: "a@example.com", password: "x" }).catch((e: unknown) => {
      thrown = e;
    });
  });
  const failure = latest.current?.failure ?? null;
  await act(async () => root.unmount());
  return { failure, thrown };
}

const rawFailures: [string, Error][] = [
  [
    "Firebase の通信の失敗",
    Object.assign(new Error("Firebase: Error (auth/network-request-failed)."), { code: "auth/network-request-failed" }),
  ],
  ["読み込めないチャンク", Object.assign(new Error("Failed to load chunk /_next/static/chunks/abc.js"), { name: "ChunkLoadError" })],
];

for (const [name, raw] of rawFailures) {
  test(`${name}: 設定の日本語の文を出し、生の文は cause に残す`, async () => {
    const { failure, thrown } = await failWith(raw);
    assert.equal(failure?.kind, "failed");
    assert.equal(failure?.message, authConfig.login.texts.failed);
    assert.ok(thrown instanceof HttpError);
    assert.equal(thrown.message, authConfig.login.texts.failed);
    assert.equal(thrown.cause, raw);
  });
}

test("サーバーの文を持つ失敗: その文を出す", async () => {
  const { failure } = await failWith(new HttpError({ message: "このアカウントは利用できません", status: 403 }));
  assert.equal(failure?.message, "このアカウントは利用できません");
});
