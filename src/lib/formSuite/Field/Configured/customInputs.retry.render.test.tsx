// 登録された入力部品の読み込みの失敗と再試行の検査(jsdom)。
// 実行: pnpm test src/lib/formSuite/Field/Configured/customInputs.retry.render.test.tsx
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Component, createElement, type ReactNode } from "react";
import { JSDOM } from "jsdom";

import type { FormInputItem, FormInputProps } from "../types";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;
after(() => dom.window.close());

/** error.tsx と同じ形: 失敗で文、reset で子を描き直す */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? "失敗" : this.props.children;
  }
}

test("読み込みに失敗した部品は、エラー画面の再試行で読み直す。失敗が続いても 1 回の試行で 1 回だけ読む", async () => {
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { CustomFormInput, FormInputsProvider, useCustomFormInput } = await import("./customInputs");
  const logged = mock.method(console, "error", () => {});

  let loads = 0;
  const plug: FormInputItem = {
    name: "late",
    load: async () => {
      loads += 1;
      if (loads <= 2) throw new Error("Failed to load chunk");
      return { default: () => createElement("x-part") };
    },
  };
  const Field = () => {
    const item = useCustomFormInput("late")!;
    return createElement(CustomFormInput, { ...({} as FormInputProps), item });
  };
  const boundary = { current: null as Boundary | null };
  const host = document.createElement("div");
  const root = createRoot(host);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const retry = () =>
    act(async () => {
      boundary.current!.setState({ failed: false });
      await settle();
    });
  const formInputs = [{ plug }];
  await act(async () => {
    root.render(
      <FormInputsProvider formInputs={formInputs}>
        <Boundary ref={boundary}>
          <Field />
        </Boundary>
      </FormInputsProvider>,
    );
    await settle();
  });
  assert.equal(host.textContent, "失敗");
  assert.equal(loads, 1);

  await retry();
  assert.equal(host.textContent, "失敗");
  assert.equal(loads, 2);

  await retry();
  assert.equal(host.innerHTML, "<x-part></x-part>");
  assert.equal(loads, 3);
  await act(async () => root.unmount());
  logged.mock.restore();
});
