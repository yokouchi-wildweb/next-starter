// useEmailPasswordLogin の失敗の文の検査(jsdom の上でフックを動かす。自前のログインの client サービスは偽物)。
// - サーバーの答えの code: 理由ごとの文と抜け道、ロック中は残りの分(永続はサポートへ)
// - サーバーの答えでない失敗(通信の失敗・読み込めないチャンク)は authConfig.login.texts.failed。生の文は cause に残る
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

let loginError: unknown = null;
let loginCalls: unknown[] = [];
mock.module("@/domains/core/auth/services/client/localLogin", {
  namedExports: {
    localLogin: async (input: unknown) => {
      loginCalls.push(input);
      if (loginError) throw loginError;
      return { requiresReactivation: true };
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useEmailPasswordLogin: typeof import("./useEmailPasswordLogin").useEmailPasswordLogin;
let authConfig: typeof import("@/domains/core/auth/config").authConfig;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ authConfig } = await import("@/domains/core/auth/config"));
  ({ useEmailPasswordLogin } = await import("./useEmailPasswordLogin"));
});
after(() => {
  dom.window.close();
});

type Login = ReturnType<typeof useEmailPasswordLogin>;

/** 1 回ログインする。error = サービスの失敗(null = 成功)。画面に出す失敗・投げられた誤り・成功の答え */
async function signInWith(error: unknown): Promise<{ failure: Login["failure"]; thrown: unknown; result: unknown }> {
  loginError = error;
  loginCalls = [];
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
  let result: unknown;
  await act(async () => {
    await latest.current?.signIn({ email: "a@example.com", password: "x" }).then(
      (value) => {
        result = value;
      },
      (e: unknown) => {
        thrown = e;
      },
    );
  });
  const failure = latest.current?.failure ?? null;
  await act(async () => root.unmount());
  return { failure, thrown, result };
}

const rawFailures: [string, Error][] = [
  ["通信の失敗", new Error("Network Error")],
  ["読み込めないチャンク", Object.assign(new Error("Failed to load chunk /_next/static/chunks/abc.js"), { name: "ChunkLoadError" })],
];

for (const [name, raw] of rawFailures) {
  test(`${name}: 設定の日本語の文を出し、生の文は cause に残す`, async () => {
    const { failure, thrown } = await signInWith(raw);
    assert.equal(failure?.kind, "failed");
    assert.equal(failure?.message, authConfig.login.texts.failed);
    assert.ok(thrown instanceof HttpError);
    assert.equal(thrown.message, authConfig.login.texts.failed);
    assert.equal(thrown.cause, raw);
  });
}

test("サーバーの文を持つ失敗: その文を出す", async () => {
  const { failure } = await signInWith(new HttpError({ message: "このアカウントは利用できません", status: 403 }));
  assert.equal(failure?.message, "このアカウントは利用できません");
});

const refused = (status: number, responseData: unknown) => new HttpError({ message: "サーバーの文", status, responseData });

test("理由の code: 設定の文。再設定への道はパスワード違いの時だけ", async () => {
  const { failures } = authConfig.login.texts;
  const notFound = await signInWith(refused(401, { code: "account_not_found" }));
  assert.deepEqual(notFound.failure, { kind: "account_not_found", message: failures.account_not_found, showReset: false, showOtherMeans: false });
  const wrong = await signInWith(refused(401, { code: "wrong_password" }));
  assert.deepEqual(wrong.failure, { kind: "wrong_password", message: failures.wrong_password, showReset: true, showOtherMeans: false });
});

test("ロック中: 残りの分と抜け道、永続のロックは再設定を出さない", async () => {
  const { texts } = authConfig.login;
  const locked = (details: unknown) => refused(403, { code: "account_locked", details });
  const short = await signInWith(locked({ permanent: false, minutesLeft: 5, lockedUntil: "2030-01-01T00:00:00Z" }));
  assert.deepEqual(short.failure, { kind: "locked", message: texts.locked.replace("{minutes}", "5"), showReset: true, showOtherMeans: true });
  const permanent = await signInWith(locked({ permanent: true, minutesLeft: null, lockedUntil: null }));
  assert.deepEqual(permanent.failure, { kind: "locked", message: texts.lockedPermanent, showReset: false, showOtherMeans: false });
});

test("成功: 自前のログインを 1 回だけ呼び、復帰が要るかを返す", async () => {
  const { failure, thrown, result } = await signInWith(null);
  assert.deepEqual([failure, thrown, result], [null, undefined, { requiresReactivation: true }]);
  assert.deepEqual(loginCalls, [{ email: "a@example.com", password: "x" }]);
});
