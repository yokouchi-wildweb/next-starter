// ログインの 2 画面の、準備の前に打った値の引き継ぎの検査(jsdom の hydration)。値は useState が持ち、2 つの欄が互いを消さない。
// 実行: pnpm test src/domains/core/auth/components/typedBeforeReady.render.test.tsx
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { ReactElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true, url: "https://example.test/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.self = dom.window;
g.document = dom.window.document;
g.location = dom.window.location;
for (const name of ["HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Node", "Element", "Event"] as const) g[name] = dom.window[name];
g.IS_REACT_ACT_ENVIRONMENT = true;
after(() => dom.window.close());

const sent: { email: string; password: string }[] = [];
const signIn = async ({ email, password }: { email: string; password: string }) => {
  sent.push({ email, password });
  throw new Error("偽の返事");
};
mock.module("@/domains/core/auth/hooks/useEmailPasswordLogin", { namedExports: { useEmailPasswordLogin: () => ({ signIn, isLoading: false, failure: null }) } });
mock.module("@/domains/core/auth/hooks/useAdminLogin", {
  namedExports: { useAdminLogin: () => ({ signIn: (input: { email: string; password: string }) => signIn(input).catch(() => {}), isLoading: false, errorMessage: null }) },
});

async function typeAndSend(element: ReactElement) {
  const { act } = await import("react");
  const { hydrateRoot } = await import("react-dom/client");
  const { renderToString } = await import("react-dom/server");
  const { NavigationPortProvider } = await import("@/components/Navigation/NavigationPort");
  const noop = () => {};
  const port = {
    router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
    judgeLink: () => undefined,
    linkAttributes: {},
    createUnsavedSource: () => ({ set: noop, dispose: noop }),
  };
  const tree = <NavigationPortProvider value={port}>{element}</NavigationPortProvider>;
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(tree);
  const inputs = box.querySelectorAll("input");
  inputs[0].value = "fake@example.invalid";
  inputs[1].value = "FakePass-1";
  await act(async () => void hydrateRoot(box, tree));
  sent.length = 0;
  await act(async () => void box.querySelector("form")?.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  return { shown: [...inputs].map((input) => input.value), sent: [...sent] };
}
const expected = { shown: ["fake@example.invalid", "FakePass-1"], sent: [{ email: "fake@example.invalid", password: "FakePass-1" }] };

test("UserLoginEmailForm: 準備の前に打った 2 つの値が残り、その値を送る", async () => {
  const { UserLoginEmailForm } = await import("./UserLogin");
  assert.deepEqual(await typeAndSend(<UserLoginEmailForm />), expected);
});

test("AdminLogin: 準備の前に打った 2 つの値が残り、その値を送る", async () => {
  const { AdminLogin } = await import("./AdminLogin");
  assert.deepEqual(await typeAndSend(<AdminLogin />), expected);
});
